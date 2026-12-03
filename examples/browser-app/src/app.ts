// A page that renders a DITA map from a folder the user picks. It runs in a browser with no Node built-in:
// `@dita-viewer/core/portable` reaches none, and core reads files synchronously and never writes, so the page
// loads the files first (loadFolder) and hands them over as a memory file system.

import { createEngine, createMemoryFileSystem, posixPath, type MemoryFileContent } from '@dita-viewer/core/portable';

/** The files a folder pick holds, under one absolute POSIX path each, and the folder's own path. */
export interface LoadedFolder {
  files: Record<string, MemoryFileContent>;
  root: string;
}

/** What `showMap` put on the page. */
export interface Shown {
  /** The map's path in the memory file system. */
  map: string;
  title?: string;
  /** Topic files rendered. */
  topics: number;
}

const TEXT = /\.(dita|ditamap|xml|ditaval)$/i;
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' };

/**
 * Read the folder behind an `<input type="file" webkitdirectory>`. `webkitRelativePath` is "folder/sub/a.dita";
 * it is kept as an absolute path under /ws. DITA files are read as text, everything else (images) as bytes.
 */
export async function loadFolder(input: HTMLInputElement): Promise<LoadedFolder> {
  const files: Record<string, MemoryFileContent> = {};
  let root = '';
  for (const file of Array.from(input.files ?? [])) {
    const path = '/ws/' + file.webkitRelativePath;
    root ||= '/ws/' + file.webkitRelativePath.split('/')[0];
    files[path] = TEXT.test(file.name) ? await file.text() : new Uint8Array(await file.arrayBuffer());
  }
  return { files, root };
}

/**
 * The map to show: of the ditamaps directly in the folder, the first that no other one names. A folder with a
 * root map and a keys map holds both, and the keys map is the one the root map refers to. "Names" is a plain
 * substring test on the file name (`a.ditamap` is found inside `ba.ditamap`), good enough for an example; a real
 * application would parse the `mapref`/`href` values.
 */
export function pickMap(folder: LoadedFolder): string | undefined {
  const maps = Object.keys(folder.files)
    .filter((p) => p.endsWith('.ditamap') && posixPath.dirname(p) === folder.root)
    .sort();
  const named = (map: string): boolean => {
    const name = posixPath.join('/', map).split('/').pop() ?? '';
    return maps.some((other) => other !== map && String(folder.files[other]).includes(name));
  };
  return maps.find((m) => !named(m)) ?? maps[0];
}

/** Render the folder's map into `target`: one page, the keys resolved, images served from the bytes in memory. */
export function showMap(folder: LoadedFolder, target: HTMLElement): Shown {
  const map = pickMap(folder);
  if (!map) throw new Error('the folder holds no .ditamap');

  const engine = createEngine({ fs: createMemoryFileSystem(folder.files), path: posixPath });
  const docDir = posixPath.dirname(map);
  const book = engine.renderBookXml({
    xml: String(folder.files[map]),
    docDir,
    // Pass the Map itself: the renderer finds each key's file target through that instance.
    keyMap: engine.buildKeyMapForDocument(map, { root: folder.root }),
    toResourceUrl: (abs) => {
      const bytes = folder.files[abs];
      const type = IMAGE_TYPES[abs.split('.').pop()?.toLowerCase() ?? ''];
      return bytes instanceof Uint8Array && type ? URL.createObjectURL(new Blob([bytes as BlobPart], { type })) : abs;
    },
  });
  target.innerHTML = book.html;
  return { map, title: book.title, topics: book.members.length };
}

const input = document.getElementById('picker');
const out = document.getElementById('out');
const status = document.getElementById('status');
if (input instanceof HTMLInputElement && out && status) {
  input.addEventListener('change', () => {
    status.textContent = 'Loading…';
    delete status.dataset.error; // the error colour belongs to the last failure, not to the next pick
    loadFolder(input)
      .then((folder) => {
        const shown = showMap(folder, out);
        status.textContent = `${shown.title ?? shown.map}: ${shown.topics} topic(s)`;
      })
      .catch((err: unknown) => {
        out.textContent = '';
        status.textContent = err instanceof Error ? err.message : String(err);
        status.dataset.error = 'true';
      });
  });
}
