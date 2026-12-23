// ── key definitions of one ditamap (vscode-free, unit-testable) ──
//
// Split out of keyMap.ts, which imports vscode and so cannot be loaded by
// the mocha suite. buildKeyMap (keyMap.ts) and any other consumer of "the
// keys a map defines" go through collectMapKeys so there is one rule for
// what a keydef contributes.

import { dirname, isCaseSensitive, resolve } from '../runtime/path';
import { DitaNode } from '../parser/domTypes';
import { parseDitamap, preprocessEntities } from '../parser/ditaParser';
import { isDitamapRef } from '../render/mapTypeMap';
import { decodeHrefPart, expandDitamapRefs, FileReader, SUBMAP_META_ATTR } from './refResolvers';
import { sourceStamp } from './sourceText';
import { nestScopes, scopeNames, SUBMAP_KEYSCOPE_ATTR } from '../keyScopeNames';
import type { DitavalFilter } from '../analysis/ditaval';

function extractTextFromNode(node: DitaNode): string {
  if (node.type === 'text') return node.text || '';
  return (node.children || []).map(extractTextFromNode).join('');
}

function getNodeValue(node: DitaNode, childBaseTypes: string[], filter?: DitavalFilter): string | undefined {
  const kept = (c: DitaNode) => !filter?.excludes(c.attributes ?? {});
  for (const bt of childBaseTypes) {
    const child = (node.children || []).find(
      (c) => c.type === 'element' && c.baseType === bt && kept(c),
    );
    if (child) {
      const text = extractTextFromNode(child).trim();
      if (text) return text;
    }
    // DITA wraps <keyword> inside <keywords>; also search inside known wrappers
    const wrapper = (node.children || []).find(
      (c) => c.type === 'element' && (c.baseType === 'map/keywords') && kept(c),
    );
    if (wrapper) {
      const inner = (wrapper.children || []).find(
        (c) => c.type === 'element' && c.baseType === bt && kept(c),
      );
      if (inner) {
        const text = extractTextFromNode(inner).trim();
        if (text) return text;
      }
    }
  }
  return undefined;
}

function getKeyValueFromRef(node: DitaNode, filter?: DitavalFilter): string | undefined {
  // Priority: keyword > linktext > navtitle > shortdesc > indexterm
  const topicmeta = (node.children || []).find(
    (c) => c.type === 'element' && c.baseType === 'map/topicmeta' && !c.attributes?.[SUBMAP_META_ATTR] && !filter?.excludes(c.attributes ?? {}),
  );
  if (!topicmeta) return undefined; // No topicmeta, no value
  return getNodeValue(topicmeta, [
    'map/keyword',
    'map/linktext',
    'map/navtitle',
    'map/shortdesc',
  ], filter);
}

/** The individual key names in a `keys` attribute (whitespace-separated). */
export function splitKeyNames(keys: string): string[] {
  return keys.split(/\s+/).filter(Boolean);
}

/** All names a key defined under the given scope chain answers to: bare plus each qualified form. */
export function qualifiedNames(name: string, scopeChain: string[]): string[] {
  const out = [name];
  for (let i = 0; i < scopeChain.length; i++) {
    out.push(scopeChain.slice(i).join('.') + '.' + name);
  }
  return out;
}

/** Like qualifiedNames, for a definition that lives in several scope chains at once. */
export function qualifiedNamesMulti(name: string, scopeChains: string[][]): string[] {
  const out = new Set<string>([name]);
  for (const chain of scopeChains) for (const q of qualifiedNames(name, chain)) out.add(q);
  return [...out];
}

/** The key of one (scope, name) entry in a scope index; `scopeId` is the chain joined with "/" ("" is the root). */
export function scopeKeyIndexKey(scopeId: string, name: string): string {
  return `${scopeId}\u0000${name}`;
}

/**
 * Resolves a key written at a place that sits in the given scope chains, against an
 * index of `scopeKeyIndexKey(scope, name)` entries: its own scope first, then each
 * enclosing one, the nearest definition winning (DITA's scope precedence). A name with
 * scope qualifiers (`a.k`, or `x.a.k` for nested scopes) is looked up below the scope
 * the search starts from, so a key defined inside a scope is bare only within it and
 * reachable from outside only by its qualified name. A place in several chains (a
 * `keyscope` listing several names) resolves in the first chain that finds the key.
 *
 * The one rule behind both the completeness checks and the preview, so the two cannot
 * disagree about which definition a reference reaches.
 */
