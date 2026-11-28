// The folder picker behind "Find Unreferenced Resources": which kinds of file to offer,
// which folders to pre-check, per-folder counts. It plans a UI choice on this machine's
// paths, so it stays with the command; the search itself (filters, listing, the crawl
// comparison) is core's findUnreferencedResources.

import { dirname, join, relative, resolve } from 'path';
import type { CrawlResult } from '@dita-viewer/core';

// ── Choosing where to look ──────────────────────────────────────────────

/** Kinds of file a map plausibly references; anything else (scripts, styles, notes) is usually noise. */
export const RESOURCE_EXTENSIONS: ReadonlySet<string> = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'tif', 'tiff', 'ico', 'emf', 'wmf',
  'pdf', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'dita', 'ditamap',
]);

/** Lower-case extension without the dot; '' when there is none. */
export function extensionOf(file: string): string {
  const name = file.replace(/\\/g, '/').split('/').pop() ?? '';
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

export function summarizeExtensions(files: string[]): Array<{ ext: string; count: number }> {
  const counts = new Map<string, number>();
  for (const f of files) counts.set(extensionOf(f), (counts.get(extensionOf(f)) ?? 0) + 1);
  return [...counts]
    .map(([ext, count]) => ({ ext, count }))
    .sort((a, b) => b.count - a.count || a.ext.localeCompare(b.ext));
}

export interface RememberedExtensions {
  checked: string[];
  unchecked: string[];
}

/** Extensions to pre-check: what the user chose before, else resource-like types. */
export function defaultCheckedExtensions(exts: string[], remembered?: RememberedExtensions): Set<string> {
  const out = new Set<string>();
  for (const e of exts) {
    if (remembered?.checked.includes(e)) out.add(e);
    else if (remembered?.unchecked.includes(e)) continue;
    else if (RESOURCE_EXTENSIONS.has(e)) out.add(e);
  }
  return out;
}

/** Remembers a choice, keeping what was remembered about extensions not shown this time. */
export function rememberExtensions(
  previous: RememberedExtensions | undefined,
  shown: string[],
  checked: string[],
): RememberedExtensions {
  const chosen = new Set(checked);
  const keep = (list: string[] | undefined) => (list ?? []).filter((e) => !shown.includes(e));
  return {
    checked: [...keep(previous?.checked), ...shown.filter((e) => chosen.has(e))],
    unchecked: [...keep(previous?.unchecked), ...shown.filter((e) => !chosen.has(e))],
  };
}

/** Folders that hold the local non-DITA files (images, media, PDFs) the maps and topics reference. */
export function referencedResourceFolders(crawl: CrawlResult): string[] {
  const dirs = new Set<string>();
  for (const r of crawl.refs) {
    if (r.target && !r.remote && !r.dita && r.kind !== 'conref') dirs.add(dirname(r.target));
  }
  for (const k of crawl.keyDefs) if (k.target && !/\.(dita|ditamap|xml)$/i.test(k.target)) dirs.add(dirname(k.target));
  return [...dirs].sort();
}

const within = (dir: string, file: string): boolean => {
  const rel = relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !rel.includes(':');
};

/** Unique folders with any folder nested in another dropped. */
export function mergeRoots(dirs: string[]): string[] {
  const unique = [...new Set(dirs.map((d) => resolve(d)))].sort((a, b) => a.length - b.length);
  const out: string[] = [];
  for (const d of unique) if (!out.some((o) => o === d || within(o, join(d, 'x')))) out.push(d);
  return out;
}

export function filesUnder(files: string[], dirs: string[]): string[] {
  return files.filter((f) => dirs.some((d) => within(d, f)));
}

export interface FolderStat {
  dir: string;
  total: number;
  unreferenced: number;
}

/**
 * Per-folder counts for the folder picker: for each root and its subfolders
 * down to `maxDepth` levels, how many files sit at or below it and how many
 * of those nothing references. Folders holding no files are left out.
 */
export function folderStats(all: string[], unreferenced: string[], roots: string[], maxDepth: number): FolderStat[] {
  const unref = new Set(unreferenced);
  const stats = new Map<string, FolderStat>();
  for (const file of all) {
    const root = roots.find((r) => within(r, file));
    if (!root) continue;
    let dir = dirname(file);
    const chain: string[] = [];
    for (;;) {
      chain.push(dir);
      if (dir === root) break;
      const up = dirname(dir);
      if (up === dir) break;
      dir = up;
    }
    for (const d of chain) {
      const depth = d === root ? 0 : relative(root, d).split(/[\\/]/).length;
      if (depth > maxDepth) continue;
      const st = stats.get(d) ?? { dir: d, total: 0, unreferenced: 0 };
      st.total++;
      if (unref.has(file)) st.unreferenced++;
      stats.set(d, st);
    }
  }
  return [...stats.values()].sort((a, b) => a.dir.localeCompare(b.dir));
}

/**
 * Folders to pre-check: the folders the maps' images and other resources
 * live in (or the nearest listed ancestor when deeper than listed); with no
 * such folders, the maps' own folders.
 */
export function suggestFolders(stats: FolderStat[], resourceFolders: string[], mapDirs: string[]): string[] {
  const listed = new Set(stats.map((s) => s.dir));
  const nearest = (d: string): string | undefined => {
    for (let cur = d; ; cur = dirname(cur)) {
      if (listed.has(cur)) return cur;
      if (dirname(cur) === cur) return undefined;
    }
  };
  const fromResources = mergeRoots(resourceFolders.map(nearest).filter((d): d is string => !!d));
  if (fromResources.length > 0) return fromResources;
  return mapDirs.map((d) => resolve(d)).filter((d) => listed.has(d));
}
