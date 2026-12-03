// VS Code glue for the DITA language features: go-to-definition,
// completion, document symbols and broken-reference diagnostics.
// The text/offset logic lives in ditaLanguageUtils.ts and the folder walk
// behind href/conref completion in referenceableFiles.ts -- both unit-tested,
// and neither imports vscode, which is what keeps them testable that way.

import { hostPath } from '../hostPath';
import { warnToConsole } from '../warnToConsole';
import * as vscode from 'vscode';
import { existsSync, readFileSync } from 'fs';
import { dirname, isAbsolute, resolve, normalize } from 'path';
import { formatLocalizedRole } from './bookRoleL10n';
import {
  collectIds,
  collectMapSymbols,
  collectRefEntries,
  collectTopicSymbols,
  DocSymbolSpec,
  offsetToLineCol,
  splitRefFragment,
  collectReferenceableFiles,
  WalkEntry,
  parseDita,
  parseDitamap,
  preprocessEntities,
  DitaNode,
} from '@dita-viewer/core';
import {
  collectUnknownElements,
  findConrefTargetOffset,
  findEnclosingKeydefKeys,
  findIdAttrAt,
  findKeyDefinitionOffset,
  findKeysAttrAt,
  findRefAttrAt,
  findUnclosedTag,
  getAttributesForTag,
  getAutoCloseTag,
  getCloseTagCompletion,
  getCompletionContext,
  isExternalRef,
  STANDARD_TAG_TO_BASETYPE,
  MAP_STANDARD_TAG_TO_BASETYPE,
} from '@dita-viewer/core/internal';
import { buildKeyMap, getKeySourceMaps } from '../editor/DitaViewerProvider';
import { onKeyContextChanged } from '../editor/keyContext';
import { decodeHrefPart } from '../editor/ditaRenderUtils';
import { findBrokenRefs } from '@dita-viewer/core';
import { refTargetOf } from '@dita-viewer/core/internal';
import { scanMarkup } from './xmlTagBalance';
import { isDiffVirtualScheme } from '../editor/diffScheme';

const DITA_SELECTOR: vscode.DocumentSelector = [
  { language: 'dita' },
  { language: 'ditamap' },
  { pattern: '**/*.dita' },
  { pattern: '**/*.ditamap' },
];

// A document the diagnostics apply to. The source-diff view's virtual files
// (`dita-diff:`) match the .dita pattern but live at the scheme's root, so every
// relative image and conref in them would be reported as missing.
function isLintTarget(document: vscode.TextDocument): boolean {
  if (isDiffVirtualScheme(document.uri.scheme)) return false;
  return vscode.languages.match(DITA_SELECTOR, document) > 0;
}

function isMapDocument(document: vscode.TextDocument): boolean {
  return document.languageId === 'ditamap' || document.uri.fsPath.toLowerCase().endsWith('.ditamap');
}

// ── Definition provider ──

const MAP_SCAN_LIMIT = 50;

/**
 * Finds the location of the keydef that defines a key: scans the maps the key
 * space comes from (the context map, or the ancestor-folder ditamaps),
 * then follows ditamap references from those maps (the same key space
 * buildKeyMap uses, but yielding a source location).
 */
function findKeyDefinitionLocation(docUri: vscode.Uri, key: string): vscode.Location | undefined {
  const queue = getKeySourceMaps(docUri);
  const visited = new Set<string>();
  while (queue.length > 0 && visited.size < MAP_SCAN_LIMIT) {
    const mf = resolve(queue.shift()!);
    if (visited.has(mf)) continue;
    visited.add(mf);
    let text: string;
    try {
      text = readFileSync(mf, 'utf-8');
    } catch {
      continue;
    }
    const off = findKeyDefinitionOffset(text, key);
    if (off >= 0) {
      const { line, col } = offsetToLineCol(text, off);
      return new vscode.Location(vscode.Uri.file(mf), new vscode.Position(line, col));
    }
    // Follow referenced ditamaps so keydefs in included maps are found too
    const refRe = /href\s*=\s*"([^"]+\.ditamap)"/gi;
    let m: RegExpExecArray | null;
    while ((m = refRe.exec(text)) !== null) {
      const p = m[1];
      if (!isExternalRef(p) && !isAbsolute(p)) queue.push(resolve(dirname(mf), p));
    }
  }
  return undefined;
}