export function resolveKeyInScope<T>(key: string, chains: string[][], index: ReadonlyMap<string, T>): T | undefined {
  const parts = key.split('.');
  for (const chain of chains) {
    for (let depth = chain.length; depth >= 0; depth--) {
      const prefix = chain.slice(0, depth);
      for (let j = 0; j < parts.length; j++) {
        const scope = prefix.concat(parts.slice(0, j)).join('/');
        const def = index.get(scopeKeyIndexKey(scope, parts.slice(j).join('.')));
        if (def !== undefined) return def;
      }
    }
  }
  return undefined;
}

/**
 * A key's resource target, captured alongside its text value so conkeyref can
 * resolve `keyname/elementid` to a file. `href` is relative to `baseDir` (the
 * directory of the map that first defined the key, after referenced-submap
 * hrefs are rebased by expandDitamapRefs). A key that defines a text value but
 * no resource is still recorded, with `href` undefined -- conkeyref against
 * such a key falls back to `conref`, distinct from a key that is not defined at
 * all. First definition wins, mirroring the value map's precedence.
 */
export interface KeyHrefDef {
  href?: string;
  baseDir: string;
  /**
   * The key's own text (keyword, linktext, navtitle or shortdesc, in that order), or undefined
   * when the definition has none. The flat name map answers a text-less key with the key's name
   * so a `<ph keyref>` shows something; this is what tells that fallback from real text.
   */
  text?: string;
}

/**
 * The keys of a key space by scope, kept beside the flat name map (which answers to
 * bare and qualified names alike and cannot tell scopes apart). Built by the same walk
 * as the flat map, so the two never disagree about what is defined, only about where a
 * lookup may find it.
 */
export interface KeyScopeIndex {
  /** `scopeKeyIndexKey(scope, name)` -> the key's text value. First definition wins. */
  values: Map<string, string>;
  /** `scopeKeyIndexKey(scope, name)` -> the key's resource target, from the same definition as the value. */
  defs: Map<string, KeyHrefDef>;
  /**
   * A topic's absolute path (see getTopicScopeChains) -> the scope chains each topicref that
   * publishes it sits in, one entry per publishing scope, in document order, no repeats.
   * A topic nothing publishes has no entry.
   */
  topicScopes: Map<string, string[][][]>;
}

/** An empty key scope index: no values, no definitions and no topic scopes. */
export function createKeyScopeIndex(): KeyScopeIndex {
  return { values: new Map(), defs: new Map(), topicScopes: new Map() };
}

function topicScopeKey(absPath: string): string {
  const p = resolve(absPath);
  return isCaseSensitive() ? p : p.toLowerCase();
}

/** The scope chains of the topicrefs that publish `absPath`, or undefined when no topicref does. */
export function getTopicScopeChains(scopes: KeyScopeIndex, absPath: string): string[][][] | undefined {
  return scopes.topicScopes.get(topicScopeKey(absPath));
}

function noteTopicScope(scopes: KeyScopeIndex, absPath: string, chains: string[][]): void {
  const k = topicScopeKey(absPath);
  const known = scopes.topicScopes.get(k);
  const sig = JSON.stringify(chains);
  if (!known) scopes.topicScopes.set(k, [chains]);
  else if (!known.some((c) => JSON.stringify(c) === sig)) known.push(chains);
}

/**
 * The scope chains a topic is read in when nothing says where it sits: the first
 * topicref in the map that publishes it, or the root scope when none does (a topic
 * no map publishes belongs to no keyscope).
 */
export function defaultTopicScopeChains(scopes: KeyScopeIndex, absPath: string): string[][] {
  return getTopicScopeChains(scopes, absPath)?.[0] ?? [[]];
}

/** What a definition lookup needs; a Map satisfies it, and so does a scope-bound view of one. */
export interface KeyDefLookup {
  get(name: string): KeyHrefDef | undefined;
}

/** A topicref href that names a file of this project: no scheme, not marked external. */
function localTopicPath(href: string | undefined, scope: string | undefined): string | undefined {
  if (!href || scope === 'external' || /^[a-z][a-z0-9+.-]*:/i.test(href)) return undefined;
  const path = href.split('#')[0];
  return path || undefined;
}

/**
 * Parses one ditamap, expands the ditamaps it references, and adds every
 * key it defines to `into` (first definition wins, in document order).
 * When `hrefs` is supplied, each newly defined key also records its resource
 * target there (same first-definition-wins gate as the value), keyed by the
 * individual name. When `scopes` is supplied, every definition is also recorded
 * under the scope it sits in, and every topic a topicref publishes under the scope
 * of that topicref (same first-definition-wins gate). When `filter` is supplied,
 * an element it excludes is passed over with everything below it, as `crawlMaps`
 * does: it defines no key and publishes no topic. Throws if the map itself
 * cannot be read or parsed; the caller decides whether that is fatal.
 */
