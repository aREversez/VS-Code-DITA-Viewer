import * as assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { renderTopicXml } from '../src/index';

// A reference written inside reused content is read from the file it is written in, not from the topic that
// reuses that content.
describe('references inside content brought in from another folder', () => {
  let dir: string;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dv-nested-'));
    mkdirSync(join(dir, 'topics'));
    mkdirSync(join(dir, 'shared', 'sub'), { recursive: true });
    writeFileSync(
      join(dir, 'shared', 'lib.dita'),
      '<topic id="lib"><title>L</title><body>' +
        '<note id="relative"><p conref="sub/deep.dita#deep/one"/></note>' +
        '<note id="sameFile"><p conref="#lib/local"/></note>' +
        '<ul id="range"><li conref="sub/deep.dita#deep/first" conrefend="sub/deep.dita#deep/last"/></ul>' +
        '<note id="broken"><p conref="sub/deep.dita#deep/gone"/></note>' +
        '<p id="local">SAME FILE TEXT</p>' +
        '<note id="twice"><note conref="sub/deep.dita#deep/again"/></note>' +
        '</body></topic>',
    );
    writeFileSync(
      join(dir, 'shared', 'sub', 'deep.dita'),
      '<topic id="deep"><title>D</title><body><p id="one">NESTED TEXT</p>' +
        '<ul><li id="first">FIRST ITEM</li><li id="last">LAST ITEM</li></ul>' +
        '<note id="again"><p conref="sub/deep.dita#deep/again"/></note></body></topic>',
    );
    mkdirSync(join(dir, 'shared', 'sub', 'sub'));
    writeFileSync(
      join(dir, 'shared', 'sub', 'sub', 'deep.dita'),
      '<topic id="deep"><title>D</title><body><p id="again">THIRD LEVEL</p></body></topic>',
    );
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const render = (element: string): string =>
    renderTopicXml({
      xml: `<topic id="a"><title>A</title><body>${element}</body></topic>`,
      docDir: join(dir, 'topics'),
      keyMap: new Map(),
      headingLevel: 1,
      refErrors: true,
    }).html;

  it('follows a relative path from the folder of the reused file', () => {
    assert.ok(render('<note conref="../shared/lib.dita#lib/relative"/>').includes('NESTED TEXT'));
  });

  it('reads a same-file fragment in the reused file', () => {
    assert.ok(render('<note conref="../shared/lib.dita#lib/sameFile"/>').includes('SAME FILE TEXT'));
  });

  it('follows a conrefend range written in the reused file', () => {
    const html = render('<ul conref="../shared/lib.dita#lib/range"/>');
    assert.ok(html.includes('FIRST ITEM') && html.includes('LAST ITEM'), html);
  });

  it('does not take the same relative path in another folder for a loop', () => {
    assert.ok(render('<note conref="../shared/lib.dita#lib/twice"/>').includes('THIRD LEVEL'));
  });

  it('says what is wrong as seen from the reused file', () => {
    const html = render('<note conref="../shared/lib.dita#lib/broken"/>');
    assert.ok(html.includes('ref-error'), html);
    assert.ok(html.includes('target ID does not exist'), html);
  });
});
