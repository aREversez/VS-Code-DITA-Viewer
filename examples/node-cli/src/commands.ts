// The four commands. Each one returns plain data; cli.ts prints it. All file reading for the analysis goes
// through an `AnalysisHost` made from Node's platform, which is the one thing a Node host has to set up.

import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import {
  analysisHostFromFileSystem,
  buildKeyMapForDocument,
  buildKeyMapFromMap,
  buildReferenceGraph,
  conrefCycleIssues,
  crawlMaps,
  DEFAULT_COMPLETENESS_OPTIONS,
  findUnreferencedResources,
  isEmptyFilter,
  issueToDiagnostic,
  parseDita,
  pruneExcluded,
  renderBookXml,
  resolveTopicXml,
  runChecks,
  type DitaDiagnostic,
  type IssueCategory,
  type UnreferencedFilters,
} from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { readCrawlFilter, readProfileFilter } from './ditaval';
import { reportPath } from './paths';

const host = analysisHostFromFileSystem(nodePlatform);

// ---- render ----------------------------------------------------------------------------------------------

export interface RenderReport {
  /** The page that was written. */
  htmlFile: string;
  title?: string;
  /** Topic files shown, in reading order, relative to the map's folder. */
  topics: string[];
  /** Per topic, how many elements the DITAVAL leaves out (only topics where it is not zero). */
  excluded: Array<{ topic: string; elements: number }>;
}

/**
 * Render the map as one page into `outDir`, with the stylesheet beside it.
 *
 * The renderer keeps profiled content in the page, marked with `data-profile-keys`, for a viewer to hide;
 * it does not delete it. A DITAVAL therefore changes this page only where it leaves out a topicref. The
 * `excluded` list is what `pruneExcluded` would take out of each topic if you wanted the content gone.
 */
export function render(mapPath: string, outDir: string, ditavalPath: string | undefined): RenderReport {
  const map = resolve(mapPath);
  const docDir = dirname(map);
  const out = resolve(outDir);
  const filter = readProfileFilter(ditavalPath);

  const book = renderBookXml({
    xml: readFileSync(map, 'utf8'),
    docDir,
    // Without the key map a keyref has nothing to resolve against. Pass the Map itself, not a copy.
    keyMap: buildKeyMapForDocument(map, { root: docDir }),
    filter,
    // The page sits in `out`; an image is addressed relative to it.
    toResourceUrl: (abs) => relative(out, abs).split(sep).join('/'),
  });

  const excluded: RenderReport['excluded'] = [];
  if (!isEmptyFilter(filter)) {
    for (const topic of book.members) {
      const removed = pruneExcluded(parseDita(readFileSync(topic, 'utf8')).root, filter);
      if (removed > 0) excluded.push({ topic: reportPath(docDir, topic), elements: removed });
    }
  }

  const css = createRequire(__filename).resolve('@dita-viewer/core/styles/dita-content.css');
  const title = book.title ?? basename(map);
  const page =
    '<!doctype html>\n<html><head><meta charset="utf-8"><title>' +
    escapeText(title) +
    '</title><link rel="stylesheet" href="dita-content.css"></head>\n<body>\n' +
    book.html +
    '\n</body></html>\n';
  mkdirSync(out, { recursive: true });
  const htmlFile = join(out, basename(map).replace(/\.[^.]+$/, '') + '.html');
  writeFileSync(htmlFile, page);
  copyFileSync(css, join(out, 'dita-content.css'));

  return { htmlFile, title: book.title, topics: book.members.map((t) => reportPath(docDir, t)), excluded };
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ---- check -----------------------------------------------------------------------------------------------

export interface CheckFinding {
  file: string;
  line: number;
  severity: 'error' | 'warning' | 'info';
  category: IssueCategory;
  message: string;
  /** What an editor would underline: `issueToDiagnostic` turns an issue into a 0-based range and a message. */
  diagnostic: DitaDiagnostic;
}

/** The completeness checks of the VS Code extension, on the map and every map and topic it reaches. */
export async function check(mapPath: string, ditavalPath: string | undefined): Promise<CheckFinding[]> {
  const map = resolve(mapPath);
  const base = dirname(map);
  // Throws on a DITAVAL that is not well-formed, which the crawl filter alone would not.
  readProfileFilter(ditavalPath);

  const filter = readCrawlFilter(ditavalPath);
  const crawl = await crawlMaps([map], host, { filter });
  const options = { ...DEFAULT_COMPLETENESS_OPTIONS, ditavalFiles: ditavalPath ? [resolve(ditavalPath)] : [] };
  const issues = [
    ...await runChecks(crawl, options, { host }),
    ...await conrefCycleIssues(crawl, host, {
      filter,
      buildKeyMap: (m, f) => buildKeyMapFromMap(m, { filter: f }),
      resolveTopic: (input) => resolveTopicXml(input),
    }),
  ];

  return issues.map((issue) => ({
    file: reportPath(base, issue.file),
    line: issue.line,
    severity: issue.severity,
    category: issue.category,
    message: issue.message,
    diagnostic: issueToDiagnostic(issue),
  }));
}

// ---- unreferenced ----------------------------------------------------------------------------------------

export interface UnreferencedReport {
  /** Files looked at, after the filters. */
  scanned: number;
  /** Files under the folder that no map reaches, relative to the folder. */
  unreferenced: string[];
}

/** Written out rather than taken from a default: an editor's defaults hide the DITAVAL, and here it should show. */
const FILTERS: UnreferencedFilters = { includeFiles: '*', excludeFiles: '.DS_Store,.gitignore', excludeFolders: '.git,node_modules,out' };

/** Files in `folder` that none of `maps` reaches. Without `maps`, every `.ditamap` directly in the folder is a root. */
export async function unreferenced(folder: string, maps: string[]): Promise<UnreferencedReport> {
  const root = resolve(folder);
  const roots = maps.length ? maps.map((m) => resolve(m)) : readdirSync(root).filter((n) => n.endsWith('.ditamap')).sort().map((n) => join(root, n));
  if (roots.length === 0) throw new Error(`no map to start from: ${root} holds no .ditamap (pass --map)`);

  const result = await findUnreferencedResources({ maps: roots, folders: [root], filters: FILTERS }, host);
  return { scanned: result.scanned, unreferenced: result.unreferenced.map((f) => reportPath(root, f)) };
}

// ---- graph -----------------------------------------------------------------------------------------------

export interface GraphReport {
  files: Array<{ file: string; kind: 'map' | 'topic' | 'other'; root: boolean; referencedBy: string[] }>;
  /** Files reachable from the root map along references, in path order. */
  reachable: string[];
}

/** Which file references which, as `buildReferenceGraph` sees it. */
export async function graph(mapPath: string): Promise<GraphReport> {
  const map = resolve(mapPath);
  const base = dirname(map);
  const crawl = await crawlMaps([map], host);
  // The graph keeps no path rules of its own: whether two spellings are one file is the platform's call.
  const g = buildReferenceGraph(crawl, nodePlatform.path.caseSensitive);

  const files = [...g.files.values()]
    .map((f) => ({
      file: reportPath(base, f.path),
      kind: f.kind,
      root: f.root,
      referencedBy: g.referencedBy(f.path).map((e) => `${reportPath(base, e.from)}:${e.line} (${e.kind}, ${e.via})`),
    }))
    .sort((a, b) => a.file.localeCompare(b.file));
  const reachable = [...g.reachableFrom([map])].map((p) => reportPath(base, p)).sort((a, b) => a.localeCompare(b));
  return { files, reachable };
}