class DitaDefinitionProvider implements vscode.DefinitionProvider {
  provideDefinition(
    document: vscode.TextDocument,
    position: vscode.Position,
  ): vscode.Definition | undefined {
    const text = document.getText();
    const offset = document.offsetAt(position);
    const hit = findRefAttrAt(text, offset);
    if (!hit || !hit.value) return undefined;

    // keyref / conkeyref: jump to the keydef in the defining ditamap.
    // conkeyref is "key/elementId" — the key part locates the map entry.
    if (hit.attr === 'keyref' || hit.attr === 'conkeyref') {
      const key = hit.value.split('/')[0];
      if (!key) return undefined;
      return findKeyDefinitionLocation(document.uri, key);
    }

    // conref / href: "file.dita#topicId/elementId", "file.dita" or "#topicId"
    if (isExternalRef(hit.value, hit.scope)) return undefined;
    const hashIdx = hit.value.indexOf('#');
    const filePart = hashIdx >= 0 ? hit.value.substring(0, hashIdx) : hit.value;
    const fragment = hashIdx >= 0 ? hit.value.substring(hashIdx + 1) : '';

    const docDir = dirname(document.uri.fsPath);
    const targetPath = filePart ? resolve(docDir, decodeHrefPart(filePart)) : document.uri.fsPath;
    if (!existsSync(targetPath)) return undefined;

    if (!fragment) {
      return new vscode.Location(vscode.Uri.file(targetPath), new vscode.Position(0, 0));
    }
    let targetText: string;
    try {
      targetText = filePart ? readFileSync(targetPath, 'utf-8') : text;
    } catch {
      return undefined;
    }
    const targetOff = findConrefTargetOffset(targetText, fragment);
    if (targetOff < 0) {
      // Fragment unresolved: still land at the top of the file
      return new vscode.Location(vscode.Uri.file(targetPath), new vscode.Position(0, 0));
    }
    const { line, col } = offsetToLineCol(targetText, targetOff);
    return new vscode.Location(vscode.Uri.file(targetPath), new vscode.Position(line, col));
  }
}

// ── Reference provider (Find All References) ──
//
// The reverse of go-to-definition: given a definition site (an id="..." or
// a keydef's keys="...") or a reference site (href/conref/keyref/conkeyref
// value), finds every OTHER place in the workspace that points at the same
// thing. Unlike go-to-definition, which only needs the current document's
// text, this has to scan every .dita/.ditamap file in the workspace --
// there's no index, so every invocation is a fresh read+regex pass over
// each candidate file. That's the same cost class as VS Code's built-in
// text search and is fine for an on-demand (not automatic) action, but
// will get slower, not faster, as a workspace grows into the tens of
// thousands of files; there's no artificial result cap here on purpose --
// silently truncating "Find All References" results would be worse than
// a slow-but-complete answer.
const REFERENCE_SCAN_GLOB = '**/*.{dita,ditamap}';
const REFERENCE_SCAN_EXCLUDE = '**/{node_modules,out,dist}/**';

interface ReferenceTarget {
  kind: 'key' | 'id' | 'file';
  /** For kind 'key': every key name to search for (a keydef's keys="a b c"
   *  declares several aliases for the same target -- clicking anywhere in
   *  that keydef other than one specific key token should search for
   *  usages of ALL of them, not just the first). For kind 'id': the
   *  target topic id (always exactly one). */
  names?: string[];
  /** For kind 'id' | 'file': absolute path of the target file. */
  filePath?: string;
  /** Location of the definition/declaration itself, if resolvable, so it
   *  can be included in results when the caller asked for it. */
  declaration?: vscode.Location;
}

/** Figures out what the cursor is "on" in reference-search terms: a key
 *  definition, an id declaration, a reference to either of those (resolved
 *  to its target the same way go-to-definition would), or -- falling all
 *  the way back -- nothing specific, in which case the whole containing
 *  file becomes the target ("who references this topic"). */
