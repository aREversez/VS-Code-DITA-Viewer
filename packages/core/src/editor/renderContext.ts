// Shared render-context factory (P2).
//
// The three DITA render paths -- renderTopicXml (book / site / map preview),
// DitaViewerProvider.renderTopicContentUntracked (single-topic custom editor)
// and ditaDiffProvider.computeDiff (the Git compare panel) -- each used to
// hand-assemble the same conref / keyref / title / image resolvers into a
// RenderContext. Duplicating the wiring meant that adding a resolver (the
// upcoming conkeyref, P3) in one path would silently leave the other two
// behind. Centralising it here means the key resolvers are wired once.
//
// Pure module: no vscode import. `asWebviewUri` and the document directory
// are passed in by the caller (those are the only genuinely per-path bits),
// so the whole factory is unit-testable in plain mocha.
//
// What legitimately differs per path stays as input flags, so wiring the
// factory in is behaviour-preserving:
//   - includeIndexLabel: preview and book set indexLabel, the diff view does
//     not (it never surfaces indexterm chips). Kept as a flag to preserve
//     that byte-for-byte.
//   - collectDependencies / bookMembers: only the book/site path uses them.
//     collectDependencies also folds image reads into the dependency set.
//   - suppressIndexterm: only the export path sets it.

import type { ProfileFilter } from '../profiling';
import type { DitavalFilter } from '../analysis/ditaval';
import { bindRuntimeMethods } from '../runtime';
import { exists } from '../runtime/fs';
import { resolve, relative, isAbsolute, dirname } from '../runtime/path';
import { DitaNode } from '../parser/domTypes';
import { RenderContext } from '../render/renderer';
import {
  makeFileCache,
  makeConrefResolver,
  makeConrefRangeResolver,
  siblingRun,
  makeFileTitleResolver,
  makeIsInCurrentBook,
  makeRefErrorResolver,
  NodeOrigin,
  detectNoteLabels,
  detectIndexLabel,
  detectDraftCommentLabel,
  detectDraftCommentMetaLabels,
  readImageDimensions,
  decodeHrefPart,
  URL_SCHEME_RE,
} from './refResolvers';
import { isReadAllowed } from '../pathContainment';
import { DEFAULT_REF_ERROR_TEXTS, RefErrorTexts } from '../render/refErrorTexts';
import { defaultTopicScopeChains, getKeyDefs, getKeyScopes, KeyDefLookup, KeyHrefDef, resolveKeyInScope } from './keySpace';
import { diagnoseConkeyref, resolveConkeyref } from './conkeyref';
import { glossaryText, GlossaryElement } from './glossaryText';
import { isNonDitaTarget } from '../render/refTargets';