export function collectMapKeys(
  mapPath: string,
  into: Map<string, string>,
  read: FileReader,
  hrefs?: Map<string, KeyHrefDef>,
  scopes?: KeyScopeIndex,
  filter?: DitavalFilter,
): void {
  const content = read(mapPath, 'utf-8');
  const doc = parseDitamap(preprocessEntities(content));
  const mapRoot = doc.root;
  const mapDir = dirname(mapPath);
  // Expand referenced ditamaps so keydefs from included maps are visible
  expandDitamapRefs(mapRoot, mapDir, read);
  // scopeChains: the keyscope names enclosing `node`, outermost first; several
  // chains when a keyscope lists several names. A key answers to its bare name
  // and to every qualified form (`a.k`, `x.a.k`), so a keyref written either
  // way finds it. The bare name is still defined unscoped -- the lookup does
  // not know where the referencing element sits, so it cannot tell which
  // scope's `k` is meant; the qualified names are what tell scopes apart.
  function walk(node: DitaNode, scopeChains: string[][]) {
    if (node.type !== 'element') return;
    // An excluded map reference takes the keys of its map with it: they were spliced in below it.
    if (filter?.excludes(node.attributes ?? {})) return;
    const baseType = node.baseType;
    const keyscope = node.attributes?.keyscope;
    const chains = nestScopes(scopeChains, scopeNames(keyscope));
    // What sits below a map reference also answers to the names on the referenced map's root.
    const below = nestScopes(scopeChains, scopeNames(keyscope, node.attributes?.[SUBMAP_KEYSCOPE_ATTR]));
    // Any element, as the completeness crawl does: <mapref>, <topichead>, <topicgroup> and the bookmap
    // lists may define keys too, and each has a base type of its own.
    if (node.attributes?.keys) {
      const value = getKeyValueFromRef(node, filter);
      // keys is a space-separated list: one keydef defines every name in it
      // with the same resource. First definition of each name wins (DITA
      // precedence; nearest map scanned first).
      for (const keyName of splitKeyNames(node.attributes.keys)) {
        for (const name of qualifiedNamesMulti(keyName, chains)) {
          if (!into.has(name)) {
            into.set(name, value || keyName);
            hrefs?.set(name, { href: node.attributes?.href, baseDir: mapDir, text: value });
          }
        }
        if (scopes) {
          // The same definition, filed by scope: a lookup that knows where it is
          // asking from finds the nearest one instead of the first in the file.
          for (const chain of chains) {
            const at = scopeKeyIndexKey(chain.join('/'), keyName);
            if (!scopes.values.has(at)) {
              scopes.values.set(at, value || keyName);
              scopes.defs.set(at, { href: node.attributes?.href, baseDir: mapDir, text: value });
            }
          }
        }
      }
    }
    // A topicref publishes its topic in the scopes it sits in. A keydef does not (it
    // is resource-only), and a submap reference was expanded into its children above.
    if (scopes && baseType === 'map/topicref' && !isDitamapRef(node)) {
      const path = localTopicPath(node.attributes?.href, node.attributes?.scope);
      if (path) noteTopicScope(scopes, resolve(mapDir, decodeHrefPart(path)), chains);
    }
    for (const child of node.children || []) walk(child, below);
  }
  for (const child of mapRoot.children || []) walk(child, [[]]);
}

// ── key space: context map vs. ancestor scan ──

/** Whether a key context map is in use: `'none'` (none set), `'active'` (its keys alone are used) or `'missing'` (one is set but its file is gone, so the ancestor maps were used). */
export type KeyContextStatus = 'none' | 'active' | 'missing';

/** The key space of a document: key values, each key's resource target and the map files they were read from. */
export interface KeySpace {
  keys: Map<string, string>;
  /** Each key's resource target (href + defining map dir), for conkeyref. */
  defs: Map<string, KeyHrefDef>;
  /** The same definitions filed by key scope, and the scopes that publish each topic. */
  scopes: KeyScopeIndex;
  /** Every file the key values were derived from (for cache stamping). */
  files: string[];
  /** 'none': no context set. 'active': keys come from the context map alone.
   *  'missing': a context is set but its file no longer exists, so the
   *  ancestor scan was used instead. */
  status: KeyContextStatus;
}

/** A context counts only while its file (or an unsaved copy of it) exists. */
export function isKeyContextAvailable(contextMap: string | undefined): contextMap is string {
  return contextMap !== undefined && sourceStamp(contextMap) !== '?';
}

