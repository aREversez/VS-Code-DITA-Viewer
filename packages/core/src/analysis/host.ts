// How the project analysis reaches files and paths. It is async because a host that
// has unsaved editor text, wants to yield to a UI or wants to cancel a long crawl
// needs to be; the ambient runtime of runtime.ts does not survive an await, so the
// path operations travel in the host too instead of being looked up.

import type { PathOps, Platform } from '../platform';
import type { WalkEntry } from '../language/referenceableFiles';
import type { WarningSink } from '../warnings';

/**
 * What the project analysis needs from its host: path operations and asynchronous file access (read, exists,
 * folder listing), with optional cancellation and warning callbacks. `analysisHostFromFileSystem` makes one
 * from a `Platform`.
 */
export interface AnalysisHost {
  /** Path operations for the file names this host uses (and whether they compare case-sensitively). */
  readonly path: PathOps;
  /** Text of a file (unsaved editor text if the host has any). Rejects when unreadable. */
  readFile(absPath: string): Promise<string>;
  exists(absPath: string): Promise<boolean>;
  /** Whether an existing path is a folder (folder-reference check). */
  isDirectory?(absPath: string): Promise<boolean>;
  /** Entry names of a folder, or undefined when it cannot be listed (capitalization check). */
  readDir?(absPath: string): Promise<string[] | undefined>;
  /** Entries of a folder with their kind, or undefined when it cannot be listed (resource search). */
  listDir?(absPath: string): Promise<WalkEntry[] | undefined>;
  /**
   * Whether the bytes of a file are valid UTF-8, for the `non-utf8-file` check: undefined when the host cannot
   * tell (unreadable, or no access to bytes). Optional; without it that check reports nothing.
   */
  isUtf8?(absPath: string): Promise<boolean | undefined>;
  /**
   * The raw bytes of a file, or undefined when the host cannot give them. Optional; the shared check runner
   * uses it to decode a file that starts with a UTF-16 byte order mark, which every XML parser must read.
   * Only consulted after `readFile` succeeded, so a read boundary has had its say first.
   */
  readBytes?(absPath: string): Promise<Uint8Array | undefined>;
  /** Polled between files; returning true stops the work early. */
  cancelled?(): boolean;
  /** Told about non-fatal problems (src/warnings.ts); without it they are dropped. */
  onWarning?: WarningSink;
}

/**
 * An AnalysisHost over a synchronous Platform: the Node disk or an in-memory file
 * system. A browser host that preloads its files into createMemoryFileSystem gets
 * the whole analysis through this. `readFile` rejects, as the interface says, when
 * the file cannot be read.
 */
export function analysisHostFromFileSystem(
  platform: Platform,
  options: { cancelled?: () => boolean; onWarning?: WarningSink } = {},
): AnalysisHost {
  const { fs, path } = platform;
  return {
    path,
    readFile: async (p) => fs.readText(p),
    exists: async (p) => fs.exists(p),
    isDirectory: async (p) => {
      try {
        fs.readDir(p);
        return true;
      } catch {
        // A folder the host cannot list reads as a file here: this adapter cannot
        // tell "not a folder" from "a folder readDir rejects on", and the phase's
        // FileSystem has no isDirectory of its own. The extension's host supplies
        // the real answer; a browser host over a memory file system never hits it.
        return false;
      }
    },
    readDir: async (p) => {
      try {
        return fs.readDir(p).map((e) => e.name);
      } catch {
        return undefined;
      }
    },
    listDir: async (p) => {
      try {
        return fs.readDir(p);
      } catch {
        return undefined;
      }
    },
    isUtf8: async (p) => {
      const size = fs.stat(p)?.size;
      if (size === undefined) return undefined;
      let bytes: Uint8Array;
      try {
        bytes = fs.readHead(p, size);
      } catch {
        return undefined;
      }
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return true;
      } catch {
        return false;
      }
    },
    readBytes: async (p) => {
      const size = fs.stat(p)?.size;
      if (size === undefined) return undefined;
      try {
        return fs.readHead(p, size);
      } catch {
        return undefined;
      }
    },
    cancelled: options.cancelled,
    onWarning: options.onWarning,
  };
}
