// Which ditamaps reference which files: the lookup behind "Find Maps
// Referencing This File" and "Locate in Map" (scripts/locate-in-map-plan.md 4.2
// and 4.3). Each map is read and parsed once, kept, and dropped again when
// something it was built from changes.
//
// Free of `vscode`: listing the workspace's maps, resolving keys and hearing
// about file events are the host's job (mapMembershipHost.ts), so the rules
// are unit-tested directly. Everything read out of a map comes from core's map
// and reference functions -- this module keeps their answers, it does not read
// XML itself.

import { parseDitamap, preprocessEntities, getMapTitleText, decodeHrefPart } from '@dita-viewer/core';
import {
  collectDitamapRefs,
  collectMapEntries,
  comparablePath,
  dependsOn,
  readSourceText,
  resolveLocalHrefPath,
  trackSourceReads,
} from '@dita-viewer/core/internal';
import type { RoleLabelFormatter } from '@dita-viewer/core';
import { basename, dirname, resolve } from 'path';
import { hostPath } from '../hostPath';

/** One reference a map makes, with its target already resolved. */
export interface MapReference {
  /** comparablePath of the target file. */
  targetKey: string;
  /** What the map calls the referenced item. */
  entryTitle: string;
  /** A reference that pulls in another map (mapref and its equivalents). */
  submap: boolean;
  /** False for a resource-only reference: the map uses the file but never shows it as a page. */
  navigable: boolean;
}

export interface IndexedMap {
  path: string;
  title: string;
  refs: MapReference[];
}

export interface MapReadContext {
  /** The key space of the map at this path, for titles and keyref-driven names. */
  resolveKeyFor(mapPath: string): (key: string) => string | undefined;
  roleFormat?: RoleLabelFormatter;
}

export interface DirectReference {
  mapPath: string;
  mapTitle: string;
  entryTitle: string;
}

export interface RootMap {
  /** A map nothing else references (or, in a cycle with no such map, a referencing map). */
  root: string;
  /** The directly referencing maps this root reaches the file through. */
  via: string[];
}

/** Comparable identity of a file path on a machine with the given case rule. */
export type PathKey = (path: string) => string;

/**
 * The root maps above `directMaps`: followed up the "who references this map"
 * relation until nothing does. Cycles end the walk. A direct map from which no
 * root can be reached (it only sits in a cycle) stands for itself.
 */
export function traceRootMaps(
  directMaps: readonly string[],
  parentsOf: (mapPath: string) => readonly string[],
  key: PathKey,
): RootMap[] {
  const roots = new Map<string, RootMap>();
  for (const direct of directMaps) {
    const found: string[] = [];
    for (const map of ancestorsOrSelf([direct], parentsOf, key).values()) {
      if (parentsOf(map).every((p) => key(p) === key(map))) found.push(map);
    }
    if (found.length === 0) found.push(direct);
    for (const root of found) {
      let entry = roots.get(key(root));
      if (!entry) roots.set(key(root), (entry = { root, via: [] }));
      if (!entry.via.some((v) => key(v) === key(direct))) entry.via.push(direct);
    }
  }
  return [...roots.values()];
}

/** `maps` and every map that references one of them, directly or through further maps; keyed by `key`. */
export function ancestorsOrSelf(
  maps: readonly string[],
  parentsOf: (mapPath: string) => readonly string[],
  key: PathKey,
): Map<string, string> {
  const seen = new Map<string, string>();
  const queue = [...maps];
  while (queue.length > 0) {
    const map = queue.shift()!;
    if (seen.has(key(map))) continue;
    seen.set(key(map), map);
    queue.push(...parentsOf(map));
  }
  return seen;
}

interface Entry {
  /** undefined: the map could not be read or parsed. Kept so it is not retried until something changes. */
  map: IndexedMap | undefined;
  path: string;
  /** Every source file read to build this entry (the map and its key maps). */
  sources: ReadonlySet<string>;
}

