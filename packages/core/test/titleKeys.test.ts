import * as assert from 'assert';
import { buildKeyMapFromMap } from '../src/keyMapForDocument';
import type { ResolvedNode } from '../src/resolveTopic';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';
import { renderTopicXml } from '../src/editor/topicRender';
import { analysisHostFromFileSystem } from '../src/analysis/host';
import { crawlMaps } from '../src/analysis/mapCrawl';
import { makeCrawlTitleResolver } from '../src/analysis/crawlTitles';
import { files, topic } from './helpers/refFixture';

const platform = { fs: createMemoryFileSystem(files), path: posixPath };
const inRuntime = <T>(run: () => T): T => withRuntime(createRuntime(platform), run);
const doc = (body: string) => topic('u', body);
const text = (n: ResolvedNode): string => (n.type === 'text' ? n.text ?? '' : n.children.map(text).join(''));
const html = (xml: string) =>
  inRuntime(() => renderTopicXml({ xml, docDir: '/p', keyMap: buildKeyMapFromMap('/p/m.ditamap'), headingLevel: 1 }).html)
    .replace(/ data-[\w-]+="[^"]*"/g, '')
    .replace(/<[^>]+>/g, '|');
const words = (s: string) => s.split('|').map((w) => w.trim()).filter(Boolean);

describe('titles with keys', () => {
  it('keeps them in cross-reference link text', () => {
    assert.ok(html(doc('<p><xref href="v.dita"/></p>')).includes('About Acme Gee Term'), html(doc('<p><xref href="v.dita"/></p>')));
  });

  it('keeps them in link text to an element of the same topic', () => {
    const xml = doc('<p><xref href="#u/sec"/></p><section id="sec"><title>Use <keyword keyref="prod"/></title></section>');
    assert.ok(words(html(xml)).includes('Use Acme'), html(xml));
  });

  it('takes the glossterm as the title of a glossary entry', async () => {
    assert.ok(html(doc('<p><xref href="g.dita"/></p>')).includes('Gee Term'), html(doc('<p><xref href="g.dita"/></p>')));
    const crawl = await crawlMaps(['/p/m.ditamap'], analysisHostFromFileSystem(platform));
    assert.strictEqual(inRuntime(() => makeCrawlTitleResolver(crawl)('/p/g.dita')), 'Gee Term');
  });
});
