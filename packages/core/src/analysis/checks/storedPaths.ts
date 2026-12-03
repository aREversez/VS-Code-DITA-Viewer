// How DITAVAL filter paths are kept in the completeness settings: relative to the map's
// folder when inside it, else absolute. One rule for the check that reads the files
// (idChecks) and for the host that writes and reads the setting; each passes the path
// operations of its own platform, so this works on POSIX and Windows paths alike.

import type { PathOps } from '../../platform';

/** A DITAVAL path as stored in settings: relative to the map's folder when inside it, else absolute. */
export function toStoredPath(path: PathOps, mapDir: string, abs: string): string {
  const rel = path.relative(mapDir, abs);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.replace(/\\/g, '/') : abs;
}

export function resolveStoredPath(path: PathOps, mapDir: string, stored: string): string {
  return path.isAbsolute(stored) ? stored : path.resolve(mapDir, stored);
}