export class MapMembershipIndex {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly context: MapReadContext,
    private readonly pathOps: typeof hostPath = hostPath,
  ) {}

  readonly key: PathKey = (p) => comparablePath(resolve(p), this.pathOps.caseSensitive);

  /**
   * The maps at `mapPaths`, in that order, reading only those not held
   * already. A held map that is no longer listed is forgotten. A map that
   * cannot be read or parsed is left out.
   */
  load(mapPaths: readonly string[]): IndexedMap[] {
    const wanted = new Set(mapPaths.map(this.key));
    for (const key of [...this.entries.keys()]) {
      if (!wanted.has(key)) this.entries.delete(key);
    }
    const out: IndexedMap[] = [];
    for (const path of mapPaths) {
      const key = this.key(path);
      let entry = this.entries.get(key);
      if (!entry) this.entries.set(key, (entry = this.read(path)));
      if (entry.map) out.push(entry.map);
    }
    return out;
  }

  /** A file was edited, on disk or in an unsaved editor: drop what was built from it. */
  changed(path: string): void {
    for (const [key, entry] of this.entries) {
      if (key === this.key(path) || dependsOn(entry.sources, path)) this.entries.delete(key);
    }
  }

  /**
   * A file appeared. Besides what was waiting for it (a reference that could
   * not be read before), a new ditamap supplies keys to the maps in and below
   * its folder, none of which can have read it yet.
   */
  created(path: string): void {
    this.changed(path);
    if (!/\.ditamap$/i.test(path)) return;
    this.dropUnder(dirname(resolve(path)));
  }

  /** A file or folder is gone: forget it, what lay under it, and what was built from it. */
  deleted(path: string): void {
    this.changed(path);
    this.dropUnder(resolve(path));
  }

  /** Drop everything, e.g. when the key context map changes what every key means. */
  clear(): void {
    this.entries.clear();
  }

  /** Forget one map, so the next load reads it again (for maps no watcher covers). */
  forget(path: string): void {
    this.entries.delete(this.key(path));
  }

  /**
   * Drops every held map built from a source the predicate says no watcher can
   * hear about, so the next load reads it again: such a map has no staleness
   * signal at all, and would answer from a silently outdated parse. The host
   * calls this with its watcher's extension rule before every load -- the same
   * treatment its workspace-external key context map gets.
   */
  forgetUnwatched(isWatched: (sourcePath: string) => boolean): void {
    for (const entry of this.entries.values()) {
      let unwatched = false;
      for (const source of entry.sources) {
        if (!isWatched(source)) {
          unwatched = true;
          break;
        }
      }
      if (unwatched) this.entries.delete(this.key(entry.path));
    }
  }

  private dropUnder(folder: string): void {
    const prefix = `${this.key(folder)}/`; // comparable paths use forward slashes everywhere
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.entries.delete(key);
    }
  }

  private read(path: string): Entry {
    const { result, files } = trackSourceReads(() => {
      try {
        return this.parse(path);
      } catch {
        return undefined; // Unreadable or unparsable: not a candidate, and not worth failing the lookup over
      }
    });
    return { map: result, path, sources: files };
  }

  private parse(path: string): IndexedMap {
    const root = parseDitamap(preprocessEntities(readSourceText(path))).root;
    const mapDir = dirname(path);
    const resolveKey = this.context.resolveKeyFor(path);
    const refs: MapReference[] = [];
    const add = (href: string | undefined, entryTitle: string, submap: boolean, navigable: boolean): void => {
      const target = resolveLocalHrefPath(this.pathOps, mapDir, href);
      if (target) refs.push({ targetKey: this.key(target), entryTitle, submap, navigable });
    };
    for (const entry of collectMapEntries(root, resolveKey, this.context.roleFormat)) {
      add(entry.href, entry.displayName, false, !entry.resourceOnly);
    }
    // A submap reference never reaches collectMapEntries' result: it treats a
    // ditamap ref as a transparent wrapper, on the assumption expandDitamapRefs
    // already spliced its children in -- which this index deliberately skips,
    // so that a submap shows as referenced by its parent rather than the
    // parent taking over the submap's contents.
    for (const ref of collectDitamapRefs(root)) {
      const href = ref.attributes?.href;
      if (!href) continue;
      const role = ref.attributes?.['processing-role'];
      // A keydef is resource-only unless it says otherwise (DITA's default).
      const navigable = role === 'normal' || (role !== 'resource-only' && ref.baseType !== 'map/keydef');
      add(href, ref.attributes?.navtitle || basename(decodeHrefPart(href.split('#')[0])), true, navigable);
    }
    return { path, title: getMapTitleText(root, resolveKey) || basename(path), refs };
  }
}

/** Every reference to `targetPath` in these maps, resource-only ones included. */
export function directReferences(maps: readonly IndexedMap[], targetPath: string, key: PathKey): DirectReference[] {
  const target = key(targetPath);
  return maps.flatMap((map) =>
    map.refs
      .filter((r) => r.targetKey === target)
      .map((r) => ({ mapPath: map.path, mapTitle: map.title, entryTitle: r.entryTitle })),
  );
}

export interface TopicMembership {
  /** Root maps that show the topic as a page, directly or through submaps. */
  roots: RootMap[];
  /** Whether the map at this path shows the topic as a page, itself or through submaps. */
  contains(mapPath: string): boolean;
  /** Whether `outer` is `inner` or pulls it in through submaps. */
  encloses(outer: string, inner: string): boolean;
  /** Whether any map references the topic at all, resource-only included. */
  referenced: boolean;
}

/** Where a topic sits among these maps, counting only references that make it a page. */
export function topicMembership(maps: readonly IndexedMap[], topicPath: string, key: PathKey): TopicMembership {
  const target = key(topicPath);
  const parents = new Map<string, string[]>();
  const direct: string[] = [];
  let referenced = false;
  for (const map of maps) {
    for (const ref of map.refs) {
      if (ref.targetKey === target) referenced = true;
      if (ref.submap && ref.navigable) {
        const list = parents.get(ref.targetKey);
        if (list) list.push(map.path);
        else parents.set(ref.targetKey, [map.path]);
      }
    }
    if (map.refs.some((r) => r.targetKey === target && r.navigable && !r.submap)) direct.push(map.path);
  }
  const parentsOf = (mapPath: string): readonly string[] => parents.get(key(mapPath)) ?? [];
  const containing = ancestorsOrSelf(direct, parentsOf, key);
  return {
    roots: traceRootMaps(direct, parentsOf, key),
    contains: (mapPath) => containing.has(key(mapPath)),
    encloses: (outer, inner) => ancestorsOrSelf([inner], parentsOf, key).has(key(outer)),
    referenced,
  };
}
