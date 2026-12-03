// Turn a DITAVAL file into the two shapes the engine asks for.
//
// `parseDitaval` reads the file. The renderers and `pruneExcluded` take it inside a `ProfileFilter`; the
// crawl behind the completeness checks takes a `DitavalFilter`, which is just "is an element with these
// attributes left out?". `isExcluded` answers that question for a `ProfileFilter`, so the second shape is
// a few lines on top of the first.

import { readFileSync } from 'node:fs';
import { isEmptyFilter, isExcluded, parseDitaval, type DitavalFilter, type ProfileFilter, type ProfileValues } from '@dita-viewer/core';

/** The DITAVAL at `file` as a filter, or undefined when there is no file or the file leaves nothing out. */
export function readProfileFilter(file: string | undefined): ProfileFilter | undefined {
  if (!file) return undefined;
  const ditaval = parseDitaval(readFileSync(file, 'utf8'));
  if (ditaval.error) throw new Error(`${file}: ${ditaval.error}`);
  const filter: ProfileFilter = { ditaval };
  return isEmptyFilter(filter) ? undefined : filter;
}

/** The same filter in the form `crawlMaps` takes. A profiling attribute holds space-separated values. */
export function toCrawlFilter(filter: ProfileFilter | undefined): DitavalFilter | undefined {
  if (!filter) return undefined;
  return {
    excludes(attrs) {
      const values: ProfileValues = {};
      for (const [name, value] of Object.entries(attrs)) values[name] = value.split(/\s+/).filter(Boolean);
      return isExcluded(values, filter);
    },
  };
}
