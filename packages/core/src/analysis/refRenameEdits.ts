// Pure function that computes text edits needed when files are renamed or
// moved. Given a set of rename entries (old→new absolute paths) and a set
// of files with their content, returns the edits required to update every
// href / conref that pointed at a renamed target.
//
// No vscode dependency and no Node built-in: paths go through the PathOps it is given.

import type { PathOps } from '../platform';
import { decodeHrefPart } from '../editor/refResolvers';
import { collectRefEntries, isExternalRef } from '../language/ditaLanguageUtils';
import { comparablePath } from './pathKey';
import { FILE_REF_ATTRS } from './brokenRefs';

/** A file rename for `computeRefEdits`: the absolute old and new paths. */
export interface RenameEntry {
  oldPath: string; // absolute, normalized
  newPath: string; // absolute, normalized
}

/** A file handed to `computeRefEdits`: its absolute path and its text. */
export interface FileInput {
  path: string; // absolute path of the file containing references
  text: string; // file content
}

/** The edits `computeRefEdits` makes to one file, with the paths it will have after and has before the rename. */
export interface FileEdit {
  /** Where the file will live once the rename has happened. */
  path: string;
  /**
   * Where the file lives right now (before the rename). Edits computed for a
   * file that is itself being moved must be applied to this location, because
   * a WorkspaceEdit returned from onWillRenameFiles runs before the move.
   */
  sourcePath: string;
  edits: Array<{ start: number; end: number; newText: string }>;
}

/**
 * Percent-encodes characters that are not unreserved in a URI path segment
 * (RFC 3986 §2.3), preserving `/` so multi-segment relative paths stay valid.
 */
export function encodeHrefPart(part: string): string {
  // encodeURIComponent yields UTF-8 percent-encoding (a per-UTF-16-unit hex
  // dump would corrupt every non-ASCII file name); `/` is kept as separator.
  return part.split('/').map(encodeURIComponent).join('/');
}

/** Drops a leading UTF-8 BOM so offsets match VS Code's TextDocument text. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Cheap pre-filter for candidate files. A file can need edits when it mentions
 * a renamed file's name (plain or percent-encoded), OR when it is itself being
 * moved (its relative outbound references may break even though they never
 * mention the renamed name), i.e. it is a renamed file or sits inside a
 * renamed folder.
 */
export function mayReferenceRenamed(
  filePath: string,
  text: string,
  renames: RenameEntry[],
  pathOps: PathOps,
): boolean {
  const fileNorm = comparablePath(filePath, pathOps.caseSensitive);
  for (const r of renames) {
    const oldNorm = comparablePath(r.oldPath, pathOps.caseSensitive);
    if (fileNorm === oldNorm || fileNorm.startsWith(oldNorm.endsWith('/') ? oldNorm : oldNorm + '/')) {
      return true;
    }
    const slashed = r.oldPath.replace(/\\/g, '/');
    const plain = slashed.slice(slashed.lastIndexOf('/') + 1);
    // Paths are case-insensitive on win32, so compare lower-cased there.
    const hay = pathOps.caseSensitive ? text : text.toLowerCase();
    const fold = (x: string): string => (pathOps.caseSensitive ? x : x.toLowerCase());
    if (hay.includes(fold(plain)) || hay.includes(fold(encodeURIComponent(plain)))) return true;
  }
  return false;
}

/**
 * Attributes whose value is a path to another file. `conrefend` ends a
 * conref range in the file `conref` starts in, `data` and `longdescref` point
 * at files from `object` / `image`, and `copy-to` names a path relative to
 * the map that holds it (so it only changes when that map moves). The first
 * five are the ones that name a file that must already exist -- the set
 * "Fix Broken References…" scans for -- and `copy-to` is the exception that
 * only a rename has to follow.
 */
const HANDLED_ATTRS: ReadonlySet<string> = new Set([...FILE_REF_ATTRS, 'copy-to']);

/**
 * Percent-escapes the characters that would change what a written-out path
 * means -- `#` and `?` start a fragment or query, `%` starts an escape, a
 * space is not a URI character, and `& " ' < >` break the attribute that
 * holds it. Everything else (non-ASCII included) is left as it was typed, so
 * a reference the author wrote unencoded stays unencoded.
 */
