// Whether a file that is not valid UTF-8 could mention a renamed target, so the
// rename warns about that file and not about every other one in the workspace.
// Decoding here is for searching only: the text is never written back.

import { mayReferenceRenamed } from '@dita-viewer/core/internal';
import type { PathOps, RenameEntry } from '@dita-viewer/core';

function decoder(label: string): { decode(bytes: Uint8Array): string } | undefined {
  try {
    return new TextDecoder(label);
  } catch {
    return undefined;
  }
}

/** True when the file may reference a renamed target, or when that cannot be told. */
export function nonUtf8MayReference(
  filePath: string,
  bytes: Uint8Array,
  renames: RenameEntry[],
  pathOps: PathOps,
): boolean {
  const bom = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
      : undefined;
  const head = Buffer.from(bytes.subarray(0, 200)).toString('latin1');
  const label = bom ?? /^<\?xml[^>]*?\sencoding\s*=\s*["']([^"']+)["']/.exec(head)?.[1];
  const known = label && !/^utf-?8$/i.test(label) ? decoder(label) : undefined;
  if (known) return mayReferenceRenamed(filePath, known.decode(bytes), renames, pathOps);

  // Unknown encoding: ASCII names read the same in the usual legacy ones, but a
  // non-ASCII name cannot be searched for.
  if (renames.some((r) => /[^\x00-\x7f]/.test(r.oldPath.split(/[\\/]/).pop() ?? ''))) return true;
  return mayReferenceRenamed(filePath, Buffer.from(bytes).toString('latin1'), renames, pathOps);
}
