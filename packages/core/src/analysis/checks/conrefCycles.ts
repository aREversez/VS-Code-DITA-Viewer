// Content reference loops: a reference that leads back to itself leaves its content out, and the crawl reports
// nothing for it. Each root map is one publication: only the files it reaches are resolved, with its own key map,
// through the resolver the host supplies. References inside content the run's DITAVAL excludes are left out.
//
// This module is pure of the runtime: file text, key-map building and topic resolution are the host's callbacks,
// so the same rule runs in the extension, in the CLI and in a portable host.

import type { AnalysisHost } from '../host';
import type { CrawlResult } from '../mapCrawlTypes';
import type { DitavalFilter } from '../ditaval';
import type { Issue } from './checkTypes';
import type { ResolveTopicInput, ResolvedTopic } from '../../resolveTopic';
import type { DitaNode } from '../../parser/domTypes';
import { comparablePath } from '../pathKey';
import { formatMessage, msg } from '../mapCheckMessages';
import { parseDita, preprocessEntities } from '../../parser/ditaParser';
import { getKeyDefs } from '../../editor/keySpace';
import { decodeHrefPart } from '../../editor/refResolvers';

const LOCAL_ABSOLUTE = /^([a-zA-Z]:[\\/]|\\\\|\/)/;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * What the loop check needs from its host: the active DITAVAL filter, a key map for one root map, and a topic
 * resolver. All three stay host-neutral; core's own `buildKeyMapFromMap` and `resolveTopicXml` fit them.
 */
export interface ConrefCycleServices {
  /** The DITAVAL filter the crawl applied; excluded references and map branches are left out. */
  filter?: DitavalFilter;
  /** Key map of one root map (its submaps included), under `filter`. */
  buildKeyMap(mapPath: string, filter?: DitavalFilter): Map<string, string> | Promise<Map<string, string>>;
  /** Resolves one topic's content references with the publication's key map. */
  resolveTopic(input: ResolveTopicInput): ResolvedTopic;
}

/** A root map index -> the normalized files its references reach, itself included. */
function reachability(crawl: CrawlResult, norm: (p: string) => string): Array<Set<string>> {
  const edges = new Map<string, Set<string>>();
  for (const ref of crawl.refs) {
    if (ref.target === undefined || ref.remote) continue;
    const from = norm(ref.file);
    let set = edges.get(from);
    if (set === undefined) edges.set(from, (set = new Set()));
    set.add(norm(ref.target));
  }
  return crawl.rootMaps.map((root) => {
    const seen = new Set<string>();
    const stack = [norm(root)];
    while (stack.length > 0) {
      const at = stack.pop() as string;
      if (seen.has(at)) continue;
      seen.add(at);
      for (const next of edges.get(at) ?? []) if (!seen.has(next)) stack.push(next);
    }
    return seen;
  });
}

/**
 * The files that take part in a cycle of content references: a `@conref`, `@conrefend` or resolved `@conkeyref`
 * edge to another file, or to the same one. Every loop of content references needs one of these files, so the rest
 * are left to the checks that report a missing or wrong target. The `@conkeyref` targets come from one
 * publication's key map; `reachable` is the files that publication reaches, and undefined when the run has no root
 * map to tell publications apart.
 */