function resolveReferenceTarget(document: vscode.TextDocument, text: string, offset: number): ReferenceTarget {
  const keysHit = findKeysAttrAt(text, offset);
  if (keysHit) {
    return {
      kind: 'key',
      names: [keysHit.key],
      declaration: new vscode.Location(document.uri, document.positionAt(keysHit.valueStart)),
    };
  }

  // Broader than the exact-token match above: cursor anywhere else inside
  // the enclosing <keydef> element (its <keyword> display text, href,
  // topicmeta, whitespace) -- see findEnclosingKeydefKeys' own comment for
  // why this matters. Falls through to the generic "file" case below
  // otherwise, which technically returns results but answers a different,
  // confusing question ("who references this ditamap") for someone who
  // clicked the key's human-readable label expecting "who uses this key".
  const keydefHit = findEnclosingKeydefKeys(text, offset);
  if (keydefHit) {
    return { kind: 'key', names: keydefHit.keys };
  }

  const idHit = findIdAttrAt(text, offset);
  if (idHit) {
    return {
      kind: 'id',
      names: [idHit.id],
      filePath: document.uri.fsPath,
      declaration: new vscode.Location(document.uri, document.positionAt(idHit.valueStart)),
    };
  }

  // Cursor on a reference value itself (not a declaration) -- resolve it to
  // its target the same way DitaDefinitionProvider does, then search for
  // OTHER referencers of that same target rather than of this document.
  const refHit = findRefAttrAt(text, offset);
  if (refHit && refHit.value) {
    if (refHit.attr === 'keyref' || refHit.attr === 'conkeyref') {
      const key = refHit.value.split('/')[0];
      if (key) {
        const declLoc = findKeyDefinitionLocation(document.uri, key);
        return { kind: 'key', names: [key], declaration: declLoc };
      }
    } else if (!isExternalRef(refHit.value, refHit.scope)) {
      const hashIdx = refHit.value.indexOf('#');
      const filePart = hashIdx >= 0 ? refHit.value.substring(0, hashIdx) : refHit.value;
      const fragment = hashIdx >= 0 ? refHit.value.substring(hashIdx + 1) : '';
      const docDir = dirname(document.uri.fsPath);
      const targetPath = filePart ? resolve(docDir, decodeHrefPart(filePart)) : document.uri.fsPath;
      if (existsSync(targetPath)) {
        // The addressed element id, not the topic-scope segment. This has to
        // name the same thing the declaration site above names -- an
        // id="..." value -- and the same thing Go to Definition lands on,
        // since findConrefTargetOffset scopes by topicId but resolves to the
        // element. Naming the topic here made "find references" from a conref
        // answer the broader "who references anything in that topic", and
        // made this path disagree with the declaration-site path below.
        const { elementId } = splitRefFragment(fragment);
        if (elementId) {
          return { kind: 'id', names: [elementId], filePath: targetPath };
        }
        return { kind: 'file', filePath: targetPath };
      }
    }
  }

  // Nothing specific under the cursor -- fall back to "who references this
  // file", which is the most common ask ("what points at this topic?").
  return { kind: 'file', filePath: document.uri.fsPath };
}

