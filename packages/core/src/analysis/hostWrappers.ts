// Host wrappers the editor and the build tools share, so that one project reads the same way in both:
// file names compared as Linux spells them, a note of what could not be read, and UTF-16 files decoded
// instead of parsed as replacement characters. Pure of Node and of the runtime: everything goes through
// the AnalysisHost they wrap, so the same wrappers serve a disk host, an editor overlay and a memory host.

import type { AnalysisHost } from './host';

/** The names of `path` below `root`, or undefined when it is not below it (the read boundary deals with that). */
function namesBelow(host: AnalysisHost, root: string, path: string): string[] | undefined {
  const rel = host.path.relative(root, path);
  if (rel === '' || rel === '..' || rel.startsWith(`..${host.path.sep}`) || host.path.isAbsolute(rel)) return undefined;
  return rel.split(host.path.sep);
}

/**
 * `host` with names that must be spelled as they are on disk: a file or folder written in another case does not
 * exist and cannot be read, and paths that differ only in case are different paths. Only the part of a path
 * below `root` is compared; what is above it is not part of the project. Windows and macOS open `Intro.dita`
 * for a reference to `intro.dita`, so without this the check there reports less than the same project gets in
 * a Linux CI job.
 */
export function exactCase(host: AnalysisHost, root: string): AnalysisHost {
  const listings = new Map<string, Promise<Set<string> | undefined>>();
  const namesIn = (dir: string): Promise<Set<string> | undefined> => {
    let names = listings.get(dir);
    if (!names) {
      names = (async () => {
        const entries = await host.readDir?.(dir);
        return entries && new Set(entries);
      })();
      listings.set(dir, names);
    }
    return names;
  };

  const spelledAsOnDisk = async (path: string): Promise<boolean> => {
    const names = namesBelow(host, root, path);
    if (!names) return true;
    let dir = path;
    for (let i = names.length - 1; i >= 0; i--) {
      dir = host.path.dirname(dir);
      const found = await namesIn(dir);
      // A folder that cannot be listed cannot be compared: leave the answer to the host.
      if (found && !found.has(names[i])) return false;
    }
    return true;
  };

  const strict: AnalysisHost = {
    ...host,
    path: { ...host.path, caseSensitive: true },
    readFile: async (path) => {
      if (!(await spelledAsOnDisk(path))) throw new Error(`no such file: ${path}`);
      return host.readFile(path);
    },
    exists: async (path) => (await spelledAsOnDisk(path)) && host.exists(path),
  };
  if (host.isDirectory) {
    const isDirectory = host.isDirectory.bind(host);
    strict.isDirectory = async (path) => (await spelledAsOnDisk(path)) && isDirectory(path);
  }
  if (host.readDir) {
    const readDir = host.readDir.bind(host);
    strict.readDir = async (path) => ((await spelledAsOnDisk(path)) ? readDir(path) : undefined);
  }
  if (host.listDir) {
    const listDir = host.listDir.bind(host);
    strict.listDir = async (path) => ((await spelledAsOnDisk(path)) ? listDir(path) : undefined);
  }
  return strict;
}

/**
 * Whether a read error means "the file is there but cannot be read", the finding a build reports as unreadable.
 * A missing file (ENOENT, or the `no such file:` of `exactCase`) is a broken reference, reported where it is
 * named; a refusal of the read boundary (`outside the read root:`) is the boundary's own report. Everything
 * else — a permission error, say — is unreadable.
 */
const isUnreadable = (err: unknown): boolean => {
  if ((err as { code?: string }).code === 'ENOENT') return false;
  return !(err instanceof Error && (err.message.startsWith('outside the read root:') || err.message.startsWith('no such file:')));
};

/** What a reader notes while a crawl reads through it; a set that is left out is not filled. */
export interface ReadNotes {
  /** Files that are there and could not be read, as absolute paths. */
  unreadable: Set<string>;
}

/** `host`, noting what it could not read in `notes`. */
export function notingReader(host: AnalysisHost, notes: ReadNotes): AnalysisHost {
  return {
    ...host,
    readFile: async (path: string): Promise<string> => {
      try {
        return await host.readFile(path);
      } catch (err) {
        if (isUnreadable(err)) notes.unreadable.add(path);
        throw err;
      }
    },
  };
}

/**
 * `host`, decoding a file that starts with a UTF-16 byte order mark instead of handing its replacement
 * characters to the XML parser: every XML parser must read such a file, and the check then reports its content
 * problems, not a parse error. The file is still named in `notUtf8`, for the `non-utf8-file` warning. Needs
 * `host.readBytes`; without it, or without a byte order mark, the text passes through unchanged. The bytes are
 * read only after `readFile` succeeded, so a read boundary has had its say first.
 */
export function utf16Reader(host: AnalysisHost, notUtf8: Set<string>): AnalysisHost {
  if (!host.readBytes) return host;
  const readBytes = host.readBytes.bind(host);
  return {
    ...host,
    readFile: async (path: string): Promise<string> => {
      const text = await host.readFile(path);
      if (!text.includes('\uFFFD')) return text;
      const bytes = await readBytes(path);
      if (bytes === undefined) return text;
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : undefined;
      if (encoding === undefined) return text;
      notUtf8.add(path);
      return new TextDecoder(encoding).decode(bytes);
    },
  };
}
