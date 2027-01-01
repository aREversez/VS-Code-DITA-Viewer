// The check run the editor and the build tools share: one crawl per DITAVAL group, the completeness checks
// over it, duplicates kept only within a publication, and one de-duplicated list of findings. What each
// product does around it stays its own: the editor's unsaved text, cancel and Problems panel; dita-check's
// root, baseline, orphans, terms and reports; dita-mcp's paging and `unreadable` shape. The rules themselves
// are core's runChecks; this module fixes the orchestration that used to be copied per product.
//
// Pure of Node and of the runtime: files come through the AnalysisHost, and the conref-cycle services come
// from the caller (core's buildKeyMapFromMap and resolveTopicXml fit them), so a portable host can run it too.

import { crawlMaps } from './mapCrawl';
import type { CrawlResult } from './mapCrawlTypes';
import { parseCheckDitaval, type DitavalFilter } from './ditaval';
import { exactCase, notingReader, utf16Reader } from './hostWrappers';
import type { AnalysisHost } from './host';
import { PROFILING_ATTRS } from './mapXmlScan';
import { formatMessage, msg } from './mapCheckMessages';
import { runChecks } from './checks/mapChecks';
import { publicationDuplicateFilter } from './checks/publicationDuplicates';
import type { ConrefCycleServices } from './checks/conrefCycles';
import { resolveCheckOptions, type CheckConfig, type Issue } from './checks/checkTypes';

/** One root map of a check set, absolute, with the DITAVAL bound to it. */
export interface CheckSetMap {
  /** Absolute path of the root map. */
  map: string;
  /** Absolute path of the DITAVAL to apply to this map; absent: the map runs unfiltered. */
  ditaval?: string;
  /** The spelling a message should use for the map; absent: `map` itself. */
  given?: string;
}

/** What one check set runs: the maps with their DITAVAL bindings, and the shared configuration. */
export interface CheckSetRequest {
  maps: readonly CheckSetMap[];
  config: CheckConfig;
  /**
   * The project root, below which file names are compared as Linux spells them (`exactCase`). Optional: a
   * caller that already wrapped its host case-strict, or that has no project root, leaves it out. The read
   * boundary is the caller's own wrapper around the host, not this module's.
   */
  root?: string;
  /**
   * Report a file that is there and cannot be read as a `validation` error finding (the default). A caller
   * that reports unreadable files in its own shape (dita-mcp's `unreadable` list) passes false.
   */
  reportUnreadable?: boolean;
}

/** What a check set needs besides the host: the web probe and the content-reference loop services. */
export interface CheckSetEnv {
  /** HEAD-style existence probe for remote URLs; only called when includeRemote is on. */
  checkRemote?: (url: string) => Promise<boolean>;
  /**
   * Host callbacks for content-reference loop detection, less the filter: each run's DITAVAL filter is added
   * here. Omitted: no `conref-cycle` findings are produced.
   */
  conrefCycles?: Omit<ConrefCycleServices, 'filter'>;
}

/** One crawl of the maps that share a DITAVAL (or of all maps with none). */
export interface CheckSetRun {
  /** The DITAVAL file the crawl applied, absolute; absent: unfiltered. */
  ditaval?: string;
  /** The root maps of the crawl, absolute, each once, in the order given. */
  maps: string[];
  crawl: CrawlResult;
  /**
   * The findings this run kept, in the order its checks reported them, before the de-duplication across runs
   * and before the `non-utf8-file` and unreadable findings the set adds as a whole. A caller that attributes
   * a finding to the run that first reported it (a publication's title for the finding's file, say) reads this.
   */
  findings: Issue[];
}

/** The outcome of a check set: findings and what the runs read, for the caller's own report. */
export interface CheckSetResult {
  /**
   * The findings of every run, de-duplicated by (file, line, severity, category, message), in the order first
   * reported. Paths are absolute; the caller makes them relative to its root and sorts them for its report.
   */
  findings: Issue[];
  /** One entry per DITAVAL group, in run order, with its crawl and kept findings (for titles, reach and orphans). */
  runs: CheckSetRun[];
  /** The files the crawls parsed, each once, absolute. */
  filesRead: string[];
  /** Files that are there and could not be read, absolute, in the order first noted. */
  unreadable: string[];
  /** Files decoded from a UTF-16 byte order mark, absolute; each also carries a `non-utf8-file` warning. */
  notUtf8: string[];
}

/**
 * Map roots from the OASIS shells that core has no default @class for. Without this, a file that has only
 * its DOCTYPE to say what it is would be refused.
 */
const OTHER_MAP_ROOTS = new Set(['subjectScheme', 'learningMap', 'learningBookmap']);

/**
 * Throws when a file given as a map is not one. A topic passes every check on its own, so a wrong path in a build
 * job would stay green. A file that does not parse has no entry in the crawl and is reported as a finding.
 */
