// The titles behind `CrawlResult.resolvedTitle`.
//
// No title rule of its own: the key space is the renderer's (buildKeyMapFromMap), a map title is read by the
// map renderer's getMapTitleText, and a topic title is resolved by the code behind resolveTopicXml, which
// fills in references as the preview does.

import { buildKeyMapFromMap } from '../keyMapForDocument';
import { resolveTopicPart } from '../resolveTopic';
import { filterTree } from '../editor/refResolvers';
import { readSourceText } from '../editor/sourceText';
import { parseDitamap, preprocessEntities } from '../parser/ditaParser';
import type { DitaNode } from '../parser/domTypes';
import { extractText, getMapTitleText } from '../render/mapTypeMap';
import { isReadAllowed } from '../pathContainment';
import { bindRuntime } from '../runtime';
import { readHead, stat } from '../runtime/fs';
import { crawlSettings } from './crawlSettings';
import type { CrawlResult } from './mapCrawlTypes';
import { comparablePath } from './pathKey';
import { buildReferenceGraph } from './referenceGraph';

const REPLACEMENT = '\uFFFD';

/** Whether the bytes of a file are UTF-8; asked only when reading it gave a replacement character. */
function isUtf8File(path: string): boolean {
  const size = stat(path)?.size;
  if (size === undefined) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(readHead(path, size));
    return true;
  } catch {
    return false;
  }
}

/**
 * The titles of the maps and topics of one crawl, as a reader of that publication meets them: keys filled in
 * from the key space of the root map that reaches the file (the file itself when it is a root map, else the
 * first of `rootMaps` that reaches it), content references resolved and the crawl's DITAVAL applied; for a
 * bookmap the main book title. `crawl` is the result `crawlMaps` returned, not a copy. Each crawl needs its
 * own lookup: the same file can have another title in another publication.
 *
 * The lookup takes an absolute path and gives undefined for a file the crawl did not parse, one that is not
 * UTF-8, one the DITAVAL leaves out and one without a title. It reads through the file system of the active
 * runtime (not the `AnalysisHost` of the crawl), inside the folders of `setReadRoots` as they are when it is
 * called, and reads each file once.
 */
export function makeCrawlTitleResolver(crawl: CrawlResult): (absPath: string) => string | undefined {
  const settings = crawlSettings.get(crawl);
  if (!settings) throw new Error('makeCrawlTitleResolver takes the result of crawlMaps itself');
  const { caseSensitive, filter } = settings;
  const norm = (p: string): string => comparablePath(p, caseSensitive);
  const titles = new Map<string, string | undefined>();
  let index: { files: Map<string, string>; maps: Set<string> } | undefined;
  let reach: Array<{ root: string; files: Set<string> }> | undefined;
  const keyMaps = new Map<string, Map<string, string> | undefined>();

  /** The key space of the publication a file belongs to: that of the file itself when it is a root map. */
  function keysFor(key: string): Map<string, string> | undefined {
    let root = crawl.rootMaps.find((r) => norm(r) === key);
    if (root === undefined) {
      if (!reach) {
        const graph = buildReferenceGraph(crawl, caseSensitive);
        reach = crawl.rootMaps.map((r) => ({ root: r, files: new Set([...graph.reachableFrom([r])].map(norm)) }));
      }
      root = reach.find((r) => r.files.has(key))?.root;
    }
    // A file the graph has no path to (a key's target nothing links to) has one publication only when there is
    // one root map; with several, its keys would be a guess.
    if (root === undefined && crawl.rootMaps.length === 1) root = crawl.rootMaps[0];
    if (root === undefined) return undefined;
    if (!keyMaps.has(root)) {
      let keys: Map<string, string> | undefined;
      try {
        keys = buildKeyMapFromMap(root, { filter });
      } catch {
        keys = undefined;
      }
      keyMaps.set(root, keys);
    }
    return keyMaps.get(root);
  }

  function read(key: string): string | undefined {
    index ??= {
      files: new Map(crawl.fileRoots.map((f) => [norm(f.file), f.file])),
      maps: new Set([...crawl.maps].map(norm)),
    };
    // Only what the crawl parsed: a file it did not reach, or could not parse, has no title.
    const file = index.files.get(key);
    if (file === undefined || !isReadAllowed(file)) return undefined;
    try {
      const xml = readSourceText(file, 'utf-8').replace(/^\uFEFF/, '');
      if (xml.includes(REPLACEMENT) && !isUtf8File(file)) return undefined;
      const keyMap = keysFor(key);
      // Without the keys, a title built from them would be shown with holes.
      if (!keyMap) return undefined;
      let text: string | undefined;
      if (index.maps.has(key)) {
        const root = filterTree(parseDitamap(preprocessEntities(xml)).root, filter);
        text = root && getMapTitleText(root, (k) => keyMap.get(k));
      } else {
        const titleOf = (root: DitaNode): DitaNode | undefined =>
          root.children?.find((c) => c.type === 'element' && c.baseType === 'topic/title');
        const title = resolveTopicPart({ xml, docFile: file, keyMap }, filter, titleOf).root;
        text = title && extractText(title);
      }
      text = text?.replace(/\s+/g, ' ').trim();
      // Replacement characters here come from a referenced file that is not UTF-8.
      return text && !text.includes(REPLACEMENT) ? text : undefined;
    } catch {
      return undefined;
    }
  }

  return bindRuntime((absPath: string): string | undefined => {
    const key = norm(absPath);
    if (!titles.has(key)) titles.set(key, read(key));
    return titles.get(key);
  });
}
