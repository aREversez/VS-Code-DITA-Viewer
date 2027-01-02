// The completeness check's view of a DITAVAL file: "would this element be
// filtered out of the output?", and where each <prop> is written.
//
// The filter is the render-time reader of ../profiling: one implementation of
// include/exclude/default, the spec's attribute list, props groups, and the rule
// that an attribute a <prop> names and an element writes directly counts as a
// profiling value (`att` may name a specialization of props, DITA 1.3,
// langRef/ditaval/ditaval-prop; ditavalProfileAttrs). DESIGN.md 4.10 has the history.

import sax from 'sax';
import { parseDita, preprocessEntities } from '../parser/ditaParser';
import { ditavalProfileAttrs, isExcluded, parseDitaval, profileValuesOf } from '../profiling';

/** A DITAVAL file reduced to the one question the crawl asks: is an element with these attributes filtered out? */
export interface DitavalFilter {
  /** True when an element carrying these attributes is filtered out. */
  excludes(attrs: Record<string, string>): boolean;
}

interface Rule {
  att: string;
  val?: string;
  action: string;
}

/** A `<prop>` of a filter file, with the line it is written on (1-based). */
export interface DitavalRule extends Rule {
  line: number;
}

const NO_FILTER: DitavalFilter = { excludes: () => false };

/** Every `<prop att= val= action=>` of a filter file, in document order. */
export function parseDitavalRules(xml: string): DitavalRule[] {
  const rules: DitavalRule[] = [];
  const parser = sax.parser(true, { trim: true });
  parser.onopentag = (node) => {
    if (node.name !== 'prop') return;
    const a = node.attributes as Record<string, string>;
    if (!a.att || !a.action) return;
    rules.push({ att: a.att, val: a.val, action: a.action, line: parser.line + 1 });
  };
  parser.onerror = () => {
    parser.error = null as unknown as Error;
  };
  try {
    parser.write(xml).close();
  } catch {
    // Keep whatever rules were read before the error.
  }
  return rules;
}

/**
 * Read a DITAVAL file into the filter `crawlMaps` takes. Only profiling attributes count: `href`, `format`
 * and the like are never filtered on, even under a file that excludes by default. Never throws: a file that is not
 * well-formed filters by the rules before the break, and `parseDitaval` reports the error.
 */
export function parseDitavalFilter(xml: string): DitavalFilter {
  const ditaval = parseDitaval(xml);
  if (ditaval.defaultAction !== 'exclude' && !ditaval.rules.some((r) => r.action === 'exclude')) return NO_FILTER;
  const named = ditavalProfileAttrs(ditaval);
  const filter = { ditaval };
  return { excludes: (attrs) => isExcluded(profileValuesOf(attrs, named), filter) };
}

/**
 * Read a DITAVAL file strictly, for a check run: the text must be well-formed XML and its root element must be
 * `<val>`. Throws, naming the file by `label`, when it is not — a map named as a DITAVAL by mistake would
 * otherwise filter nothing and the run would report "no problems" for a filtered project. A caller that gets
 * this error must report it and stop; it must not fall back to an unfiltered run. Takes text, not a path, so
 * the host's own reader (disk, editor overlay) supplies it.
 */
export function parseCheckDitaval(text: string, label: string): DitavalFilter {
  const parsed = parseDitaval(text);
  if (parsed.error) throw new Error(`${label}: ${parsed.error}`);
  // parseDitaval reads any well-formed XML as "no rules", so a map named here by mistake would filter nothing.
  let rootName: string | undefined;
  try {
    rootName = parseDita(preprocessEntities(text)).root.tagName;
  } catch (err) {
    throw new Error(`${label}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (rootName !== 'val') throw new Error(`${label}: not a DITAVAL file (its root element is <${rootName}>)`);
  return parseDitavalFilter(text);
}