export interface BuildRenderContextInput {
  /** Directory hrefs in this document resolve against (== RenderContext.documentDir). */
  docDir: string;
  /** The document's own parsed root, for same-document conref lookups. */
  ownRoot: DitaNode;
  /** This document's id -> title map (empty for the diff view). */
  titleMap: Map<string, string>;
  /** Resolved key values for keyref / conkeyref. */
  keyMap: Map<string, string>;
  /**
   * Each key's resource target (href + defining map dir), used to resolve
   * conkeyref. Normally left undefined: the defs are looked up from `keyMap`
   * by instance identity (getKeyDefs), since both come from one buildKeySpace
   * call and the render paths thread the keyMap through everywhere. Pass it
   * explicitly only to drive conkeyref with a hand-built keyMap (tests).
   */
  keyDefs?: ReadonlyMap<string, KeyHrefDef>;
  /**
   * The key scope chains the document is read in (a keyscope listing several names
   * gives several chains; `[[]]` is the root scope). A keyref / conkeyref resolves
   * in the nearest scope that defines the key, as DITA says, instead of by name alone.
   * Book / site rendering passes the scope of the topicref that put the topic on the
   * page. Left undefined, the scope comes from `docFile` (the first topicref that
   * publishes it); with neither, or with a `keyMap` that carries no scope index (one
   * built by hand), keys resolve by name only, as they always did.
   */
  keyScope?: string[][];
  /**
   * Absolute path of the document being rendered. Together with `markConrefs`
   * it lets same-file conrefs be marked too (their target file is this one).
   * It also tells content that loops back to this document from content of another
   * file: without it, a same-file fragment in the looped-back copy points at this
   * file by name instead of staying an anchor of the page.
   */
  docFile?: string;
  /**
   * Opt-in: have the renderer mark conref'd content (data-conref-* attributes)
   * for the preview's gray tint and jump button. Left off by every path that
   * must emit plain markup -- "Export as HTML" and the diff view. Needs
   * `docFile`; without it nothing is marked.
   */
  markConrefs?: boolean;
  /** Per-path URI function; the callers keep their vscode-dependent versions. */
  asWebviewUri: (relPath: string) => string;
  headingLevel: number;
  uiLanguage?: string;
  /** Preview and book: true; diff: false (omits ctx.indexLabel). */
  includeIndexLabel?: boolean;
  suppressIndexterm?: boolean;
  /** Only the export path sets this: the spec's default is to strip
   *  <draft-comment> from published output (RenderContext.suppressDraftComment). */
  suppressDraftComment?: boolean;
  /** See RenderContext.extraProfilingAttrs. */
  extraProfilingAttrs?: readonly string[];
  /** Applied to every referenced file as it is read (makeFileCache). The caller prunes `ownRoot`. */
  filter?: ProfileFilter | DitavalFilter;
  /** Book / docsite only: the set of files that make up the current book. */
  bookMembers?: ReadonlySet<string>;
  /**
   * Standalone preview only: render non-book cross-file xrefs as real links
   * carrying data-dita-href for the webview to hand to the host (see
   * RenderContext.clickableExternalXrefs). Every other render path leaves it
   * unset and keeps the historical non-clickable hint span.
   */
  clickableExternalXrefs?: boolean;
  /** Book / site only: sink that records every file the render read. */
  collectDependencies?: Set<string>;
  /**
   * Opt-in: wire RenderContext.refError with the default three-state
   * diagnosis (makeRefErrorResolver) so a conref that pulls nothing renders
   * as a placeholder chip and an empty xref with a broken target as a
   * .xref-broken marker, instead of silently empty/link-shaped output.
   * Preview and diff paths set this; "Export as HTML" does not -- a shipped
   * document has no editing context for the hints, the same rule
   * suppressIndexterm and markConrefs follow.
   */
  refErrors?: boolean;
  /**
   * Localized wording for the refError hints, merged over the English
   * defaults (DEFAULT_REF_ERROR_TEXTS). The host fills these from its own
   * string catalog -- the VS Code extension via vscode.l10n.t -- so the
   * factory itself stays free of locale logic, like noteLabels.
   */
  refErrorTexts?: Partial<RefErrorTexts>;
  /**
   * Content brought in by a reference keeps the source ranges of the file it is written in, and carries
   * `reusedAt`. Off for rendering, where it takes the referencing element's range so that the preview's
   * line numbers all belong to the document.
   */
  keepSourceRanges?: boolean;
}

export interface BuiltRenderContext {
  ctx: RenderContext;
  /** Every file the shared cache read while resolving -- the book/site path
   *  folds these into collectDependencies after renderDocument returns. */
  touchedFiles: () => string[];
}

/** An element or text that a content reference brought here, with the file it was written in. */
export type PlacedNode = DitaNode & {
  origin?: NodeOrigin;
  /** Set when source ranges are kept: the range, in the document, of the element whose reference brought this in. */
  reusedAt?: DitaNode['sourceRange'];
};

/** `key/element` -> the key and the element it addresses inside the key's topic. A key name holds no slash. */
function splitKeyref(keyref: string): { key: string; elementId?: string } {
  const slash = keyref.indexOf('/');
  return slash < 0 ? { key: keyref } : { key: keyref.slice(0, slash), elementId: keyref.slice(slash + 1) || undefined };
}

function firstTopicId(node: DitaNode | undefined): string | undefined {
  if (!node) return undefined;
  if (node.baseType === 'topic/topic') return node.attributes?.id;
  for (const child of node.children || []) {
    const id = firstTopicId(child);
    if (id) return id;
  }
  return undefined;
}