class DitaReferenceProvider implements vscode.ReferenceProvider {
  async provideReferences(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.ReferenceContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.Location[]> {
    const text = document.getText();
    const offset = document.offsetAt(position);
    const target = resolveReferenceTarget(document, text, offset);

    const results: vscode.Location[] = [];
    if (context.includeDeclaration && target.declaration) {
      results.push(target.declaration);
    }

    const docFsPath = document.uri.fsPath;
    let candidateUris: vscode.Uri[];
    try {
      candidateUris = await vscode.workspace.findFiles(REFERENCE_SCAN_GLOB, REFERENCE_SCAN_EXCLUDE);
    } catch (e) {
      console.warn('Find All References: workspace file scan failed:', e instanceof Error ? e.message : e);
      return results;
    }

    for (const uri of candidateUris) {
      if (token.isCancellationRequested) break;
      let candidateText: string;
      try {
        candidateText = uri.fsPath === docFsPath ? text : readFileSync(uri.fsPath, 'utf-8');
      } catch (e) {
        console.warn(`Find All References: could not read ${uri.fsPath}:`, e instanceof Error ? e.message : e);
        continue;
      }

      const candidateDir = dirname(uri.fsPath);
      for (const entry of collectRefEntries(candidateText)) {
        if (isExternalRef(entry.value, entry.scope)) continue;

        if (target.kind === 'key') {
          if (entry.attr !== 'keyref' && entry.attr !== 'conkeyref') continue;
          if (!target.names?.includes(entry.value.split('/')[0])) continue;
        } else {
          if (entry.attr !== 'href' && entry.attr !== 'conref') continue;
          const hashIdx = entry.value.indexOf('#');
          const filePart = hashIdx >= 0 ? entry.value.substring(0, hashIdx) : entry.value;
          const fragment = hashIdx >= 0 ? entry.value.substring(hashIdx + 1) : '';
          const resolvedPath = filePart ? resolve(candidateDir, decodeHrefPart(filePart)) : uri.fsPath;
          if (normalize(resolvedPath) !== normalize(target.filePath || '')) continue;
          // Compare the addressed element id, not the topic-scope segment.
          // In the standard two-part "topicId/elementId" form those are
          // different strings by definition, so matching on the first segment
          // could never equal an id="..." value: every conref was skipped and
          // Find All References from a declaration returned the declaration
          // itself and nothing else. A one-part fragment addresses the topic,
          // where the element id IS the topic id -- that case is unchanged.
          if (target.kind === 'id' && splitRefFragment(fragment).elementId !== target.names?.[0]) {
            continue;
          }
          // target.kind === 'file': any href/conref resolving to the file
          // counts, fragment or not.
        }

        const { line, col } = offsetToLineCol(candidateText, entry.valueStart);
        results.push(new vscode.Location(uri, new vscode.Position(line, col)));
      }
    }

    return results;
  }
}

// ── Completion provider ──

/**
 * Lists referenceable files under a directory (recursive, depth-limited).
 *
 * The rules live in referenceableFiles.ts and are unit-tested there against a
 * synthetic tree; this is only the vscode adapter, responsible for two things.
 *
 * Reading directories through workspace.fs.readDirectory rather than
 * readdirSync. That call returns names and types together, which is also why
 * the per-entry statSync this used to do is gone: on an image-heavy document
 * set the synchronous version measured 158ms for 43 directory reads plus 6044
 * stats, and every one of those stats was only being asked "is this a
 * directory". Awaiting the reads is what keeps that work off the extension
 * host's JS thread while the user is typing.
 *
 * Passing the cancellation token down. VS Code abandons a completion request
 * the moment the next character is typed, so the walk checks between
 * directories and stops instead of finishing work nobody will see.
 */
async function listReferenceableFiles(
  baseDir: string,
  token: vscode.CancellationToken,
): Promise<string[]> {
  return collectReferenceableFiles(
    baseDir,
    async (dir: string): Promise<WalkEntry[]> => {
      const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(dir));
      return entries.map(([name, type]) => ({
        name,
        // FileType is a bitmask: a symlink to a directory reports
        // Directory | SymbolicLink. Testing the bit rather than equality keeps
        // the behaviour of the statSync this replaces, which followed symlinks.
        isDirectory: (type & vscode.FileType.Directory) !== 0,
      }));
    },
    { isCancelled: (): boolean => token.isCancellationRequested, onWarning: warnToConsole },
  );
}

