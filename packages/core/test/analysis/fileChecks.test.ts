import assert from 'node:assert/strict';
import { analysisHostFromFileSystem } from '../../src/analysis/host';
import { parseDitavalFilter, DitavalFilter } from '../../src/analysis/ditaval';
import { crawlMaps } from '../../src/analysis/mapCrawl';
import { runChecks } from '../../src/analysis/checks/mapChecks';
import { DEFAULT_COMPLETENESS_OPTIONS, Issue } from '../../src/analysis/checks/checkTypes';
import { createMemoryFileSystem, MemoryFileContent } from '../../src/memoryFileSystem';
import { createEngine } from '../../src/engine';
import { posixPath } from '../../src/posixPath';

const map = (...refs: string[]): string =>
  `<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd"><map id="m"><title>Guide</title>${refs.join('')}</map>`;
const topic = (id: string, body = ''): string =>
  `<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic id="${id}"><title>${id}</title><body>\n${body}\n</body></topic>`;

const ROOT = '/ws/root.ditamap';

async function check(
  files: Record<string, MemoryFileContent>,
  options: { ditaval?: string; options?: Partial<typeof DEFAULT_COMPLETENESS_OPTIONS>; noIsUtf8?: boolean } = {},
): Promise<Issue[]> {
  const all: Record<string, MemoryFileContent> = { [ROOT]: map('<topicref href="a.dita"/>') };
  for (const [name, content] of Object.entries(files)) all[`/ws/${name}`] = content;
  const platform = { fs: createMemoryFileSystem(all), path: posixPath };
  const base = analysisHostFromFileSystem(platform);
  const host = options.noIsUtf8 ? { ...base, isUtf8: undefined } : base;
  const engine = createEngine(platform);
  const filter: DitavalFilter | undefined = options.ditaval === undefined ? undefined : parseDitavalFilter(options.ditaval);
  const crawl = await crawlMaps([ROOT], host, { filter });
  return runChecks(
    crawl,
    { ...DEFAULT_COMPLETENESS_OPTIONS, checkNonDita: true, ...options.options },
    {
      host,
      conrefCycles: {
        filter,
        buildKeyMap: (m, f) => engine.buildKeyMapFromMap(m, { filter: f }),
        resolveTopic: (input) => engine.resolveTopicXml(input),
      },
    },
  );
}

const brief = (issues: Issue[]): string[] =>
  issues.map((i) => `${i.file.replace('/ws/', '')}:${i.line} ${i.severity} ${i.category} ${i.message}`);

describe('longdescref targets', () => {
  it('reports a missing resource named by @longdescref or <longdescref href>', async () => {
    const issues = await check({
      'a.dita': topic('a', '<image href="a.png" longdescref="missing.txt"/><image href="a.png" longdescref="present.txt"/><longdescref href="also-missing.txt"/>'),
      'a.png': 'x',
      'present.txt': 'present',
    });
    assert.deepStrictEqual(
      issues.filter((i) => i.category === 'missing-resource').map((i) => `${i.file.replace('/ws/', '')}:${i.line} ${i.message}`),
      [
        'a.dita:2 Referenced resource not found: missing.txt',
        'a.dita:2 Referenced resource not found: also-missing.txt',
      ],
    );
  });

  it('leaves out a longdescref in content the DITAVAL excludes, and external values', async () => {
    const issues = await check(
      {
        'a.dita': topic(
          'a',
          '<p audience="internal"><image href="a.png" longdescref="hidden.txt"/></p>' +
            '<image href="a.png" longdescref="https://example.com/x"/><image href="a.png" longdescref="/abs.txt"/>',
        ),
        'a.png': 'x',
      },
      { ditaval: '<val><prop action="exclude" att="audience" val="internal"/></val>' },
    );
    assert.deepStrictEqual(issues.filter((i) => i.category === 'missing-resource'), []);
  });
});

describe('conkeyref element addresses', () => {
  it('resolves an element in the root topic of a key with no fragment', async () => {
    const issues = await check({
      'root.ditamap': map('<keydef keys="lib" href="lib.dita"/><topicref href="a.dita"/>'),
      'a.dita': topic('a', '<p conkeyref="lib/gone"/><p conkeyref="lib/there"/>'),
      'lib.dita': topic('lib', '<p id="there">x</p>'),
    });
    assert.deepStrictEqual(
      issues.filter((i) => i.category === 'invalid-id-reference').map((i) => `${i.file.replace('/ws/', '')}:${i.line} ${i.message}`),
      ['a.dita:2 Referenced ID path "lib/gone" not found'],
    );
  });

  it('accepts the key/topic/element spelling and leaves out an element the filter drops', async () => {
    const issues = await check({
      'root.ditamap': map('<keydef keys="lib" href="lib.dita"/><topicref href="a.dita"/>'),
      'a.dita': topic('a', '<p conkeyref="lib/nested/inner"/><p conkeyref="lib/hidden"/>'),
      'lib.dita':
        '<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic id="lib"><title>lib</title><body>' +
        '<p id="there">x</p><topic id="nested"><title>n</title><body><p id="inner">y</p></body></topic>' +
        '<p id="hidden" audience="internal">z</p></body></topic>',
    }, { ditaval: '<val><prop action="exclude" att="audience" val="internal"/></val>' });
    assert.deepStrictEqual(issues.filter((i) => i.category === 'invalid-id-reference'), []);
  });
});

describe('files that are not UTF-8', () => {
  const gbkTopic = (): Uint8Array => {
    const head = Buffer.from('<?xml version="1.0" encoding="GBK"?>\n<topic id="a"><title>');
    const tail = Buffer.from('</title><body><p>x</p></body></topic>\n');
    return new Uint8Array(Buffer.concat([head, Buffer.from([0xd6, 0xd0, 0xce, 0xc4]), tail]));
  };

  it('reports a GBK topic as a warning on line 1', async () => {
    const issues = await check({ 'a.dita': gbkTopic() });
    assert.deepStrictEqual(
      issues.filter((i) => i.category === 'non-utf8-file').map((i) => `${i.file.replace('/ws/', '')}:${i.line} ${i.severity}`),
      ['a.dita:1 warning'],
    );
  });

  it('does not report U+FFFD written as UTF-8, and reports nothing without a host byte test', async () => {
    const valid = await check({ 'a.dita': topic('a', '<p>x \uFFFD y</p>') });
    assert.deepStrictEqual(valid.filter((i) => i.category === 'non-utf8-file'), []);
    const blind = await check({ 'a.dita': gbkTopic() }, { noIsUtf8: true });
    assert.deepStrictEqual(blind.filter((i) => i.category === 'non-utf8-file'), []);
  });
});

describe('content reference loops without checkNonDita', () => {
  it('still reports a loop when checkNonDita is off', async () => {
    const issues = await check(
      {
        'a.dita': topic('a', '<p id="pa" conref="b.dita#b/pb"/>'),
        'b.dita': topic('b', '<p id="pb" conref="a.dita#a/pa"/>'),
        'root.ditamap': map('<topicref href="a.dita"/><topicref href="b.dita"/>'),
      },
      { options: { checkNonDita: false } },
    );
    assert.strictEqual(issues.filter((i) => i.category === 'conref-cycle').length, 2, brief(issues).join('\n'));
  });
});
