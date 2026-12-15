import * as assert from 'assert';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { extractText, renderTopicXml, resolveTopicXml } from '../src/index';

// The first item of a conrefend range may be a content reference itself.
describe('a conrefend range that starts on a conref', () => {
  let dir: string;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dv-head-'));
    writeFileSync(
      join(dir, 'lib.dita'),
      '<topic id="lib"><title>L</title><body>' +
        '<ul><li id="first" conref="deep.dita#deep/li"/><li id="last">LAST</li></ul>\n' +
        '<ul><li id="broken" conref="deep.dita#deep/gone"/><li id="end">END</li></ul></body></topic>',
    );
    writeFileSync(join(dir, 'deep.dita'), '<topic id="deep"><title>D</title><body><ul><li id="li">FIRST</li></ul></body></topic>');
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const xml = (from: string, to: string): string =>
    `<topic id="a"><title>A</title><body><ul><li conref="lib.dita#lib/${from}" conrefend="lib.dita#lib/${to}"/></ul></body></topic>`;

  it('shows the content the first item refers to', () => {
    const html = renderTopicXml({ xml: xml('first', 'last'), docDir: dir, keyMap: new Map(), headingLevel: 1 }).html;
    assert.ok(html.includes('FIRST') && html.includes('LAST'), html);
    const tree = resolveTopicXml({ xml: xml('first', 'last'), docFile: join(dir, 'a.dita') });
    assert.ok(extractText(tree.root!).includes('FIRSTLAST'), extractText(tree.root!));
    assert.deepStrictEqual(tree.unresolved, []);
  });

  it('lists the reference of the first item when it cannot be followed', () => {
    const { unresolved } = resolveTopicXml({ xml: xml('broken', 'end'), docFile: join(dir, 'a.dita') });
    assert.deepStrictEqual(unresolved, [
      { file: join(dir, 'lib.dita'), line: 2, kind: 'conref', value: 'deep.dita#deep/gone', reason: 'notFound' },
    ]);
  });
});
