// Checks on the files themselves: a `@longdescref` target that is not there, and a file whose bytes are not
// UTF-8. Both read what the crawl recorded (the longdescref entries and the files whose text held U+FFFD), so
// they stay pure over a crawl result; the byte test is the host's `isUtf8`, since core never touches Node's fs.

import { decodeHrefPart } from '../../editor/refResolvers';
import { msg } from '../mapCheckMessages';
import type { CrawlResult } from '../mapCrawlTypes';
import type { CheckEnv, Issue } from './checkTypes';

const LOCAL_ABSOLUTE = /^([a-zA-Z]:[\\/]|\\\\|\/)/;
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * `@longdescref` values of the files the crawl read whose target is not there, reported as a missing resource.
 * The crawl leaves out the content the run's DITAVAL excludes, as it does for every other reference.
 */
export async function longdescrefIssues(crawl: CrawlResult, env: CheckEnv): Promise<Array<Omit<Issue, 'message'>>> {
  const out: Array<Omit<Issue, 'message'>> = [];
  for (const ref of crawl.longdescRefs) {
    if (env.host.cancelled?.()) break;
    const value = ref.value;
    if (!value || ref.scope === 'external' || ref.scope === 'peer') continue;
    if (value.includes('&') || LOCAL_ABSOLUTE.test(value) || URL_SCHEME.test(value)) continue;
    const hash = value.indexOf('#');
    const filePart = hash < 0 ? value : value.slice(0, hash);
    if (filePart === '') continue;
    const decoded = decodeHrefPart(filePart);
    if (!decoded) continue;
    const target = env.host.path.resolve(env.host.path.dirname(ref.file), decoded);
    if (await env.host.exists(target)) continue;
    out.push({
      category: 'missing-resource', severity: 'error', file: ref.file, line: ref.line,
      msg: msg('ref.missingResource', value),
    });
  }
  return out;
}

/**
 * A file whose text as read held U+FFFD and whose bytes the host reports are not valid UTF-8. A host without
 * `isUtf8` reports none: a valid UTF-8 file may contain the replacement character itself.
 */
export async function encodingIssues(crawl: CrawlResult, env: CheckEnv): Promise<Array<Omit<Issue, 'message'>>> {
  const out: Array<Omit<Issue, 'message'>> = [];
  if (!env.host.isUtf8) return out;
  for (const file of crawl.encodingSuspects) {
    if (env.host.cancelled?.()) break;
    let ok: boolean | undefined;
    try {
      ok = await env.host.isUtf8(file);
    } catch {
      ok = undefined;
    }
    if (ok === false) {
      out.push({
        category: 'non-utf8-file', severity: 'warning', file, line: 1,
        msg: msg('file.notUtf8'),
      });
    }
  }
  return out;
}