/**
 * The ditamaps the key definitions come from: the context map alone when one
 * is set and available, otherwise the ancestor maps. The single answer to
 * "where do keys come from" -- the key map behind previews and diagnostics
 * (buildKeySpace) and go-to-definition on a keyref must both ask this, or a
 * preview can show one brand's value while F12 jumps to another's.
 * `ancestorMaps` is a function so the directory walk is skipped when the
 * context answers.
 */
export function keySourceMaps(contextMap: string | undefined, ancestorMaps: () => string[]): string[] {
  return isKeyContextAvailable(contextMap) ? [contextMap] : ancestorMaps();
}

/**
 * The key space every keyref in the workspace resolves against.
 *
 * With a context map (Oxygen's DITA Maps Manager "context"), the keys are
 * those of that one map, expanded through its map references, and nothing
 * else: the ancestor maps are NOT consulted, so choosing one brand's keydef
 * map cannot pick up another brand's definition of the same key. Without a
 * context it is the ancestor scan buildKeyMap always did.
 *
 * A context whose file no longer exists falls back to the ancestor scan and
 * says so ('missing') -- the caller decides how to tell the user. A context
 * that exists but cannot be parsed is reported through onError and yields an
 * empty key space rather than quietly resolving against other maps.
 *
 * `filter` is a DITAVAL filter: what it excludes defines no key.
 */
export function buildKeySpace(
  contextMap: string | undefined,
  ancestorMaps: string[],
  read: FileReader,
  onError: (mapPath: string, error: unknown) => void = () => undefined,
  filter?: DitavalFilter,
): KeySpace {
  const files: string[] = [];
  const recordingRead: FileReader = (path, encoding) => {
    files.push(path);
    return read(path, encoding);
  };

  const sources = keySourceMaps(contextMap, () => ancestorMaps);
  let status: KeyContextStatus = 'none';
  if (contextMap !== undefined) {
    // Listed even when missing, so the file reappearing changes the stamp.
    files.push(contextMap);
    status = isKeyContextAvailable(contextMap) ? 'active' : 'missing';
  }

  const keys = new Map<string, string>();
  const defs = new Map<string, KeyHrefDef>();
  const scopes = createKeyScopeIndex();
  for (const mf of sources) {
    try {
      collectMapKeys(mf, keys, recordingRead, defs, scopes, filter);
    } catch (e) {
      onError(mf, e);
    }
  }
  // Pair the href definitions with the values map they were built from, so a
  // consumer handed only the values map (the render paths thread `keyMap`
  // everywhere but not `defs`) can still find the conkeyref targets for that
  // exact instance. Registered here rather than in keyMap.ts so every producer
  // of a KeySpace -- including the direct buildKeySpace callers the conkeyref
  // tests drive -- gets it, and so renderContext.ts can read it without
  // importing the vscode-dependent keyMap.ts.
  registerKeyDefs(keys, defs);
  registerKeyScopes(keys, scopes);
  return { keys, defs, scopes, files: [...new Set(files)], status };
}

// ── values map -> href defs, by instance identity ──
//
// The keys a map defines (values) and their resource targets (defs) are always
// produced together by one buildKeySpace call, and buildKeyMap hands back the
// SAME values-map instance for as long as its cache entry is valid -- the exact
// identity property renderTopicCached already leans on for cache keying. So a
// WeakMap from the values map to its defs travels with it: any render path that
// has the keyMap has its conkeyref defs, with no new field to thread through the
// many interfaces keyMap already passes through (and no path able to forget to).
const defsByKeyMap = new WeakMap<Map<string, string>, ReadonlyMap<string, KeyHrefDef>>();

export function registerKeyDefs(keys: Map<string, string>, defs: ReadonlyMap<string, KeyHrefDef>): void {
  defsByKeyMap.set(keys, defs);
}

/** The href defs paired with a given values map, or undefined if it was not
 *  produced by buildKeySpace (e.g. a hand-built map in a test). */
export function getKeyDefs(keys: Map<string, string>): ReadonlyMap<string, KeyHrefDef> | undefined {
  return defsByKeyMap.get(keys);
}

// The scope index travels with the values map the same way, for the same reason: the
// render paths hand around `keyMap` and nothing else.
const scopesByKeyMap = new WeakMap<Map<string, string>, KeyScopeIndex>();

export function registerKeyScopes(keys: Map<string, string>, scopes: KeyScopeIndex): void {
  scopesByKeyMap.set(keys, scopes);
}

/** The scope index paired with a given values map, or undefined if it was not
 *  produced by buildKeySpace (e.g. a hand-built map in a test). */
export function getKeyScopes(keys: Map<string, string>): KeyScopeIndex | undefined {
  return scopesByKeyMap.get(keys);
}
