// Pure path helpers behind two context-menu features:
//   - "Find Maps Referencing This File" (findDitaReferences.ts) -- does any
//     href, anywhere in the workspace's maps, resolve to this file?
//   - "Find Unreferenced Resources" (ditaMapTreeProvider.ts) -- which .dita
//     files under the current map's folder does *no* href in this map
//     resolve to?
//
// Both boil down to the same two steps -- turn an href into an absolute
// path, then compare absolute paths across a filesystem that may or may not
// be case-sensitive -- so that logic lives here once, independent of
// vscode, and is unit-tested directly rather than through the commands.

import type { PathOps } from '../platform';
import { decodeHrefPart } from '../editor/refResolvers';
import { comparablePath } from './pathKey';

/**
 * The absolute on-disk path an href resolves to, or undefined when the href
 * is empty, an absolute URL (`https://…`, `mailto:…`), or otherwise not a
 * local file reference. Doesn't check the file actually exists on disk --
 * callers that need that (the tree's click-to-open) do it themselves, since
 * "find unreferenced resources" in particular wants to compare against
 * hrefs that may point at a file that was since deleted, not silently drop
 * them.
 */
export function resolveLocalHrefPath(
  pathOps: PathOps,
  mapDir: string,
  href: string | undefined,
): string | undefined {
  if (!href) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return undefined; // absolute URL / mailto: / etc.
  const filePart = decodeHrefPart(href.split('#')[0]);
  if (!filePart) return undefined; // a bare "#fragment" href, e.g. an internal cross-reference
  return pathOps.resolve(mapDir, filePart);
}

/** Whether a map entry's href resolves to the given absolute target path. */
export function hrefMatchesTarget(
  pathOps: PathOps,
  mapDir: string,
  href: string | undefined,
  targetAbsPath: string,
): boolean {
  const abs = resolveLocalHrefPath(pathOps, mapDir, href);
  if (!abs) return false;
  return comparablePath(abs, pathOps.caseSensitive) === comparablePath(targetAbsPath, pathOps.caseSensitive);
}

/**
 * candidateAbsPaths that don't normalize-equal any of referencedAbsPaths --
 * the files a map's own href set never mentions. Order of candidateAbsPaths
 * is preserved; callers sort for display themselves (see
 * findUnreferencedResources in ditaMapTreeProvider.ts).
 */
export function computeUnreferencedFiles(
  candidateAbsPaths: string[],
  referencedAbsPaths: Iterable<string>,
  caseSensitive: boolean,
): string[] {
  const referenced = new Set<string>();
  for (const p of referencedAbsPaths) referenced.add(comparablePath(p, caseSensitive));
  return candidateAbsPaths.filter((p) => !referenced.has(comparablePath(p, caseSensitive)));
}
