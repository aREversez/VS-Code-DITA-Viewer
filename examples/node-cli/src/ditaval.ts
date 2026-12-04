// Turn a DITAVAL file into the two shapes the engine asks for.
//
// The renderers and `pruneExcluded` take a `ProfileFilter`, which holds what `parseDitaval` read. The crawl
// behind the completeness checks takes a `DitavalFilter`, which is just "is an element with these attributes
// left out?", and `parseDitavalFilter` makes one from the same file. Do not build it by handing every
// attribute of an element to `isExcluded`: under a file that excludes by default, `href` and `format` would
// count as profiling values and the crawl would drop nearly every reference.

import { readFileSync } from 'node:fs';
import { isEmptyFilter, parseDitaval, parseDitavalFilter, type DitavalFilter, type ProfileFilter } from '@dita-viewer/core';

/** The DITAVAL at `file` as a filter, or undefined when there is no file or the file leaves nothing out. */
export function readProfileFilter(file: string | undefined): ProfileFilter | undefined {
  if (!file) return undefined;
  const ditaval = parseDitaval(readFileSync(file, 'utf8'));
  if (ditaval.error) throw new Error(`${file}: ${ditaval.error}`);
  const filter: ProfileFilter = { ditaval };
  return isEmptyFilter(filter) ? undefined : filter;
}

/** The same file in the form `crawlMaps` takes. Read it with `readProfileFilter` first to reject a broken one. */
export function readCrawlFilter(file: string | undefined): DitavalFilter | undefined {
  return file ? parseDitavalFilter(readFileSync(file, 'utf8')) : undefined;
}
