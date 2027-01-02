// The content of a topic with its references filled in, as a tree rather than as HTML, for a host that reads
// the text: a terminology check, a translation corpus, a search index.
//
// The references are resolved by the functions the renderer uses (renderContext.ts, renderer.ts), so this tree
// and the preview cannot disagree about what a topic says. The difference is what is kept: every node names the
// file and the range it is written in, where the preview gives reused content the referencing element's range.

import { dirname, resolve } from './runtime/path';
import { buildRenderContext, PlacedNode } from './editor/renderContext';
import { filterTree } from './editor/refResolvers';
import type { DitavalFilter } from './analysis/ditaval';
import {
  mergeRangeHead,
  RenderContext,
  resolveConrefForNode,
  resolveKeyrefForNode,
  resolveRangeForNode,
} from './render/renderer';
import { parseDita, preprocessEntities } from './parser/ditaParser';
import { DitaNode, SourceRange } from './parser/domTypes';
import type { Location } from './analysis/mapCrawlTypes';

/**
 * Input of `resolveTopicXml`: the topic's text and absolute path, and optionally the key map and the key scope
 * it is read in.
 */
export interface ResolveTopicInput {
  xml: string;
  /** Absolute path of the topic. Relative references are read from its folder. */
  docFile: string;
  /**
   * Key values and targets, from `buildKeyMapFromMap` or `buildKeyMapForDocument`. Pass the returned Map
   * itself, not a copy. Without it no key resolves.
   */
  keyMap?: Map<string, string>;
  /** As in `renderTopicXml`: the key scope chains the topic is read in. */
  keyScope?: string[][];
}

/** A node of the resolved tree: a `DitaNode` that also says where it is written. */
export interface ResolvedNode extends DitaNode {
  /** Absolute path of the file `sourceRange` belongs to. */
  file: string;
  /**
   * Set on content that a conref, conkeyref or conrefend range brought in: the range, in the topic that was
   * resolved, of the element that brought it. A host that reports each text once, where it is written, skips
   * these nodes. The element that carries a conref does not have it, although its content does.
   */
  reusedAt?: SourceRange;
  /** Set on a text node whose text a key supplied: the key's name. */
  fromKey?: string;
  /**
   * As the renderer's keyref resolution left them: a href a key supplied is relative to the resolved
   * topic's folder (the value the preview hands to the host), while a href written in the node's file
   * is relative to that file. `file` names where the node is written, not the base of these paths.
   */
  attributes?: Record<string, string>;
  children: ResolvedNode[];
}

/** A reference that filled in nothing: where it is written (`line` counts from 1) and why. */
export interface UnresolvedRef extends Location {
  kind: 'conref' | 'conkeyref' | 'keyref';
  /** The attribute value as written. */
  value: string;
  /**
   * `cycle`: the reference leads back to itself, or through more than ten hops. `noText`: the key is
   * defined but gives an empty element no text -- and, for an image, no resource either. An image, an
   * `<xref>` or a `<link>` with an `@href` of its own is not listed for either: the `@href` stands in.
   */
  reason: 'notFound' | 'cycle' | 'undefinedKey' | 'noText';
}

/** Result of `resolveTopicXml`. `root` is absent only when `error` is set. */
export interface ResolvedTopic {
  root?: ResolvedNode;
  unresolved: UnresolvedRef[];
  /** Every file that was looked for, the topic first, including ones that do not exist. */
  files: string[];
  error?: string;
}

// An empty link takes its text from its target when rendered, so no key text is not a gap there.
const LINK_BASETYPES = new Set(['topic/xref', 'topic/link']);

const hasContent = (node: DitaNode): boolean =>
  (node.children || []).some((c) => c.type === 'element' || (c.text || '').trim() !== '');

/**
 * Parses one topic and fills in its conref, conkeyref, conrefend and keyref references. Each node of the
 * returned tree names the file and range it is written in, and what could not be filled in is listed. Generated
 * text (note labels, the title an empty link takes from its target) is not added.
 */
export function resolveTopicXml(input: ResolveTopicInput): ResolvedTopic {
  return resolveTopicPart(input);
}

/**
 * `resolveTopicXml` under a DITAVAL, for one element of the topic: `select` names it in the parsed, filtered
 * tree (the whole topic by default). References are filled in as they are for the whole topic. `root` is
 * absent without an `error` when the filter leaves the topic out or `select` finds nothing.
 */
