import assert from 'node:assert/strict';
import { analysisHostFromFileSystem } from '../../src/analysis/host';
import { parseDitavalFilter, DitavalFilter } from '../../src/analysis/ditaval';
import { crawlMaps, CrawlOptions } from '../../src/analysis/mapCrawl';
import { runChecks } from '../../src/analysis/checks/mapChecks';
import { DEFAULT_COMPLETENESS_OPTIONS, Issue } from '../../src/analysis/checks/checkTypes';
import { createEngine } from '../../src/engine';
import { createMemoryFileSystem, MemoryFileContent } from '../../src/memoryFileSystem';
import { posixPath } from '../../src/posixPath';

const map = (...refs: string[]): string =>
  `<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd"><map id="m"><title>Guide</title>${refs.join('')}</map>`;
const topic = (id: string, body = ''): string =>
  `<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic id="${id}"><title>${id}</title><body>${body}</body></topic>`;

const ROOT = '/ws/root.ditamap';

async function check(
  files: Record<string, string>,
  options: { ditaval?: string; roots?: string[]; crawl?: CrawlOptions } = {},
): Promise<Issue[]> {
  const all: Record<string, MemoryFileContent> = { [ROOT]: map('<topicref href="a.dita"/>') };
  for (const [name, content] of Object.entries(files)) all[`/ws/${name}`] = content;
  const platform = { fs: createMemoryFileSystem(all), path: posixPath };
  const host = analysisHostFromFileSystem(platform);
  const engine = createEngine(platform);
  const filter: DitavalFilter | undefined = options.ditaval === undefined ? undefined : parseDitavalFilter(options.ditaval);
  const crawl = await crawlMaps(
    (options.roots ?? [ROOT]).map((r) => (r.startsWith('/') ? r : `/ws/${r}`)),
    host,
    { ...options.crawl, filter },
  );
  return runChecks(crawl, { ...DEFAULT_COMPLETENESS_OPTIONS, checkNonDita: true }, {
    host,
    conrefCycles: {
      filter,
      buildKeyMap: (m, f) => engine.buildKeyMapFromMap(m, { filter: f }),
      resolveTopic: (input) => engine.resolveTopicXml(input),
    },
  });
}

const cycles = (issues: Issue[]): Issue[] => issues.filter((i) => i.category === 'conref-cycle');
const brief = (issues: Issue[]): string[] =>
  issues.map((i) => `${i.file.replace('/ws/', '')}:${i.line} ${i.severity} ${i.category}`);

describe('content reference cycles', () => {
  it('reports a loop of two elements once per reference, and not as a recursive-reference', async () => {
    const issues = await check({
      'a.dita': topic('a', '\n<p id="x" conref="#a/y"/>\n<p id="y" conref="#a/x"/>'),
    });
    assert.deepStrictEqual(brief(cycles(issues)), ['a.dita:2 error conref-cycle', 'a.dita:3 error conref-cycle']);
    assert.deepStrictEqual(issues.filter((i) => i.category === 'recursive-reference'), []);
  });

  it('reports a loop across two files and an element that names itself', async () => {
    const across = await check({
      'root.ditamap': map('<topicref href="a.dita"/><topicref href="b.dita"/>'),
      'a.dita': topic('a', '\n<p id="x" conref="b.dita#b/y"/>'),
      'b.dita': topic('b', '\n<p id="y" conref="a.dita#a/x"/>'),
    });
    assert.deepStrictEqual(brief(cycles(across)), ['a.dita:2 error conref-cycle', 'b.dita:2 error conref-cycle']);
    assert.strictEqual(cycles(across)[0].message, 'Content reference closes a cycle: b.dita#b/y');

    const self = await check({ 'a.dita': topic('a', '<p id="x" conref="#a/x"/>') });
    assert.strictEqual(cycles(self).length, 1);
  });

  it('accepts a chain that ends, also when two elements lead into it', async () => {
    const issues = await check({
      'a.dita': topic('a', '<p id="x" conref="#a/z"/><p id="y" conref="#a/z"/><p id="z" conref="#a/end"/><p id="end"/>'),
    });
    assert.deepStrictEqual(cycles(issues), []);
  });

  it('follows conkeyref through the publication key map', async () => {
    const issues = await check({
      'root.ditamap': map(
        '<keydef keys="ka" href="a.dita"/>',
        '<keydef keys="kb" href="b.dita"/>',
        '<topicref href="a.dita"/>',
        '<topicref href="b.dita"/>',
      ),
      'a.dita': topic('a', '\n<p id="pa" conkeyref="kb/pb"/>'),
      'b.dita': topic('b', '\n<p id="pb" conkeyref="ka/pa"/>'),
    });
    assert.deepStrictEqual(brief(cycles(issues)), ['a.dita:2 error conref-cycle', 'b.dita:2 error conref-cycle']);
  });

  it('leaves out a loop inside content the DITAVAL excludes', async () => {
    const issues = await check({
      'root.ditamap': map('<topicref href="a.dita"/><topicref href="b.dita"/>'),
      'a.dita': topic('a', '\n<p id="pa" audience="internal" conref="b.dita#b/pb"/>'),
      'b.dita': topic('b', '\n<p id="pb" audience="internal" conref="a.dita#a/pa"/>'),
    }, { ditaval: '<val><prop action="exclude" att="audience" val="internal"/></val>' });
    assert.deepStrictEqual(cycles(issues), []);
  });

  it('judges a shared topic separately for each publication', async () => {
    const files = {
      'looping.ditamap': map(
        '<keydef keys="ka" href="a.dita"/>',
        '<keydef keys="kb" href="b.dita"/>',
        '<topicref href="a.dita"/>',
        '<topicref href="b.dita"/>',
      ),
      'plain.ditamap': map(
        '<keydef keys="ka" href="b.dita"/>',
        '<keydef keys="kb" href="a.dita"/>',
        '<topicref href="a.dita"/>',
        '<topicref href="b.dita"/>',
      ),
      'a.dita': topic('a', '<p id="pa" conkeyref="kb/pb"/>'),
      'b.dita': topic('b', '<p id="pb" conkeyref="ka/pa"/>'),
    };
    const loop = await check(files, { roots: ['looping.ditamap'] });
    assert.deepStrictEqual(brief(cycles(loop)), ['a.dita:1 error conref-cycle', 'b.dita:1 error conref-cycle']);
    const plain = await check(files, { roots: ['plain.ditamap'] });
    assert.deepStrictEqual(cycles(plain), []);
    const both = await check(files, { roots: ['looping.ditamap', 'plain.ditamap'] });
    assert.deepStrictEqual(brief(cycles(both)), ['a.dita:1 error conref-cycle', 'b.dita:1 error conref-cycle']);
  });
});