/** A copy of a resolved target: at `range`, or (undefined) with each node's own range and `reusedAt` noted. */
function place(
  node: DitaNode,
  origin: NodeOrigin | undefined,
  range: DitaNode['sourceRange'] | undefined,
  reusedAt: DitaNode['sourceRange'] | undefined,
): PlacedNode {
  return {
    ...node,
    origin,
    reusedAt,
    sourceRange: range ?? node.sourceRange,
    children: node.children?.map((child) => place(child, origin, range, reusedAt)),
  };
}

export function buildRenderContext(input: BuildRenderContextInput): BuiltRenderContext {
  const { docDir, ownRoot, titleMap, keyMap, asWebviewUri, headingLevel, uiLanguage } = input;
  // A placed copy's origin is an absolute path; compare it with the document's, whatever form the host gave.
  const ownFile = input.docFile ? resolve(input.docFile) : undefined;

  // One cache shared by all three resolvers. They routinely load the same
  // conref/title target; sharing avoids re-parsing it and gives a single
  // place to read back the complete set of files this render touched.
  const fileCache = makeFileCache(docDir, input.filter);
  const conrefResolver = makeConrefResolver(docDir, ownRoot, fileCache);
  const conrefRangeResolver = makeConrefRangeResolver(docDir, ownRoot, fileCache);
  // A title shows what the topic's own text would: key values, and for a glossary reference the entry's term.
  const titleKeyText = (key: string, node?: DitaNode): string | undefined =>
    (node && ctx.resolveGlossaryText?.(node)) ?? lookupKey(key);
  const fileTitleResolver = makeFileTitleResolver(docDir, fileCache, titleKeyText);

  // The cache knows a placed copy's file only once told; undefined for the document's own elements.
  const placedOrigin = (from: DitaNode | undefined): DitaNode | undefined => {
    const origin = (from as PlacedNode | undefined)?.origin;
    if (!from || !origin) return undefined;
    fileCache.noteOrigin(from, origin);
    return from;
  };

  // Which scope a reference is read in, and the lookups bound to it. The preview's key
  // space also keeps a flat name map (first definition wins, bare names visible
  // everywhere); a lookup that knows where it sits reads the scope index instead, so it
  // finds the nearest definition the way the completeness checks do.
  const scopeIndex = getKeyScopes(keyMap);
  const keyChains = scopeIndex
    ? (input.keyScope ?? (input.docFile ? defaultTopicScopeChains(scopeIndex, input.docFile) : undefined))
    : undefined;
  const lookupKey = (keyref: string): string | undefined => {
    const { key } = splitKeyref(keyref);
    return scopeIndex && keyChains ? resolveKeyInScope(key, keyChains, scopeIndex.values) : keyMap.get(key);
  };

  const ctx: RenderContext = {
    headingLevel,
    asWebviewUri,
    documentDir: docDir,
    // Local id match first, then cross-file ("file.dita#topicId" or "file.dita").
    resolveTitle: (id: string) =>
      titleMap.has(id)
        ? fileCache.findTitleOfElement(ownRoot, id, titleKeyText) || titleMap.get(id)
        : fileTitleResolver(id),
    resolveKey: lookupKey,
    resolveConref: (conref: string, from?: DitaNode) => conrefResolver(conref, placedOrigin(from)),
    resolveConrefRange: (conref: string, conrefend: string, from?: DitaNode) =>
      conrefRangeResolver(conref, conrefend, placedOrigin(from)),
    chainKey: (conref: string, from: DitaNode) => {
      const file = (from as PlacedNode).origin?.file;
      return file ? `${file}\n${conref}` : conref;
    },
    adopt: (node: DitaNode, target: DitaNode, referencing: DitaNode) =>
      // A target of the document itself has no origin noted: it keeps reading from the document's folder.
      place(
        node,
        fileCache.originOf(target),
        input.keepSourceRanges ? undefined : referencing.sourceRange,
        // The outermost reference wins: it is the one written in the document.
        input.keepSourceRanges ? ((referencing as PlacedNode).reusedAt ?? referencing.sourceRange) : undefined,
      ),
    rebaseHref: (href: string, from: DitaNode) => {
      const file = (from as PlacedNode).origin?.file;
      // The document's own elements (and the document itself, reached through a loop) read as written.
      if (!file || !href || file === ownFile) return href;
      // A web address and a target outside the doc set (scope external or peer) read as written.
      const scope = from.attributes?.scope;
      if (href.startsWith('//') || URL_SCHEME_RE.test(href) || isAbsolute(href)) return href;
      if (scope === 'external' || scope === 'peer') return href;
      // From the topic's folder, as the readers decode what they are given: escaped again.
      const toTopic = (abs: string): string => {
        const rel = relative(docDir, abs).replace(/\\/g, '/');
        // Another drive has no relative path: the absolute one is read the same way.
        if (isAbsolute(rel)) return rel;
        return rel.split('/').map((s) => (s === '..' || s === '.' ? s : encodeURIComponent(s))).join('/');
      };
      // A fragment alone names an element of the file the content is written in, not of this page.
      if (href.startsWith('#')) return toTopic(file) + href;
      const baseDir = dirname(file);
      if (resolve(baseDir) === resolve(docDir)) return href;
      const hashIdx = href.indexOf('#');
      const pathPart = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
      const fragment = hashIdx >= 0 ? href.slice(hashIdx) : '';
      if (!pathPart) return href;
      return toTopic(resolve(baseDir, decodeHrefPart(pathPart))) + fragment;
    },
    noteLabels: detectNoteLabels(ownRoot, uiLanguage),
    draftCommentLabel: detectDraftCommentLabel(ownRoot, uiLanguage),
    draftCommentMeta: detectDraftCommentMetaLabels(ownRoot, uiLanguage),
    suppressIndexterm: input.suppressIndexterm,
    suppressDraftComment: input.suppressDraftComment,
    extraProfilingAttrs: input.extraProfilingAttrs,
    getImageDimensions: (relPath: string) => {
      try {
        const absPath = resolve(docDir, decodeHrefPart(relPath));
        // An image's dimensions are emitted as width/height attributes, so
        // the file is a genuine dependency of the rendered HTML and has to be
        // recorded alongside the conref/title targets (only when the caller
        // passes a sink -- the preview and diff paths do not).
        input.collectDependencies?.add(absPath);
        return readImageDimensions(absPath);
      } catch {
        return undefined;
      }
    },
  };

  if (input.markConrefs && input.docFile) {
    const docFile = input.docFile;
    // origins only holds elements resolved from another file or through a
    // chain; a same-document target has none, and lives in docFile.
    ctx.conrefSource = (target: DitaNode) => fileCache.originOf(target)?.file ?? docFile;
  }

  if (input.includeIndexLabel) ctx.indexLabel = detectIndexLabel(ownRoot, uiLanguage);
  if (input.bookMembers) ctx.isInCurrentBook = makeIsInCurrentBook(docDir, input.bookMembers);
  if (input.clickableExternalXrefs) ctx.clickableExternalXrefs = true;

  if (input.refErrors) {
    const texts: RefErrorTexts = { ...DEFAULT_REF_ERROR_TEXTS, ...input.refErrorTexts };
    ctx.refErrorTexts = texts;
    // Same shared cache as the conref/title resolvers: a target probed here
    // is usually one they already loaded, and every probe (missing files
    // included) joins touchedFiles for the caller's dependency set.
    const diagnose = makeRefErrorResolver(docDir, ownRoot, fileCache, texts);
    ctx.refError = (ref: string, from?: DitaNode) => diagnose(ref, placedOrigin(from));
  }

  // conkeyref rides on the same file cache: a key's href resolves against the
  // map that defined it (baseDir), not the topic being rendered, so it needs
  // the absolute-path loader rather than the docDir-relative conref resolver.
  // Discovered from keyMap by identity unless the caller passed defs directly.
  let lastLoaded: { file?: string; root: DitaNode } | undefined;
  const flatDefs = input.keyDefs ?? getKeyDefs(keyMap);
  // Definitions come from the same scope as the text, so a conkeyref or an xref keyref
  // cannot reach one scope's file while the text shows another's. Defs handed in
  // explicitly (tests) are used as given.
  const keyDefs: KeyDefLookup | undefined =
    flatDefs && !input.keyDefs && scopeIndex && keyChains
      ? { get: (name) => resolveKeyInScope(name, keyChains, scopeIndex.defs) }
      : flatDefs;
  if (keyDefs && flatDefs && flatDefs.size > 0) {
    // A keyref on a link-shaped element (topic/xref) resolves to the key's
    // resource target as its effective href. The keydef's href is relative
    // to the map that defined it, but every href the renderer consumes
    // (isInCurrentBook, resolveTitle, the preview's own open-by-href) is
    // relative to the DOCUMENT's folder -- so rebase here, preserving any
    // element-id fragment, and hand through the shapes that are not
    // filesystem paths (URL schemes, absolute paths) untouched.
    ctx.resolveKeyText = (keyref: string): string | undefined => keyDefs.get(splitKeyref(keyref).key)?.text;
    ctx.resolveKeyHref = (keyref: string): string | undefined => {
      const { key, elementId } = splitKeyref(keyref);
      const def = keyDefs.get(key);
      if (!def?.href) return undefined;
      const raw = elementId ? elementHref(def.baseDir, def.href, elementId) : def.href;
      if (URL_SCHEME_RE.test(raw) || isAbsolute(raw)) return raw;
      const hashIdx = raw.indexOf('#');
      const pathPart = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
      const fragment = hashIdx >= 0 ? raw.slice(hashIdx) : '';
      if (!pathPart) return fragment || undefined;
      const abs = resolve(def.baseDir, decodeHrefPart(pathPart));
      return relative(docDir, abs).replace(/\\/g, '/') + fragment;
    };
    // `key/element` stands for `file#topic/element`. A key whose href names no topic means the file's first
    // topic; when that cannot be read, or the target is not a DITA file, the key's href is used as it is.
    const elementHref = (baseDir: string, href: string, elementId: string): string => {
      const [path, fragment = ''] = href.split('#');
      if (URL_SCHEME_RE.test(path) || isNonDitaTarget(path)) return href;
      const topicId = fragment.split('/')[0] || firstTopicId(loadTopic(baseDir, href));
      return topicId ? `${path}#${topicId}/${elementId}` : href;
    };
    const loadTopic = (baseDir: string, href: string): DitaNode | undefined => {
      const absPath = resolve(baseDir, decodeHrefPart(href.split('#')[0]));
      // A conkeyref target is a real dependency of the rendered HTML, exactly
      // like a conref target; record it when the caller tracks dependencies.
      input.collectDependencies?.add(absPath);
      return fileCache.loadAbsPath(absPath);
    };
    const glossaryElementName = (node: DitaNode): GlossaryElement | undefined =>
      node.baseType === 'topic/abbreviated-form' ? 'abbreviated-form' : node.baseType === 'topic/term' ? 'term' : undefined;
    // The entry a key names, read on its own; `seen` breaks a chain of entries that refers back to itself.
    const resolveGlossaryEntry = (
      name: GlossaryElement,
      keyref: string,
      seen: ReadonlySet<string>,
    ): string | undefined => {
      const { key, elementId } = splitKeyref(keyref);
      const def = keyDefs.get(key);
      // The key's own text wins; `key/element` addresses something inside the entry, not the entry's term.
      if (elementId || !def?.href || def.text !== undefined) return undefined;
      const [path, fragment = ''] = def.href.split('#');
      if (URL_SCHEME_RE.test(path) || isNonDitaTarget(path)) return undefined;
      const at = `${resolve(def.baseDir, decodeHrefPart(path))}#${fragment.split('/')[0] || ''}\n${name}`;
      if (seen.has(at)) return undefined;
      const root = loadTopic(def.baseDir, def.href);
      if (!root) return undefined;
      const next = new Set(seen);
      next.add(at);
      const entryFile = resolve(def.baseDir, decodeHrefPart(path));
      const reuse = (node: DitaNode, parent: DitaNode | undefined): DitaNode => {
        const { conref, conkeyref } = node.attributes ?? {};
        // An element reached through a reference keeps the file noted for it; a child takes its parent's.
        if (!fileCache.originOf(node)) {
          fileCache.noteOrigin(node, (parent && fileCache.originOf(parent)) || { file: entryFile, root });
        }
        return conref || conkeyref ? (ctx.resolveChainHop!(node) ?? node) : node;
      };
      return glossaryText(root, fragment.split('/')[0] || undefined, name, reuse, (node, inner, chain) => {
        const innerName = glossaryElementName(node);
        const glossary = innerName ? resolveGlossaryEntry(innerName, inner, chain) : undefined;
        return glossary ?? lookupKey(inner);
      }, next);
    };
    ctx.resolveGlossaryText = (node: DitaNode): string | undefined => {
      const name = glossaryElementName(node);
      const keyref = node.attributes?.keyref;
      if (!name || !keyref) return undefined;
      return resolveGlossaryEntry(name, keyref, new Set());
    };
    ctx.resolveConkeyref = (conkeyref: string) => {
      const el = resolveConkeyref(conkeyref, keyDefs, (baseDir, href) => {
        const absPath = resolve(baseDir, decodeHrefPart(href.split('#')[0]));
        const root = loadTopic(baseDir, href);
        if (root) lastLoaded = { file: absPath, root };
        return root;
      });
      if (el && lastLoaded) fileCache.noteOrigin(el, lastLoaded);
      return el;
    };
    // DITA 1.3, @conrefend: the key's target replaces the file and topic part of @conrefend, whose element
    // id alone says where the range stops.
    ctx.resolveConkeyrefRange = (conkeyref: string, conrefend: string) => {
      lastLoaded = undefined;
      const start = ctx.resolveConkeyref!(conkeyref);
      const loaded = lastLoaded as { file?: string; root: DitaNode } | undefined;
      const endId = conrefend.split('#')[1]?.split('/').pop();
      const startId = start?.attributes?.id;
      if (!loaded || !startId || !endId) return undefined;
      const run = siblingRun(loaded.root, startId, loaded.root, endId);
      for (const element of run ?? []) fileCache.noteOrigin(element, loaded);
      return run;
    };
    // Only with a key space (this block): a topic previewed with no map has
    // no keys at all, and "key is not defined" there would flag every
    // conkeyref for a reason the author cannot act on.
    if (input.refErrors) {
      const texts: RefErrorTexts = { ...DEFAULT_REF_ERROR_TEXTS, ...input.refErrorTexts };
      ctx.conkeyrefError = (conkeyref: string) => {
        const failure = diagnoseConkeyref(
          conkeyref,
          keyDefs,
          loadTopic,
          (baseDir, href) => exists(resolve(baseDir, decodeHrefPart(href.split('#')[0]))),
          (baseDir, href) => isReadAllowed(resolve(baseDir, decodeHrefPart(href.split('#')[0]))),
        );
        return failure === undefined ? undefined : texts[failure];
      };
    }
  }

  // One hop further along a reference chain, resolved relative to the file
  // that holds `from`. conkeyref wins over conref when it resolves, the same
  // rule as the first hop (an unresolvable conkeyref falls back to conref).
  ctx.resolveChainHop = (from: DitaNode): DitaNode | undefined => {
    const conkeyref = from.attributes?.conkeyref;
    if (conkeyref && ctx.resolveConkeyref) {
      lastLoaded = undefined;
      const viaKey = ctx.resolveConkeyref(conkeyref);
      if (viaKey) return viaKey;
    }
    const conref = from.attributes?.conref;
    return conref ? conrefResolver(conref, from) : undefined;
  };

  // The context outlives this call and is used by whoever renders with it, so its own
  // closures keep the runtime they were made under. Functions the host passed in and
  // the context holds as given (asWebviewUri today) keep their identity.
  const hostCallbacks = Object.values(input).filter((v) => typeof v === 'function');
  return { ctx: bindRuntimeMethods(ctx, hostCallbacks), touchedFiles: () => fileCache.touchedFiles() };
}