class DitaCompletionProvider implements vscode.CompletionItemProvider {
  /**
   * Async because the href/conref branch walks the folder tree. VS Code calls
   * this on every trigger character -- '<', '"', ' ', '#' -- so a synchronous
   * walk of a document set with a few thousand images blocks the extension
   * host for the length of that walk on every keystroke, and the block is
   * global: nothing else in the extension runs meanwhile either. The other
   * branches return straight away, so awaiting costs them nothing.
   */
  async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ): Promise<vscode.CompletionItem[] | undefined> {
    const text = document.getText();
    const offset = document.offsetAt(position);
    const ctx = getCompletionContext(text, offset);
    if (ctx.kind === 'none') return undefined;

    if (ctx.kind === 'tag') {
      // "</" → offer the closing tag for the innermost unclosed element
      if (ctx.closing) {
        const ltOffset = offset - (ctx.prefix?.length || 0) - 2;
        const open = findUnclosedTag(text.substring(0, Math.max(ltOffset, 0)));
        if (!open) return undefined;
        const item = new vscode.CompletionItem(`/${open}`, vscode.CompletionItemKind.Class);
        item.insertText = `${open}>`;
        item.range = new vscode.Range(document.positionAt(offset - (ctx.prefix?.length || 0)), position);
        return [item];
      }
      const tagMap = isMapDocument(document) ? MAP_STANDARD_TAG_TO_BASETYPE : STANDARD_TAG_TO_BASETYPE;
      return Object.keys(tagMap).map((tag) => {
        const item = new vscode.CompletionItem(tag, vscode.CompletionItemKind.Class);
        item.detail = tagMap[tag];
        // Only the name is inserted (attributes may follow); the closing tag
        // is added by the auto-close handler the moment '>' is typed
        return item;
      });
    }

    if (ctx.kind === 'attrName') {
      return getAttributesForTag(ctx.tagName).map((attr) => {
        const item = new vscode.CompletionItem(attr, vscode.CompletionItemKind.Property);
        item.insertText = new vscode.SnippetString(`${attr}="$1"`);
        return item;
      });
    }

    // attrValue
    if (ctx.attrName === 'keyref' || ctx.attrName === 'conkeyref' || ctx.attrName === 'keys') {
      if (ctx.attrName === 'keys') return undefined; // keys defines, not references
      const keyMap = buildKeyMap(document.uri);
      const items: vscode.CompletionItem[] = [];
      for (const [key, value] of keyMap) {
        const item = new vscode.CompletionItem(key, vscode.CompletionItemKind.Constant);
        item.detail = value !== key ? value : undefined;
        items.push(item);
      }
      return items.length > 0 ? items : undefined;
    }

    if (ctx.attrName === 'href' || ctx.attrName === 'conref') {
      const docDir = dirname(document.uri.fsPath);
      const prefix = ctx.prefix || '';
      const hashIdx = prefix.indexOf('#');
      if (hashIdx >= 0) {
        // After '#': suggest ids from the target file (or this file when empty)
        const filePart = prefix.substring(0, hashIdx);
        const targetPath = filePart ? resolve(docDir, decodeHrefPart(filePart)) : document.uri.fsPath;
        let targetText: string;
        try {
          targetText = filePart ? readFileSync(targetPath, 'utf-8') : text;
        } catch {
          return undefined;
        }
        const fragTyped = prefix.substring(hashIdx + 1);
        const replaceFrom = (ctx.valueStart || offset) + hashIdx + 1 + fragTyped.lastIndexOf('/') + 1;
        return collectIds(targetText).map((id) => {
          const item = new vscode.CompletionItem(id, vscode.CompletionItemKind.Reference);
          item.range = new vscode.Range(document.positionAt(replaceFrom), position);
          return item;
        });
      }
      const files = await listReferenceableFiles(docDir, token);
      return files.map((rel) => {
        const item = new vscode.CompletionItem(rel, vscode.CompletionItemKind.File);
        if (ctx.valueStart !== undefined) {
          item.range = new vscode.Range(document.positionAt(ctx.valueStart), position);
        }
        return item;
      });
    }

    // A few enum-valued attributes worth offering
    if (ctx.attrName === 'type' && ctx.tagName === 'note') {
      return ['note', 'tip', 'important', 'caution', 'warning', 'danger', 'attention', 'remember', 'restriction'].map(
        (v) => new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember),
      );
    }
    if (ctx.attrName === 'scope') {
      return ['local', 'peer', 'external'].map(
        (v) => new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember),
      );
    }
    if (ctx.attrName === 'format') {
      return ['dita', 'ditamap', 'html', 'pdf'].map(
        (v) => new vscode.CompletionItem(v, vscode.CompletionItemKind.EnumMember),
      );
    }
    return undefined;
  }
}