export function escapeHrefSpecials(part: string): string {
  return part.replace(/[ %#?&"'<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
}

/**
 * The text edits that keep references valid when files are renamed or moved: for each of `files`, the `href`,
 * `conref` and similar values that pointed at a renamed target.
 */
export function computeRefEdits(opts: {
  renames: RenameEntry[];
  files: FileInput[];
  pathOps: PathOps;
}): FileEdit[] {
  const { renames, files, pathOps } = opts;

  // Pre-compute normalized old/new pairs for fast lookup.
  const renamePairs = renames.map((r) => ({
    oldNorm: comparablePath(r.oldPath, pathOps.caseSensitive),
    newNorm: comparablePath(r.newPath, pathOps.caseSensitive),
    newPath: r.newPath,
    oldPath: r.oldPath,
  }));

  // Pick the path flavour by the PathOps it is given, not the host, so the result
  // is deterministic (and testable) on any machine.

  const results: FileEdit[] = [];

  for (const file of files) {
    const pF = file.path; // current position
    // Determine new position of this file after renames.
    const pFNorm = comparablePath(pF, pathOps.caseSensitive);
    let nF = pF;
    for (const pair of renamePairs) {
      if (pair.oldNorm === pFNorm) {
        // Exact file rename
        nF = pair.newPath;
        break;
      }
      // Folder prefix match: file lives inside a renamed folder
      const oldPrefix = pair.oldNorm.endsWith('/') ? pair.oldNorm : pair.oldNorm + '/';
      if (pFNorm.startsWith(oldPrefix)) {
        const remainder = pF.slice(pair.oldPath.length);
        nF = pair.newPath + remainder;
        break;
      }
    }

    const refs = collectRefEntries(file.text, HANDLED_ATTRS);
    const edits: Array<{ start: number; end: number; newText: string }> = [];

    for (const ref of refs) {
      // Only path-valued attributes (HANDLED_ATTRS) — skip keyref, conkeyref, etc.
      if (!HANDLED_ATTRS.has(ref.attr)) continue;

      // Skip external refs
      if (isExternalRef(ref.value, ref.scope)) continue;

      // Skip empty or bare fragment
      if (!ref.value || ref.value.startsWith('#')) continue;

      // Skip if value contains '&' (entity reference, can't statically resolve)
      if (ref.value.includes('&')) continue;

      // Split into path part and fragment part
      const hashIdx = ref.value.indexOf('#');
      const rawPathPart = hashIdx >= 0 ? ref.value.slice(0, hashIdx) : ref.value;
      const fragmentPart = hashIdx >= 0 ? ref.value.slice(hashIdx) : '';

      // Decode the path part
      const decodedPath = decodeHrefPart(rawPathPart);
      if (!decodedPath) continue;

      // Resolve to absolute
      const target = pathOps.resolve(pathOps.dirname(pF), decodedPath);
      const targetNorm = comparablePath(target, pathOps.caseSensitive);

      // Check if target matches any rename entry
      let newTarget: string | undefined;
      for (const pair of renamePairs) {
        // Exact file match
        if (pair.oldNorm === targetNorm) {
          newTarget = pair.newPath;
          break;
        }
        // Folder prefix match (folder rename/move)
        const oldPrefix = pair.oldNorm.endsWith('/') ? pair.oldNorm : pair.oldNorm + '/';
        if (targetNorm.startsWith(oldPrefix)) {
          const remainder = target.slice(pair.oldPath.length);
          newTarget = pair.newPath + remainder;
          break;
        }
      }

      const fileDirChanged =
        comparablePath(pathOps.dirname(nF), pathOps.caseSensitive) !==
        comparablePath(pathOps.dirname(pF), pathOps.caseSensitive);

      if (!newTarget && !fileDirChanged) {
        // No rename matches and file didn't move — nothing to do
        continue;
      }

      // If file moved but target didn't match any rename, target stays the same absolute path
      const finalTarget = newTarget ?? target;

      // Compute new relative path
      const newDir = pathOps.dirname(nF);
      let newRelPath = pathOps.relative(newDir, finalTarget);
      // Always use forward slashes in hrefs
      newRelPath = newRelPath.split(pathOps.sep).join('/');

      // Detect if original used ./ prefix
      const hadDotSlashPrefix = rawPathPart.startsWith('./');
      if (hadDotSlashPrefix && !newRelPath.startsWith('./')) {
        newRelPath = './' + newRelPath;
      }

      // Detect if original used % encoding
      const hadEncoding = rawPathPart.includes('%');
      if (hadEncoding) {
        // Encode each path segment separately to preserve /
        newRelPath = encodeHrefPart(newRelPath);
      } else {
        // A new name may carry a character that is not safe to write raw
        // (`b#1.dita` would read back as file `b` + fragment `1.dita`).
        newRelPath = escapeHrefSpecials(newRelPath);
      }

      // Re-append fragment
      const newHref = newRelPath + fragmentPart;

      // Only emit edit if the value actually changed
      if (newHref !== ref.value) {
        edits.push({ start: ref.valueStart, end: ref.valueEnd, newText: newHref });
      }
    }

    if (edits.length > 0) {
      results.push({ path: nF, sourcePath: pF, edits });
    }
  }

  return results;
}