function filesOnConrefCycles(
  crawl: CrawlResult,
  norm: (p: string) => string,
  keyTargets: ReadonlyMap<string, readonly string[]>,
  reachable: ReadonlySet<string> | undefined,
): Map<string, string> {
  const edges = new Map<string, Set<string>>();
  const pathOf = new Map<string, string>();
  const addEdge = (from: string, to: string): void => {
    let set = edges.get(from);
    if (set === undefined) edges.set(from, (set = new Set()));
    set.add(to);
  };
  for (const shape of crawl.conrefShapes) {
    const from = norm(shape.file);
    pathOf.set(from, shape.file);
    const targets: string[] = [];
    if (shape.conref !== undefined) {
      if (shape.targetFile !== undefined) targets.push(shape.targetFile);
      if (shape.conrefend !== undefined && shape.endTargetFile !== undefined) targets.push(shape.endTargetFile);
    }
    if (shape.conkeyref !== undefined) targets.push(...(keyTargets.get(`${from}\u0000${shape.line}`) ?? []));
    for (const target of targets) {
      const to = norm(target);
      pathOf.set(to, target);
      addEdge(from, to);
    }
  }

  // Strongly connected components, so that only files on a cycle are resolved.
  const nodes = new Set<string>();
  for (const [from, tos] of edges) {
    nodes.add(from);
    for (const to of tos) nodes.add(to);
  }
  if (reachable !== undefined) {
    const kept = new Set<string>();
    const stack = [...reachable];
    while (stack.length > 0) {
      const at = stack.pop() as string;
      if (kept.has(at)) continue;
      kept.add(at);
      for (const next of edges.get(at) ?? []) if (!kept.has(next)) stack.push(next);
    }
    for (const node of [...nodes]) {
      if (kept.has(node)) continue;
      nodes.delete(node);
      edges.delete(node);
    }
  }
  const reverse = new Map<string, Set<string>>();
  for (const [from, tos] of edges) {
    for (const to of tos) {
      let set = reverse.get(to);
      if (set === undefined) reverse.set(to, (set = new Set()));
      set.add(from);
    }
  }
  const order: string[] = [];
  const seen = new Set<string>();
  for (const start of nodes) {
    if (seen.has(start)) continue;
    seen.add(start);
    const stack: Array<{ node: string; next: Iterator<string> }> = [
      { node: start, next: (edges.get(start) ?? new Set<string>()).values() },
    ];
    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const step = top.next.next();
      if (step.done) {
        order.push(top.node);
        stack.pop();
        continue;
      }
      if (!seen.has(step.value)) {
        seen.add(step.value);
        stack.push({ node: step.value, next: (edges.get(step.value) ?? new Set<string>()).values() });
      }
    }
  }
  const component = new Map<string, number>();
  const sizes: number[] = [];
  for (let i = order.length - 1; i >= 0; i--) {
    const start = order[i];
    if (component.has(start)) continue;
    const id = sizes.length;
    let count = 0;
    const stack = [start];
    component.set(start, id);
    while (stack.length > 0) {
      const node = stack.pop() as string;
      count++;
      for (const prev of reverse.get(node) ?? []) {
        if (!component.has(prev)) {
          component.set(prev, id);
          stack.push(prev);
        }
      }
    }
    sizes.push(count);
  }
  const onCycle = new Map<string, string>();
  for (const node of nodes) {
    const id = component.get(node);
    const selfLoop = edges.get(node)?.has(node) === true;
    if (selfLoop || (id !== undefined && sizes[id] > 1)) {
      const path = pathOf.get(node);
      if (path !== undefined) onCycle.set(node, path);
    }
  }
  return onCycle;
}

/** The `conref`/`conkeyref` values written only inside elements the DITAVAL excludes, as dita-text leaves them out. */
function excludedConrefs(text: string, filter: DitavalFilter): Set<string> {
  const excluded = new Set<string>();
  const kept = new Set<string>();
  try {
    const doc = parseDita(preprocessEntities(text));
    if (doc?.root === undefined) return excluded;
    const walk = (node: DitaNode, inExcluded: boolean): void => {
      const attrs = node.attributes;
      const out = inExcluded || (attrs !== undefined && filter.excludes(attrs));
      const line = node.sourceRange.startLine + 1;
      for (const kind of ['conref', 'conkeyref'] as const) {
        const value = attrs?.[kind];
        if (value !== undefined) (out ? excluded : kept).add(JSON.stringify([line, kind, value]));
      }
      for (const child of node.children ?? []) walk(child, out);
    };
    walk(doc.root, false);
  } catch {
    return excluded; // a file that does not parse is validation's finding, not this one
  }
  for (const key of kept) excluded.delete(key);
  return excluded;
}

/**
 * The `@conkeyref` edges one publication's key map gives: `${norm(file)}\u0000${line}` -> target files. The crawl
 * resolves keys over all its root maps together (first definition wins), so a file published by two maps with
 * different definitions of a key would otherwise carry the other publication's target into the cycle graph.
 */
function conkeyrefTargetsOf(
  crawl: CrawlResult,
  keyMap: Map<string, string>,
  norm: (p: string) => string,
  resolvePath: (from: string, to: string) => string,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const defs = getKeyDefs(keyMap);
  if (defs === undefined) return out;
  for (const use of crawl.keyUses) {
    if (use.attribute !== 'conkeyref' || use.keySyntax) continue;
    const def = defs.get(use.key);
    if (def?.href === undefined) continue;
    const pathPart = def.href.split('#')[0];
    if (pathPart === '' || URL_SCHEME.test(def.href) || LOCAL_ABSOLUTE.test(pathPart)) continue;
    const decoded = decodeHrefPart(pathPart);
    if (!decoded) continue;
    const key = `${norm(use.file)}\u0000${use.line}`;
    const list = out.get(key);
    const target = resolvePath(def.baseDir, decoded);
    if (list) list.push(target);
    else out.set(key, [target]);
  }
  return out;
}