export function assertDitaMaps(crawl: CrawlResult, maps: Iterable<{ map: string; given: string }>): void {
  for (const { map, given } of maps) {
    const top = crawl.fileRoots.find((f) => f.file === map);
    if (top && !/\bmap\/map\b/.test(top.classValue ?? '') && !OTHER_MAP_ROOTS.has(top.tag)) {
      throw new Error(`${given}: not a DITA map (its root element is <${top.tag}>)`);
    }
  }
}

/** The key a finding is de-duplicated by: the same five fields the build tools compare. */
function findingKey(i: Issue): string {
  return JSON.stringify([i.file, i.line, i.severity, i.category, i.message]);
}

/**
 * Run the completeness checks over several maps with one shared configuration.
 *
 * Maps that use the same DITAVAL file, or none, are crawled together: a topic that one map links to and another
 * lists is then not reported as "not referenced in any map". Duplicate ids and keys are still judged per
 * publication, so two maps that are separate publications do not report them. Maps that use different DITAVAL
 * files cannot share a crawl (a DITAVAL changes what the crawl keeps), so each file gets a run of its own. A
 * DITAVAL that cannot be read, is not well-formed or is not a `<val>` file throws, naming the file; the caller
 * reports the error and stops — never an unfiltered run in its place.
 *
 * The host is wrapped for the run: file names below `request.root` are compared as on disk (unless the host is
 * already case-strict), a UTF-16 byte order mark is decoded (and the file named as not UTF-8), and what cannot
 * be read is noted. With `reportUnreadable` (the default) each unreadable file is also a `validation` error.
 */
export async function runCheckSet(request: CheckSetRequest, host: AnalysisHost, env: CheckSetEnv = {}): Promise<CheckSetResult> {
  if (request.maps.length === 0) throw new Error('no map given');

  // One run per DITAVAL file (and one for none); a map given twice with the same DITAVAL is one entry.
  const groups = new Map<string, { ditaval?: string; maps: Map<string, string> }>();
  for (const m of request.maps) {
    const key = m.ditaval ?? '';
    const group = groups.get(key) ?? { ditaval: m.ditaval, maps: new Map<string, string>() };
    if (!group.maps.has(m.map)) group.maps.set(m.map, m.given ?? m.map);
    groups.set(key, group);
  }

  // Wrap below a root even on a host whose path keys are case-sensitive: macOS reports case-sensitive path keys
  // while its default file system opens a.dita for A.dita, so names must be compared with the listing there too.
  const strict = request.root !== undefined ? exactCase(host, request.root) : host;
  const notUtf8 = new Set<string>();
  const unreadable = new Set<string>();
  const readable = utf16Reader(strict, notUtf8);

  const prefs = request.config.profiling;
  // The crawl knows the built-in profiling attributes already; the preferences add the project's own.
  const extraProfilingAttributes = prefs === undefined ? [] : Object.keys(prefs.attributes).filter((a) => !PROFILING_ATTRS.includes(a));

  const found = new Map<string, Issue>();
  const add = (i: Issue): void => {
    const key = findingKey(i);
    if (!found.has(key)) found.set(key, i);
  };
  const runs: CheckSetRun[] = [];
  const filesRead = new Set<string>();
  for (const group of groups.values()) {
    let filter: DitavalFilter | undefined;
    if (group.ditaval !== undefined) {
      let text: string;
      try {
        text = await strict.readFile(group.ditaval);
      } catch (err) {
        throw new Error(`${group.ditaval}: ${err instanceof Error ? err.message : String(err)}`);
      }
      filter = parseCheckDitaval(text, group.ditaval);
    }
    const reader = notingReader(readable, { unreadable });
    const crawl = await crawlMaps([...group.maps.keys()], reader, { filter, extraProfilingAttributes });
    assertDitaMaps(crawl, Array.from(group.maps, ([map, given]) => ({ map, given })));
    for (const f of crawl.fileRoots) filesRead.add(f.file);
    const options = resolveCheckOptions(request.config, group.ditaval === undefined ? [] : [group.ditaval]);
    const issues = await runChecks(crawl, options, {
      host: strict,
      checkRemote: options.includeRemote ? env.checkRemote : undefined,
      preferences: prefs,
      conrefCycles: env.conrefCycles === undefined ? undefined : { ...env.conrefCycles, filter },
    });
    const kept = publicationDuplicateFilter(crawl, strict.path.caseSensitive)(issues);
    for (const i of kept) add(i);
    runs.push({ ditaval: group.ditaval, maps: [...group.maps.keys()], crawl, findings: kept });
  }
  for (const path of notUtf8) {
    const m = msg('file.notUtf8');
    add({ file: path, line: 1, severity: 'warning', category: 'non-utf8-file', msg: m, message: formatMessage(m) });
  }
  if (request.reportUnreadable !== false) {
    for (const path of unreadable) {
      const m = msg('val.unreadable');
      add({ file: path, line: 1, severity: 'error', category: 'validation', msg: m, message: formatMessage(m) });
    }
  }
  return { findings: [...found.values()], runs, filesRead: [...filesRead], unreadable: [...unreadable], notUtf8: [...notUtf8] };
}
