// The reference graph: a derived view over a CrawlResult (DESIGN.md 4.4, step 7).
// It walks nothing and reads nothing. Every edge is a reference the crawl already
// recorded: a `Reference` (href, keyref-resolved href, conref) or the file behind a
// `@conkeyref`. Edges are listed in crawl order, so the same crawl gives the same graph.

import { comparablePath } from './pathKey';
import type { CrawlResult, KeyDef, RefKind } from './mapCrawlTypes';

/** How the reference was written: an href, a keyref that resolved to an href, a conref, or a conkeyref. */
export type GraphVia = 'href' | 'keyref' | 'conref' | 'conkeyref';

/**
 * One reference in a `ReferenceGraph`: the file and line that hold it, the file it points at when local, its
 * kind and whether it is remote.
 */
export interface GraphEdge {
  /** Absolute path of the file that holds the reference. */
  from: string;
  /** 1-based line of the referencing element. */
  line: number;
  /** Absolute target path (fragment stripped). Undefined for a URL and for a same-file `#id`. */
  to?: string;
  /** The value as written (for a keyref: the key definition's href). */
  href: string;
  kind: RefKind;
  via: GraphVia;
  /** External or peer scope, or an absolute URL. */
  remote: boolean;
}

/**
 * One file of a `ReferenceGraph`: its path, whether it is a map, a topic or another file, and whether it is a
 * root map.
 */
export interface GraphFile {
  /** Absolute path as the crawl or a reference spelled it. */
  path: string;
  /** `map` and `topic` are files the crawl opened as such; everything else a reference points at is `other`. */
  kind: 'map' | 'topic' | 'other';
  /** One of the maps the crawl started from. */
  root: boolean;
}

/**
 * Which file references which: every file the crawl opened and every local file a reference points at, and the
 * edges between them.
 */
export interface ReferenceGraph {
  /** Every file the crawl opened and every local file an edge points at, by comparable path. */
  readonly files: ReadonlyMap<string, GraphFile>;
  readonly edges: readonly GraphEdge[];
  readonly keys: readonly KeyDef[];
  /** The edges that point at `file`, in crawl order. */
  referencedBy(file: string): readonly GraphEdge[];
  /** `roots` and every file reachable from them along edges, each path once. */
  reachableFrom(roots: readonly string[]): ReadonlySet<string>;
}

/**
 * `caseSensitive` is the host's `path.caseSensitive`: the crawl keeps no path flavour of its
 * own, and "is this the same file" is the question a graph exists to answer.
 */
export function buildReferenceGraph(crawl: CrawlResult, caseSensitive: boolean): ReferenceGraph {
  const key = (p: string): string => comparablePath(p, caseSensitive);
  const edges: GraphEdge[] = [];
  for (const r of crawl.refs) {
    edges.push({
      from: r.file,
      line: r.line,
      to: r.target,
      href: r.href,
      kind: r.kind,
      via: r.viaKeyref ? 'keyref' : r.kind === 'conref' ? 'conref' : 'href',
      remote: r.remote,
    });
  }
  // A conkeyref is not a Reference (it replaces content instead of linking), but the file
  // behind its key is one the element depends on.
  for (const c of crawl.conkeyrefTargets) {
    edges.push({ from: c.file, line: c.line, to: c.target, href: c.href, kind: 'conref', via: 'conkeyref', remote: false });
  }

  const files = new Map<string, GraphFile>();
  const roots = new Set(crawl.rootMaps.map(key));
  const note = (p: string, kind: GraphFile['kind']): void => {
    const k = key(p);
    const have = files.get(k);
    if (!have) files.set(k, { path: p, kind, root: roots.has(k) });
    else if (have.kind === 'other' && kind !== 'other') have.kind = kind;
  };
  for (const p of crawl.rootMaps) note(p, 'map');
  for (const p of crawl.maps) note(p, 'map');
  for (const p of crawl.topics) note(p, 'topic');
  for (const e of edges) {
    note(e.from, 'other');
    if (e.to) note(e.to, 'other');
  }

  const incoming = new Map<string, GraphEdge[]>();
  const outgoing = new Map<string, GraphEdge[]>();
  for (const e of edges) {
    const out = outgoing.get(key(e.from));
    if (out) out.push(e);
    else outgoing.set(key(e.from), [e]);
    if (!e.to) continue;
    const inn = incoming.get(key(e.to));
    if (inn) inn.push(e);
    else incoming.set(key(e.to), [e]);
  }

  return {
    files,
    edges,
    keys: crawl.keyDefs,
    referencedBy: (file) => incoming.get(key(file)) ?? [],
    reachableFrom(starts) {
      const seen = new Map<string, string>();
      const queue: string[] = [];
      for (const s of starts) {
        if (!seen.has(key(s))) {
          seen.set(key(s), s);
          queue.push(s);
        }
      }
      for (let i = 0; i < queue.length; i++) {
        for (const e of outgoing.get(key(queue[i])) ?? []) {
          if (!e.to || seen.has(key(e.to))) continue;
          seen.set(key(e.to), e.to);
          queue.push(e.to);
        }
      }
      return new Set(seen.values());
    },
  };
}
