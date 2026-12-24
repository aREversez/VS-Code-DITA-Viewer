// The names of a key scope, for the two walks that read scopes: the completeness crawl
// (analysis/mapCrawl.ts) and the key space behind the preview (editor/keySpace.ts).
//
// DITA 1.3, "Key scopes": @keyscope may be written on a reference to a map and on the root element
// of the referenced map. Both name the same scope; the submap's names do not add a level.

/**
 * The attribute expandDitamapRefs leaves on a map reference, holding the @keyscope of the referenced
 * map's root element. It is kept apart from the element's own @keyscope because that one also scopes
 * the keys the referencing element itself defines, and the submap's names scope only what is below.
 */
export const SUBMAP_KEYSCOPE_ATTR = 'data-dvr-submap-keyscope';

/** The scope names in the given attribute values, in the order written, without repeats across values. */
export function scopeNames(own: string | undefined, fromSubmapRoot?: string): string[] {
  const split = (value: string | undefined): string[] => (value ?? '').split(/\s+/).filter(Boolean);
  const names = split(own);
  for (const name of split(fromSubmapRoot)) if (!names.includes(name)) names.push(name);
  return names;
}

/** The scope chains one level below `outer` under each of `names`; `outer` itself when there are none. */
export function nestScopes(outer: string[][], names: string[]): string[][] {
  return names.length ? outer.flatMap((chain) => names.map((name) => chain.concat(name))) : outer;
}
