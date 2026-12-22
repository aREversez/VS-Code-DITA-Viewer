// Host-neutral key map lookup, for one document or from one root map.
//
// The VS Code host builds this in editor/keyMap.ts, which also talks to the
// workspace (context map picker, caches, warnings) and so imports `vscode`.
// This is the part a host without those features needs: find the ditamaps
// near the document and resolve their key definitions, the same way the VS
// Code preview does when no context map is set.

import { dirname, resolve } from './runtime/path';
import { collectDitamapFilesUpward } from './editor/topicRender';
import { KeySpace, buildKeySpace } from './editor/keySpace';
import { readSourceText } from './editor/sourceText';
import type { FileReader } from './editor/refResolvers';
import { assertReadAllowed } from './pathContainment';
import type { DitavalFilter } from './analysis/ditaval';
import type { WarningSink } from './warnings';

/**
 * Options of `buildKeyMapForDocument` and `buildKeySpaceForDocument`: where the search for maps stops, whether
 * only the nearest level counts, the DITAVAL filter to apply, and callbacks for errors and warnings.
 * `buildKeyMapFromMap` takes `filter` alone.
 */
export interface KeyMapOptions {
  /**
   * Highest directory the search for ditamaps may climb to (inclusive), e.g.
   * an Obsidian vault root. Required so a host never walks above its own
   * workspace.
   */
  root: string;
  /**
   * true (default): use the maps of the nearest directory level that has any,
   * scanning that level's whole subtree. false: collect the maps of every
   * ancestor level, as the VS Code preview does. The nearest-only default
   * keeps a large vault from being scanned end to end for each topic.
   */
  nearestOnly?: boolean;
  /**
   * What a DITAVAL excludes defines no key: an excluded element of a map is passed over with everything below it,
   * an excluded map reference with the keys of its map, so the next definition of a name counts. Make one with
   * `parseDitavalFilter`. Without it every definition counts.
   */
  filter?: DitavalFilter;
  onError?: (mapPath: string, error: unknown) => void;
  /** Told about a directory the search could not read; without it the search skips it silently. */
  onWarning?: WarningSink;
}

/** Reads the maps the host chose, or found by its own search, as they are; a submap they name only inside the read roots. */
function mapReader(chosen: readonly string[]): FileReader {
  const own = new Set(chosen.map((path) => resolve(path)));
  return (path, encoding) => {
    if (!own.has(resolve(path))) assertReadAllowed(path);
    return readSourceText(path, encoding);
  };
}

/**
 * The whole key space for one document: the key values, each key's resource
 * target, and the map files they were read from. Diagnostics want the values
 * and the files (to watch); render paths and completion want the values map.
 */
export function buildKeySpaceForDocument(docFile: string, options: KeyMapOptions): KeySpace {
  const maps = collectDitamapFilesUpward(dirname(docFile), options.root, options.nearestOnly ?? true, options.onWarning);
  return buildKeySpace(undefined, maps, mapReader(maps), options.onError, options.filter);
}

/**
 * Key name to value for one document: reads the ditamaps found above it (up to `options.root`) and returns the
 * `keys` of `buildKeySpaceForDocument`.
 */
export function buildKeyMapForDocument(docFile: string, options: KeyMapOptions): Map<string, string> {
  return buildKeySpaceForDocument(docFile, options).keys;
}

/**
 * Key name to value as one root map defines them, its submaps included: for a host that knows which map a topic
 * is read in. No folder is searched and no other map is consulted. Throws when the root map cannot be read or
 * parsed; a submap that cannot, or that is outside the folders of `setReadRoots`, is skipped and its keys are
 * absent. `mapPath` is absolute, and the host's to check: `setReadRoots` does not limit that one read. For a build
 * that applies a DITAVAL, pass `options.filter`. Pass the returned Map itself to a renderer, not a copy.
 */
export function buildKeyMapFromMap(mapPath: string, options: Pick<KeyMapOptions, 'filter'> = {}): Map<string, string> {
  const fail = (_map: string, error: unknown): never => {
    throw error;
  };
  return buildKeySpace(undefined, [mapPath], mapReader([mapPath]), fail, options.filter).keys;
}
