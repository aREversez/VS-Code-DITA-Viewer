// The text a <term> or <abbreviated-form> takes from a glossary entry, when its key names one and defines
// no text of its own (a bare <glossref>).

import { DitaNode } from '../parser/domTypes';

export type GlossaryElement = 'term' | 'abbreviated-form';

/** Resolves a keyref inside the entry's text; `seen` holds the entries already being read on this path. */
export type GlossaryKeyrefText = (
  node: DitaNode,
  keyref: string,
  seen: ReadonlySet<string>,
) => string | undefined;

// Not part of what a term says.
const SILENT_BASE_TYPES = new Set(['topic/indexterm', 'topic/draft-comment', 'topic/required-cleanup']);

const hasClass = (node: DitaNode, name: string): boolean =>
  ` ${node.attributes?.class ?? ''} `.includes(` ${name} `);

/** By element, not base type: glossterm, glossAcronym and other titles share one. `@class` covers specializations. */
const isElement = (node: DitaNode, name: string): boolean =>
  node.tagName === name || hasClass(node, `glossentry/${name}`);

const isGlossgroup = (node: DitaNode): boolean =>
  node.baseType === 'topic/glossgroup' || node.tagName === 'glossgroup' || hasClass(node, 'glossgroup/glossgroup');

const isTopic = (node: DitaNode): boolean =>
  node.baseType === 'topic/topic' || isGlossgroup(node) || isElement(node, 'glossentry');

function find(node: DitaNode, match: (n: DitaNode) => boolean): DitaNode | undefined {
  if (match(node)) return node;
  for (const child of node.children || []) {
    const found = find(child, match);
    if (found) return found;
  }
  return undefined;
}

/**
 * The element that stands where `node` is written, after its conref or conkeyref. `parent` is the element
 * it was reached from, which says which file a relative reference is read in.
 */
export type GlossaryReuse = (node: DitaNode, parent: DitaNode | undefined) => DitaNode;

/** Text a node contributes: reused content filled in, key values substituted for empty keyref elements. */
function textOf(
  written: DitaNode,
  parent: DitaNode | undefined,
  reuse: GlossaryReuse,
  resolveKeyref: GlossaryKeyrefText,
  seen: ReadonlySet<string>,
  followed: ReadonlySet<DitaNode> = new Set(),
): string {
  if (written.type === 'text') return written.text || '';
  if (written.type === 'comment' || SILENT_BASE_TYPES.has(written.baseType ?? '')) return '';
  let node = reuse(written, parent);
  // The target may itself carry a reference (a conref chain): follow it too, each hop read from the
  // file it is written in. A target already being read, on this branch or in the chain, stops it.
  const hops = new Set<DitaNode>();
  while (
    node !== written &&
    (node.attributes?.conref || node.attributes?.conkeyref) &&
    !followed.has(node) &&
    !hops.has(node)
  ) {
    hops.add(node);
    const hop = reuse(node, node);
    if (hop === node) break;
    node = hop;
  }
  // Content that reuses an element it is inside adds nothing the second time.
  if (followed.has(node)) return '';
  const next = node === written ? followed : new Set([...followed, node]);
  const own = (node.children || []).map((c) => textOf(c, node, reuse, resolveKeyref, seen, next)).join('');
  const keyref = node.attributes?.keyref;
  if (!own.trim() && keyref) {
    const resolved = resolveKeyref(node, keyref, seen);
    if (resolved) return resolved;
  }
  return own;
}

/**
 * Reads the entry a key points at: `topicId` when the key's href names one, else the file's first topic.
 * A glossgroup names no entry on its own, so its first glossary entry is read. A `<term>` takes the
 * glossterm. An `<abbreviated-form>` takes the glossAcronym and falls back to the glossterm: DITA 1.3 asks
 * for the surface form in "introductory" places and leaves it to the processor to say which those are, and
 * one topic read on its own cannot know what the reader has already seen.
 */
export function glossaryText(
  root: DitaNode,
  topicId: string | undefined,
  elementName: GlossaryElement,
  reuse: GlossaryReuse,
  resolveKeyref: GlossaryKeyrefText,
  seen: ReadonlySet<string> = new Set(),
): string | undefined {
  let topic = find(root, (n) => (topicId ? n.attributes?.id === topicId : isTopic(n)));
  if (topic && !isElement(topic, 'glossentry')) {
    topic = isGlossgroup(topic) ? find(topic, (n) => isElement(n, 'glossentry')) : undefined;
  }
  if (!topic || !isElement(topic, 'glossentry')) return undefined;
  const names = elementName === 'term' ? ['glossterm'] : ['glossAcronym', 'glossterm'];
  for (const name of names) {
    const element = find(topic, (n) => isElement(n, name));
    const text = element && textOf(element, undefined, reuse, resolveKeyref, seen).replace(/\s+/g, ' ').trim();
    if (text) return text;
  }
  return undefined;
}
