import * as assert from 'assert';
import { buildKeyMapFromMap } from '../src/keyMapForDocument';
import { resolveTopicXml } from '../src/resolveTopic';
import type { ResolvedNode } from '../src/resolveTopic';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';
import { renderTopicXml } from '../src/editor/topicRender';
import { analysisHostFromFileSystem } from '../src/analysis/host';
import { crawlMaps } from '../src/analysis/mapCrawl';
import { conrefCycleIssues } from '../src/analysis/checks/conrefCycles';
import { files, topic } from './helpers/refFixture';

const platform = { fs: createMemoryFileSystem(files), path: posixPath };
const inRuntime = <T>(run: () => T): T => withRuntime(createRuntime(platform), run);
const doc = (body: string) => topic('u', body);
const text = (n: ResolvedNode): string => (n.type === 'text' ? n.text ?? '' : n.children.map(text).join(''));
const all = (n: ResolvedNode): ResolvedNode[] => [n, ...n.children.flatMap(all)];

function resolve(xml: string, docFile = '/p/u.dita') {
  return inRuntime(() => resolveTopicXml({ xml, docFile, keyMap: buildKeyMapFromMap('/p/m.ditamap') }));
}
const items = (r: ReturnType<typeof resolve>) => all(r.root!).filter((n) => n.tagName === 'li').map((n) => text(n).trim());
const html = (xml: string) =>
  inRuntime(() => renderTopicXml({ xml, docDir: '/p', keyMap: buildKeyMapFromMap('/p/m.ditamap'), headingLevel: 1 }).html)
    .replace(/ data-[\w-]+="[^"]*"/g, '')
    .replace(/<[^>]+>/g, '|');
const words = (s: string) => s.split('|').map((w) => w.trim()).filter(Boolean);

describe('conkeyref with conrefend', () => {
  // DITA 1.3, @conrefend: the key's target stands in for the file and topic part of @conrefend.
  for (const end of ['lib.dita#l/e', '#l/e']) {
    it(`pulls the whole range (conrefend="${end}")`, () => {
      const xml = doc(`<ul><li conkeyref="lib/s" conrefend="${end}"/></ul>`);
      assert.deepStrictEqual(items(resolve(xml)), ['one', 'two', 'three']);
      assert.deepStrictEqual(words(html(xml)).slice(1), ['one', 'two', 'three']);
    });
  }
});

describe('a loop through a conrefend range', () => {
  it('is a cycle when a later member references the element that pulls the range', () => {
    const r = resolve(files['/p/a.dita'], '/p/a.dita');
    // As for any cycle, the first target's own content is shown: the pulling element is empty.
    assert.deepStrictEqual(items(r), ['first', '', 'last']);
    // Listed at the element whose range closes the loop, as for any other cycle.
    assert.deepStrictEqual(r.unresolved.map((u) => [u.file, u.reason]), [['/p/a.dita', 'cycle']]);
    assert.deepStrictEqual(words(html(files['/p/a.dita'])).slice(1), ['first', 'last']);
  });

  it('is reported by Check for Completeness', async () => {
    const host = analysisHostFromFileSystem(platform);
    const crawl = await crawlMaps(['/p/loop.ditamap'], host);
    const issues = await inRuntime(() =>
      conrefCycleIssues(crawl, host, { buildKeyMap: () => new Map(), resolveTopic: (i) => inRuntime(() => resolveTopicXml(i)) }),
    );
    assert.deepStrictEqual(issues.map((i) => [i.category, i.file]), [['conref-cycle', '/p/a.dita']]);
  });

  it('is a cycle through an element nested in a member', () => {
    const r = resolve(doc('<ul><li conref="deep.dita#d/s" conrefend="deep.dita#d/e"/></ul>'));
    assert.deepStrictEqual(r.unresolved.map((u) => u.reason), ['cycle']);
  });
});