// ── Document symbol provider ──

const SYMBOL_KINDS: Record<DocSymbolSpec['kind'], vscode.SymbolKind> = {
  topic: vscode.SymbolKind.Class,
  section: vscode.SymbolKind.String,
  ref: vscode.SymbolKind.File,
  head: vscode.SymbolKind.Namespace,
  structural: vscode.SymbolKind.Package,
  keydef: vscode.SymbolKind.Key,
};

class DitaDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
  provideDocumentSymbols(document: vscode.TextDocument): vscode.DocumentSymbol[] | undefined {
    try {
      const xml = preprocessEntities(document.getText());
      const isMap = isMapDocument(document);
      const doc = isMap ? parseDitamap(xml) : parseDita(xml);
      const specs = isMap ? collectMapSymbols(doc.root, formatLocalizedRole) : collectTopicSymbols(doc.root);
      const maxLine = Math.max(0, document.lineCount - 1);

      const toSymbol = (spec: DocSymbolSpec): vscode.DocumentSymbol => {
        const startLine = Math.min(Math.max(spec.range.startLine, 0), maxLine);
        const endLine = Math.min(Math.max(spec.range.endLine, startLine), maxLine);
        const range = new vscode.Range(
          new vscode.Position(startLine, 0),
          document.lineAt(endLine).range.end,
        );
        const symbol = new vscode.DocumentSymbol(
          spec.name,
          spec.detail || '',
          SYMBOL_KINDS[spec.kind],
          range,
          new vscode.Range(new vscode.Position(startLine, 0), new vscode.Position(startLine, 0)),
        );
        symbol.children = spec.children.map(toSymbol);
        return symbol;
      };
      return specs.map(toSymbol);
    } catch {
      // Malformed XML while typing — outline simply stays empty
      return undefined;
    }
  }
}

// ── Broken reference diagnostics ──

const DEBOUNCE_MS = 700;

function validateDocument(document: vscode.TextDocument, collection: vscode.DiagnosticCollection): void {
  if (!isLintTarget(document)) return;
  const text = document.getText();
  const docPath = document.uri.fsPath;
  const diagnostics: vscode.Diagnostic[] = [];

  let keySpace: Map<string, string> | undefined;
  const getKeySpace = () => {
    if (!keySpace) keySpace = buildKeyMap(document.uri);
    return keySpace;
  };

  // The same rule "Fix Broken References…" repairs: a reference whose file
  // part resolves to nothing on disk. It covers conrefend, data and
  // longdescref as well, which the navigable set scanned below does not.
  for (const ref of findBrokenRefs({
    file: { path: docPath, text },
    exists: existsSync,
    pathOps: hostPath,
  })) {
    const d = new vscode.Diagnostic(
      new vscode.Range(document.positionAt(ref.valueStart), document.positionAt(ref.valueEnd)),
      vscode.l10n.t('Referenced file not found: {0}', ref.filePart),
      vscode.DiagnosticSeverity.Error,
    );
    d.source = 'dita';
    d.code = 'missing-file';
    diagnostics.push(d);
  }

  for (const entry of collectRefEntries(text)) {
    if (!entry.value) continue;

    if (entry.attr === 'keyref' || entry.attr === 'conkeyref') {
      const key = entry.value.split('/')[0];
      if (key && !getKeySpace().has(key)) {
        const range = new vscode.Range(
          document.positionAt(entry.valueStart),
          document.positionAt(entry.valueEnd),
        );
        const d = new vscode.Diagnostic(
          range,
          vscode.l10n.t('Key "{0}" is not defined in any DITA map.', key),
          vscode.DiagnosticSeverity.Warning,
        );
        d.source = 'dita';
        d.code = 'undefined-key';
        diagnostics.push(d);
      }
      continue;
    }

    // href / conref. A missing target was already reported above, by the rule
    // "Fix Broken References…" uses; what is left here is the id that a
    // fragment names.
    if (entry.attr !== 'href' && entry.attr !== 'conref') continue;
    if (isExternalRef(entry.value, entry.scope)) continue;
    const target = refTargetOf(entry.value, entry.scope, docPath, hostPath);
    if (!target || !target.fragment) continue;
    if (!/\.(dita|xml)$/i.test(target.filePart || docPath)) continue;

    // A same-file reference (filePart === '') is checked in this document's
    // unsaved text, never in what is on disk.
    const sameFile = !target.filePart;
    if (!sameFile && !existsSync(target.targetPath)) continue;
    let targetText: string;
    try {
      targetText = sameFile ? text : readFileSync(target.targetPath, 'utf-8');
    } catch {
      continue;
    }
    const fragment = target.fragment.slice(1);
    if (findConrefTargetOffset(targetText, fragment) < 0) {
      const d = new vscode.Diagnostic(
        new vscode.Range(document.positionAt(entry.valueStart), document.positionAt(entry.valueEnd)),
        vscode.l10n.t('Target id "{0}" not found in {1}.', fragment, target.filePart || vscode.l10n.t('this file')),
        vscode.DiagnosticSeverity.Warning,
      );
      d.source = 'dita';
      d.code = 'missing-id';
      diagnostics.push(d);
    }
  }

  diagnostics.push(...collectWellFormednessDiagnostics(document));
  diagnostics.push(...collectUnknownElementDiagnostics(document));

  collection.set(document.uri, diagnostics);
}

