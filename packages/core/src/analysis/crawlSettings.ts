// What a crawl was run with, for code that reads its files again later. Kept beside the result and not on it:
// the result is plain data, and `crawlMaps` must not reach the runtime.

import type { DitavalFilter } from './ditaval';
import type { CrawlResult } from './mapCrawlTypes';

export interface CrawlSettings {
  caseSensitive: boolean;
  filter: DitavalFilter | undefined;
}

export const crawlSettings = new WeakMap<CrawlResult, CrawlSettings>();