export function resolveTopicPart(
  input: ResolveTopicInput,
  filter?: DitavalFilter,
  select: (root: DitaNode) => DitaNode | undefined = (root) => root,
): ResolvedTopic {
  const docFile = resolve(input.docFile);
  const docDir = dirname(docFile);
  let root: DitaNode;
  try {
    root = parseDita(preprocessEntities(input.xml)).root;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { unresolved: [], files: [docFile], error: `Error parsing topic: ${message}` };
  }

  const kept = filterTree(root, filter);
  if (!kept) return { unresolved: [], files: [docFile] };

  const { ctx, touchedFiles } = buildRenderContext({
    docDir,
    docFile,
    ownRoot: root,
    titleMap: new Map(),
    keyMap: input.keyMap ?? new Map(),
    keyScope: input.keyScope,
    asWebviewUri: () => '',
    headingLevel: 1,
    keepSourceRanges: true,
    // For conrefSource: the file a target is in.
    markConrefs: true,
    filter,
  });
  const unresolved: UnresolvedRef[] = [];

  const fileOf = (node: DitaNode): string => (node as PlacedNode).origin?.file ?? docFile;

  function report(node: DitaNode, kind: UnresolvedRef['kind'], value: string, reason: UnresolvedRef['reason']): void {
    unresolved.push({ file: fileOf(node), line: node.sourceRange.startLine + 1, kind, value, reason });
  }

  function output(node: DitaNode, children: ResolvedNode[], fromKey?: string): ResolvedNode {
    const { reusedAt, attributes, ...rest } = node as PlacedNode;
    delete rest.origin;
    const out: ResolvedNode = { ...rest, file: fileOf(node), children };
    if (attributes) out.attributes = { ...attributes };
    if (reusedAt) out.reusedAt = reusedAt;
    if (fromKey !== undefined) out.fromKey = fromKey;
    return out;
  }

  /** The element with its keyref filled in, then its children. `chain` holds the references already followed. */
  function finish(node: DitaNode, chain: ReadonlySet<string>, path: readonly DitaNode[]): ResolvedNode {
    const keyref = node.attributes?.keyref;
    let effective = node;
    let fromKey: string | undefined;
    if (keyref) {
      const needsText = node.baseType !== 'topic/image' && !hasContent(node);
      // A key that fills in nothing leaves the element as written; with an @href of its own that still
      // renders (the picture, the link and its target's title), so there is nothing missing to list.
      const keepsOwnHref = !!node.attributes?.href && (node.baseType === 'topic/image' || LINK_BASETYPES.has(node.baseType ?? ''));
      if (node.baseType === 'topic/image') {
        // An image takes its src from the key's resource and its alt from the key's text: a key that is
        // not defined fills in neither on an empty image, and one defined without a resource or text
        // fills in neither either. An element with its own alt wins, as everywhere else.
        // (resolveKeyrefForNode keeps the keyref attribute quietly.)
        if (!hasContent(node) && !keepsOwnHref) {
          if (ctx.resolveKey!(keyref) === undefined) {
            report(node, 'keyref', keyref, 'undefinedKey');
          } else if (ctx.resolveKeyHref?.(keyref) === undefined && ctx.resolveKeyText?.(keyref) === undefined) {
            report(node, 'keyref', keyref, 'noText');
          }
        }
        effective = resolveKeyrefForNode(node, ctx);
      } else if (!needsText) {
        effective = resolveKeyrefForNode(node, ctx);
      } else if (ctx.resolveKey!(keyref) === undefined) {
        if (!keepsOwnHref) report(node, 'keyref', keyref, 'undefinedKey');
      } else if (
        ctx.resolveKeyText &&
        ctx.resolveKeyText(keyref) === undefined &&
        ctx.resolveGlossaryText?.(node) === undefined
      ) {
        // The renderer shows the key's name here; that is not something the author wrote.
        if (!LINK_BASETYPES.has(node.baseType ?? '')) report(node, 'keyref', keyref, 'noText');
      } else {
        effective = resolveKeyrefForNode(node, ctx);
        if (effective.children !== node.children) fromKey = keyref.split('/')[0];
      }
    }
    const children = (effective.children || []).flatMap((child) =>
      fromKey !== undefined
        ? [output({ ...child, origin: (node as PlacedNode).origin, reusedAt: (node as PlacedNode).reusedAt } as PlacedNode, [], fromKey)]
        : walk(child, chain, path),
    );
    // resolveKeyrefForNode sheds a placed node's origin when the key supplies the href (the path is
    // not written on the node): the tree keeps provenance by reading it off the element the
    // resolution started from.
    return output(
      { ...effective, origin: (effective as PlacedNode).origin ?? (node as PlacedNode).origin } as PlacedNode,
      children,
    );
  }

  /** A later hop of a chain that filled in nothing, listed at the element that carries it. */
  function reportStopped(stopped: { at: DitaNode; reason: 'cycle' | 'notFound' } | undefined): void {
    if (!stopped) return;
    const { at, reason } = stopped;
    const kind = at.attributes!.conkeyref ? 'conkeyref' : 'conref';
    unresolved.push({ file: ctx.conrefSource!(at)!, line: at.sourceRange.startLine + 1, kind, value: at.attributes![kind], reason });
  }

  /** The nodes that stand where `node` is written: one, or the run a conrefend range brings in. */
  function walk(node: DitaNode, chain: ReadonlySet<string>, path: readonly DitaNode[] = []): ResolvedNode[] {
    if (node.type !== 'element') return [output(node, [])];
    const context: RenderContext = { ...ctx, conrefChain: chain, rangePath: path };
    const { conref, conkeyref } = node.attributes ?? {};
    const conrefKey = conref ? context.chainKey!(conref, node) : undefined;

    const run = resolveRangeForNode(node, context);
    if (run) {
      const inner = new Set([...chain, run.chainKey]);
      return run.range.flatMap((member, i) => {
        const within = [...path, member];
        if (i > 0) return walk(context.adopt!(member, member, node), inner, within);
        const head = mergeRangeHead(node, member, { ...context, rangePath: within });
        reportStopped(head.stopped);
        return [finish(head.node, inner, within)];
      });
    }

    const resolved = resolveConrefForNode(node, context);
    reportStopped(resolved.stopped);
    if (resolved.chainKey === undefined) {
      if (conkeyref) report(node, 'conkeyref', conkeyref, chain.has(conkeyref) ? 'cycle' : 'notFound');
      else if (conref) report(node, 'conref', conref, chain.has(conrefKey!) ? 'cycle' : 'notFound');
    }
    return [finish(resolved.node, resolved.chainKey === undefined ? chain : new Set([...chain, resolved.chainKey]), path)];
  }

  // A conref on the root element itself is not a range, so there is exactly one node.
  const selected = select(root);
  if (!selected) return { unresolved, files: [docFile] };
  const [out] = walk(selected, new Set());
  return { root: out, unresolved, files: [...new Set([docFile, ...touchedFiles()])] };
}