/**
 * Every target any key definition the crawl read gives a `@conkeyref`: a superset of what one publication's key
 * map resolves, assembled without parsing maps again. A cycle missing from this graph cannot exist in any
 * publication, so the per-publication key maps need not be built for a project with no loops.
 */
function candidateConkeyrefTargets(crawl: CrawlResult, norm: (p: string) => string): Map<string, string[]> {
  const targetsByKey = new Map<string, Set<string>>();
  for (const def of crawl.keyDefs) {
    if (def.target === undefined) continue;
    for (const name of [def.key, ...def.qualified]) {
      let set = targetsByKey.get(name);
      if (set === undefined) targetsByKey.set(name, (set = new Set()));
      set.add(def.target);
    }
  }
  const out = new Map<string, string[]>();
  for (const use of crawl.keyUses) {
    if (use.attribute !== 'conkeyref' || use.keySyntax) continue;
    const targets = targetsByKey.get(use.key);
    if (targets === undefined) continue;
    out.set(`${norm(use.file)}\u0000${use.line}`, [...targets]);
  }
  return out;
}

/**
 * Content reference loops: a reference that leads back to itself leaves its content out, and the crawl reports
 * nothing for it. Each root map is one publication: only the files it reaches are resolved, with its own key map,
 * through the host's resolver. A topic two publications share is resolved with each publication's keys, so a key
 * defined to different targets in another publication neither hides nor invents a loop. References inside content
 * the run's DITAVAL excludes are left out.
 */
export async function conrefCycleIssues(
  crawl: CrawlResult,
  host: AnalysisHost,
  services: ConrefCycleServices,
): Promise<Issue[]> {
  const norm = (p: string): string => comparablePath(p, host.path.caseSensitive);
  if (filesOnConrefCycles(crawl, norm, candidateConkeyrefTargets(crawl, norm), undefined).size === 0) return [];

  const filter = services.filter;
  const reached = reachability(crawl, norm);
  const publications: Array<{ map: string; keyMap: Map<string, string>; reachable: ReadonlySet<string> | undefined }> =
    crawl.rootMaps.map((map, root) => ({ map, keyMap: new Map(), reachable: reached[root] }));
  for (const publication of publications) {
    try {
      publication.keyMap = await services.buildKeyMap(publication.map, filter);
    } catch {
      // A root map whose keys cannot be read is reported by the crawl; an empty key map still finds direct loops.
      publication.keyMap = new Map();
    }
  }
  if (publications.length === 0) publications.push({ map: '', keyMap: new Map(), reachable: undefined });

  const texts = new Map<string, string | undefined>();
  const readXml = async (path: string): Promise<string | undefined> => {
    const key = norm(path);
    if (texts.has(key)) return texts.get(key);
    let text: string | undefined;
    try {
      text = await host.readFile(path);
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    } catch {
      text = undefined; // an unreadable file is reported by the crawl
    }
    texts.set(key, text);
    return text;
  };
  const hiddenOf = new Map<string, Set<string>>();
  const hiddenIn = async (path: string): Promise<Set<string> | undefined> => {
    if (filter === undefined) return undefined;
    const key = norm(path);
    let set = hiddenOf.get(key);
    if (set === undefined) {
      const text = await readXml(path);
      set = text === undefined ? new Set() : excludedConrefs(text, filter);
      hiddenOf.set(key, set);
    }
    return set;
  };

  const out: Issue[] = [];
  const seen = new Set<string>();
  const report = async (file: string, keyMap: Map<string, string>): Promise<void> => {
    const xml = await readXml(file);
    if (xml === undefined) return;
    const resolved = services.resolveTopic({ xml, docFile: file, keyMap });
    if (resolved.root === undefined) return;
    for (const ref of resolved.unresolved) {
      if (ref.reason !== 'cycle') continue;
      const hidden = await hiddenIn(ref.file);
      if (hidden?.has(JSON.stringify([ref.line, ref.kind, ref.value]))) continue;
      const id = JSON.stringify([norm(ref.file), ref.line, ref.kind, ref.value]);
      if (seen.has(id)) continue;
      seen.add(id);
      const m = msg('ref.conrefCycle', ref.value);
      out.push({
        category: 'conref-cycle',
        severity: 'error',
        file: ref.file,
        line: ref.line,
        msg: m,
        message: formatMessage(m),
      });
    }
  };

  for (const publication of publications) {
    if (crawl.cancelled) break;
    const keyTargets = conkeyrefTargetsOf(crawl, publication.keyMap, norm, (from, to) => host.path.resolve(from, to));
    const files = filesOnConrefCycles(crawl, norm, keyTargets, publication.reachable);
    for (const file of files.values()) {
      if (crawl.cancelled) break;
      await report(file, publication.keyMap);
    }
  }
  return out;
}
