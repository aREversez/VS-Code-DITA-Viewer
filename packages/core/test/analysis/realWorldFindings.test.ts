import * as assert from 'assert';
import { resolve } from 'path';
import { nodePlatform } from '../../src/node/nodePlatform';
import { crawlMaps } from '../../src/analysis/mapCrawl';
import { runChecks } from '../../src/analysis/checks/mapChecks';
import { DEFAULT_COMPLETENESS_OPTIONS } from '../../src/analysis/checks/checkTypes';
import type { AnalysisHost } from '../../src/analysis/host';
import { parseDitavalFilter } from '../../src/index';

const P = (p: string) => resolve('/proj', p);

function makeHost(files: Record<string, string>): AnalysisHost {
  const abs = new Map(Object.entries(files).map(([k, v]) => [P(k), v]));
  return {
    path: nodePlatform.path,
    readFile: async (p) => {
      const v = abs.get(p);
      if (v === undefined) throw new Error('ENOENT');
      return v;
    },
    exists: async (p) => abs.has(p),
  };
}

const topic = (id: string, body = '') => `<?xml version="1.0"?><topic id="${id}"><title>T</title><body>${body}</body></topic>`;
const map = (body: string) => `<map>${body}</map>`;

async function check(files: Record<string, string>, ditaval?: string) {
  const host = makeHost(files);
  const crawl = await crawlMaps([P('root.ditamap')], host, ditaval ? { filter: parseDitavalFilter(ditaval) } : {});
  return runChecks(crawl, { ...DEFAULT_COMPLETENESS_OPTIONS, ditavalFiles: ditaval ? [P('x.ditaval')] : [] }, { host });
}

const of = (issues: Array<{ category: string; message: string }>, category: string) => issues.filter((i) => i.category === category);

describe('link to a key whose target is outside the project', () => {
  for (const attrs of [
    'href="https://example.com/a" scope="external" format="html"',
    'href="mailto:a@example.com" scope="external" format="email"',
  ]) {
    it(`is not a key without a target: ${attrs}`, async () => {
      const issues = await check({
        'root.ditamap': map(`<keydef keys="ext" ${attrs}/><topicref href="t.dita"/>`),
        't.dita': topic('t', '<p><xref keyref="ext"/></p>'),
      });
      assert.deepStrictEqual(of(issues, 'link-key-without-target'), []);
    });
  }

  it('still reports a key that only holds text', async () => {
    const issues = await check({
      'root.ditamap': map('<keydef keys="txt"/><topicref href="t.dita"/>'),
      't.dita': topic('t', '<p><xref keyref="txt"/></p>'),
    });
    assert.strictEqual(of(issues, 'link-key-without-target').length, 1);
  });
});

describe('content references that form a loop', () => {
  const run = (body: string, other?: string) => check({
    'root.ditamap': map('<topicref href="a.dita"/>' + (other ? '<topicref href="b.dita"/>' : '')),
    'a.dita': topic('a', body),
    ...(other ? { 'b.dita': topic('b', other) } : {}),
  });

  it('reports a loop of two elements once', async () => {
    const issues = await run('<p id="x" conref="#a/y"/><p id="y" conref="#a/x"/>');
    assert.strictEqual(of(issues, 'recursive-reference').length, 1);
  });

  it('reports a loop across two files and an element that names itself', async () => {
    const across = await run('<p id="x" conref="b.dita#b/y"/>', '<p id="y" conref="a.dita#a/x"/>');
    assert.strictEqual(of(across, 'recursive-reference').length, 1);
    const self = await run('<p id="x" conref="#a/x"/>');
    assert.strictEqual(of(self, 'recursive-reference').length, 1);
  });

  it('accepts a chain that ends, also when two elements lead into it', async () => {
    const issues = await run('<p id="x" conref="#a/z"/><p id="y" conref="#a/z"/><p id="z" conref="#a/end"/><p id="end"/>');
    assert.deepStrictEqual(of(issues, 'recursive-reference'), []);
  });
});

describe('link to a topic that the DITAVAL removes from every map', () => {
  const files = {
    'root.ditamap': map('<topicref href="a.dita"/><topichead platform="win"><topicref href="w.dita"/></topichead>'),
    'a.dita': topic('a', '<p><xref href="w.dita"/><xref href="loose.dita"/></p>'),
    'w.dita': topic('w'),
    'loose.dita': topic('loose'),
  };

  it('says that the filter removed it, and keeps the other message for a topic no map lists', async () => {
    const messages = of(await check(files, '<val><prop att="platform" val="win" action="exclude"/></val>'), 'unreferenced-link').map((i) => i.message);
    assert.deepStrictEqual(messages, [
      'Link target is removed from the maps by the profiling filters: w.dita',
      'Link target is not referenced in any map: loose.dita',
    ]);
  });
});

describe('conrefend on a content reference made with a key (DITA 1.3, the conrefend attribute)', () => {
  const run = async (attrs: string) => of(await check({
    'root.ditamap': map('<keydef keys="lib" href="lib.dita"/><topicref href="t.dita"/>'),
    'lib.dita': topic('l', '<p id="a"/><p id="b"/>'),
    't.dita': topic('t', `<p ${attrs}/>`),
  }), 'invalid-conref-form');

  it('accepts conkeyref with conrefend', async () => {
    assert.deepStrictEqual(await run('conkeyref="lib/a" conrefend="lib.dita#l/b"'), []);
  });

  it('still reports a conrefend with neither conref nor conkeyref', async () => {
    assert.strictEqual((await run('conrefend="lib.dita#l/b"')).length, 1);
  });
});
