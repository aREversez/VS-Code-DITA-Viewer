// Git submodules as protected folders for broken-reference repair.
//
// A file inside a submodule belongs to another repository, so a same-named file
// of this repository is a different file and must never be offered as a repair
// by name. Core stays free of fs: it only compares target paths against the
// protected folders it is given. This host side finds those folders by reading
// the `.gitmodules` of every folder above a target, the same walk dita-refactor
// does: the scan root is often a folder below the repository top, and a
// submodule whose checkout has its own `.git` must not stop the search before
// the repository that declares it is reached.

import { readFile } from 'fs/promises';
import { parseGitmodules } from '@dita-viewer/core';
import { hostPath, hostPathKey } from '../hostPath';

function isInside(folder: string, path: string): boolean {
  const rel = hostPath.relative(folder, path);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + hostPath.sep) && !hostPath.isAbsolute(rel));
}

/** The absolute git submodule folders that contain any of `paths`. */
export async function protectedFoldersFor(paths: string[]): Promise<string[]> {
  const declared = new Map<string, string[]>();
  const protectedByKey = new Map<string, string>();
  const load = async (folder: string): Promise<string[]> => {
    const key = hostPathKey(folder);
    const cached = declared.get(key);
    if (cached !== undefined) return cached;
    let folders: string[] = [];
    try {
      const text = await readFile(hostPath.join(folder, '.gitmodules'), 'utf8');
      folders = parseGitmodules(text).map((rel) => hostPath.resolve(folder, rel));
    } catch {
      // No .gitmodules in this folder.
    }
    declared.set(key, folders);
    return folders;
  };

  for (const target of paths) {
    for (let folder = hostPath.dirname(target); ; folder = hostPath.dirname(folder)) {
      for (const submodule of await load(folder)) {
        if (isInside(submodule, target)) protectedByKey.set(hostPathKey(submodule), submodule);
      }
      const parent = hostPath.dirname(folder);
      if (parent === folder) break;
    }
  }
  return [...protectedByKey.values()];
}
