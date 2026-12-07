// Which map "Locate in Map" opens (scripts/locate-in-map-plan.md 4.1), decided
// without any vscode types so every priority is unit-tested directly.

import type { PathKey, RootMap } from './mapMembershipIndex';

export interface MapSelectionInput {
  /** Root maps that show the topic. */
  roots: readonly RootMap[];
  /** The workspace's key context map, if one is set. */
  contextMap?: string;
  /** The map last used for this topic. */
  remembered?: string;
  /** Whether a map shows the topic, itself or through submaps. */
  contains(mapPath: string): boolean;
  /** Whether `outer` is `inner` or pulls it in through submaps. */
  encloses(outer: string, inner: string): boolean;
  key: PathKey;
}

export type MapSelection =
  /** No map shows the topic. */
  | { kind: 'none' }
  /** Chosen without asking; `others` counts the other root maps the reader could have meant. */
  | { kind: 'selected'; map: string; reason: 'context' | 'remembered' | 'only'; others: number }
  /** Several candidates and nothing to prefer one by. */
  | { kind: 'ask' };

/**
 * The first that applies: the key context map, the map last used for this
 * topic (both only while they still show it), the only candidate; otherwise
 * the reader is asked. The context map and the remembered map may be submaps:
 * they are opened as they are, not traced further up.
 */
export function selectMap(input: MapSelectionInput): MapSelection {
  const { roots, contextMap, remembered, contains, encloses, key } = input;
  if (roots.length === 0) return { kind: 'none' };
  const selected = (map: string, reason: 'context' | 'remembered' | 'only'): MapSelection => ({
    kind: 'selected',
    map,
    reason,
    // A root that pulls the chosen submap in is the same publication, not another one.
    others: roots.filter((r) => key(r.root) !== key(map) && !encloses(r.root, map)).length,
  });
  if (contextMap !== undefined && contains(contextMap)) return selected(contextMap, 'context');
  if (remembered !== undefined && contains(remembered)) return selected(remembered, 'remembered');
  if (roots.length === 1) return selected(roots[0].root, 'only');
  return { kind: 'ask' };
}