// Tag-balance errors (unclosed element, stray end tag, unterminated tag), so
// malformed source like <b><uicontrol>x</b></uicontrol> is flagged in the
// editor instead of only failing later in Oxygen / DITA-OT.
function collectWellFormednessDiagnostics(document: vscode.TextDocument): vscode.Diagnostic[] {
  return scanMarkup(document.getText()).issues.map((issue) => {
    const range = new vscode.Range(document.positionAt(issue.start), document.positionAt(issue.end));
    const name = issue.tagName ?? '';
    let message: string;
    switch (issue.kind) {
      case 'unclosed-element':
        message = vscode.l10n.t('The element type "{0}" must be terminated by the matching end-tag "</{0}>".', name);
        break;
      case 'unexpected-end-tag':
        message = vscode.l10n.t('The end-tag "</{0}>" has no matching start-tag.', name);
        break;
      case 'unterminated-markup':
        message = vscode.l10n.t('This tag is not terminated: expected ">".');
        break;
      default:
        message = vscode.l10n.t('Invalid markup: "<" must start a tag, or be written as "&lt;".');
    }
    const d = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Error);
    d.source = 'dita';
    d.code = 'malformed-xml';
    return d;
  });
}

// renderEffectiveNode() in renderer.ts drops any element the parser could not
// assign a base type to -- silently rendering its children in its place, no
// visual trace the element itself existed. Parsing here is a second parse
// of the same document provideDocumentSymbols() already does independently
// (both run on their own VS Code-driven schedule; there is no shared cache
// between them), which costs one document's worth of SAX parsing on this
// validator's own 700ms debounce -- proportional to a single open file, not
// the book-mode multi-topic assembly the render-cache work above is about.
// A malformed document while typing is expected and not an error to
// surface here; provideDocumentSymbols already tolerates the same failure
// the same way, by returning nothing rather than throwing through the
// caller.
function collectUnknownElementDiagnostics(document: vscode.TextDocument): vscode.Diagnostic[] {
  let root: DitaNode;
  try {
    const xml = preprocessEntities(document.getText());
    const isMap = isMapDocument(document);
    root = (isMap ? parseDitamap(xml) : parseDita(xml)).root;
  } catch {
    return [];
  }

  const maxLine = Math.max(0, document.lineCount - 1);
  return collectUnknownElements(root).map((entry) => {
    const startLine = Math.min(Math.max(entry.sourceRange.startLine, 0), maxLine);
    const endLine = Math.min(Math.max(entry.sourceRange.endLine, startLine), maxLine);
    let start = new vscode.Position(startLine, Math.max(0, entry.sourceRange.startCol));
    let end = new vscode.Position(endLine, Math.max(0, entry.sourceRange.endCol));
    if (!end.isAfter(start)) {
      // A self-closing unknown element (sax fires onopentag/onclosetag at
      // the same position for one) would otherwise produce a zero-width
      // range, which VS Code will not draw a squiggle under.
      const lineLength = document.lineAt(startLine).text.length;
      start = new vscode.Position(startLine, Math.min(start.character, lineLength));
      end = new vscode.Position(startLine, Math.min(start.character + entry.tagName.length + 1, lineLength));
    }
    const d = new vscode.Diagnostic(
      new vscode.Range(start, end),
      vscode.l10n.t('Unknown element <{0}>: not a standard DITA element and has no @class specialization DITA Viewer recognizes. It will render, but its own tag is dropped and only its content shows.', entry.tagName),
      vscode.DiagnosticSeverity.Warning,
    );
    d.source = 'dita';
    d.code = 'unknown-element';
    return d;
  });
}

// ── Tag auto-closing (mirrors VS Code's built-in HTML behaviour) ──

function registerAutoCloseTag(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || editor.document !== e.document) return;
      if (!vscode.languages.match(DITA_SELECTOR, e.document)) return;
      if (e.contentChanges.length !== 1) return;
      const change = e.contentChanges[0];
      if (change.text !== '>' && change.text !== '/') return;

      const text = e.document.getText();
      const offset = e.document.offsetAt(change.range.start) + change.text.length;

      if (change.text === '>') {
        // "<note>" just completed → insert "</note>" and keep the cursor inside
        const tag = getAutoCloseTag(text, offset);
        if (!tag || text.startsWith(`</${tag}>`, offset)) return;
        editor.insertSnippet(new vscode.SnippetString(`$0</${tag}>`), e.document.positionAt(offset));
      } else {
        // "</" just typed → complete the innermost unclosed tag
        const tag = getCloseTagCompletion(text, offset);
        if (!tag || text.startsWith(`${tag}>`, offset)) return;
        editor.insertSnippet(new vscode.SnippetString(`${tag}>`), e.document.positionAt(offset));
      }
    }),
  );
}

// ── Registration ──

export function registerLanguageFeatures(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider(DITA_SELECTOR, new DitaDefinitionProvider()),
    vscode.languages.registerReferenceProvider(DITA_SELECTOR, new DitaReferenceProvider()),
    vscode.languages.registerCompletionItemProvider(
      DITA_SELECTOR,
      new DitaCompletionProvider(),
      '<',
      '"',
      ' ',
      '#',
    ),
    vscode.languages.registerDocumentSymbolProvider(DITA_SELECTOR, new DitaDocumentSymbolProvider()),
  );

  registerAutoCloseTag(context);

  const collection = vscode.languages.createDiagnosticCollection('dita');
  context.subscriptions.push(collection);

  const timers = new Map<string, NodeJS.Timeout>();
  const scheduleValidation = (document: vscode.TextDocument) => {
    if (!isLintTarget(document)) return;
    const key = document.uri.toString();
    const existing = timers.get(key);
    if (existing) clearTimeout(existing);
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        validateDocument(document, collection);
      }, DEBOUNCE_MS),
    );
  };

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((d) => validateDocument(d, collection)),
    vscode.workspace.onDidSaveTextDocument((d) => validateDocument(d, collection)),
    vscode.workspace.onDidChangeTextDocument((e) => scheduleValidation(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => {
      const key = d.uri.toString();
      const timer = timers.get(key);
      if (timer) {
        clearTimeout(timer);
        timers.delete(key);
      }
      collection.delete(d.uri);
    }),
    // "Key not defined" depends on the key space, which the context map
    // decides: re-check everything open when it changes.
    onKeyContextChanged(() => {
      for (const doc of vscode.workspace.textDocuments) scheduleValidation(doc);
    }),
    { dispose: () => timers.forEach((t) => clearTimeout(t)) },
  );

  // Validate whatever is already open at activation time
  for (const doc of vscode.workspace.textDocuments) {
    validateDocument(doc, collection);
  }
}
