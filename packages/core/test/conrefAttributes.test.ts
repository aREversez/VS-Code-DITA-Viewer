import * as assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildKeyMapFromMap, renderTopicXml, resolveTopicXml } from '../src/index';
import type { ResolvedNode } from '../src/index';

// DITA 1.3: the resolved element has the target's attributes except @id; the referencing element's own win.
describe('attributes of a conref target of the same type', () => {
  let dir: string;
  let keyMap: Map<string, string>;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dv-attrs-'));
    mkdirSync(join(dir, 'topics'));
    mkdirSync(join(dir, 'shared'));
    writeFileSync(
      join(dir, 'shared', 'lib.dita'),
      '<topic id="lib"><title>L</title><body>' +
        '<p><image id="img" href="pic.png" width="40"/><xref id="x" href="other.dita"/></p>' +
        '<note id="warn" type="warning" audience="admin">Careful.</note>' +
        '<p><image id="keyed" href="pic.png" keyref="logo"/></p>' +
        '</body></topic>',
    );
    writeFileSync(join(dir, 'shared', 'other.dita'), '<topic id="o"><title>Other Title</title></topic>');
    writeFileSync(join(dir, 'm.ditamap'), '<map><keydef keys="logo" href="logo.png" format="png"/></map>');
    keyMap = buildKeyMapFromMap(join(dir, 'm.ditamap'));
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const xml = (body: string): string => `<topic id="a"><title>A</title><body>${body}</body></topic>`;
  const render = (body: string, keys = new Map<string, string>()): string =>
    renderTopicXml({ xml: xml(body), docDir: join(dir, 'topics'), keyMap: keys, headingLevel: 1, toResourceUrl: (p) => p }).html;
  const found = (body: string, tag: string): ResolvedNode => {
    const find = (n: ResolvedNode): ResolvedNode | undefined => (n.tagName === tag ? n : n.children.map(find).find(Boolean));
    return find(resolveTopicXml({ xml: xml(body), docFile: join(dir, 'topics', 'a.dita') }).root!)!;
  };

  it("shows the target's image, read from the target's folder", () => {
    const html = render('<p><image conref="../shared/lib.dita#lib/img"/></p>');
    assert.ok(html.includes(`src="${join(dir, 'shared', 'pic.png')}"`), html);
    assert.deepStrictEqual(found('<p><image conref="../shared/lib.dita#lib/img"/></p>', 'image').attributes, {
      href: '../shared/pic.png',
      width: '40',
    });
  });

  it("links to the target's href and labels the link with that topic's title", () => {
    const html = render('<p><xref conref="../shared/lib.dita#lib/x"/></p>');
    assert.ok(html.includes('Other Title'), html);
  });

  it('keeps what the referencing element says, and leaves out the id', () => {
    const note = found('<note conref="../shared/lib.dita#lib/warn" type="caution"/>', 'note');
    assert.deepStrictEqual(note.attributes, { type: 'caution', audience: 'admin' });
  });

  it("takes the target's value where the reference says -dita-use-conref-target", () => {
    const note = found('<note conref="../shared/lib.dita#lib/warn" type="-dita-use-conref-target"/>', 'note');
    assert.strictEqual(note.attributes!.type, 'warning');
  });

  it('keeps what a reference in the middle of a chain says, over the end of the chain', () => {
    writeFileSync(
      join(dir, 'topics', 'mid.dita'),
      '<topic id="mid"><title>M</title><body>' +
        '<note id="warn" conref="../shared/lib.dita#lib/warn" audience="novice"/>' +
        '<p><image id="img" conref="../shared/lib.dita#lib/img" width="99"/></p></body></topic>',
    );
    assert.deepStrictEqual(found('<note conref="mid.dita#mid/warn"/>', 'note').attributes, { type: 'warning', audience: 'novice' });
    assert.deepStrictEqual(found('<p><image conref="mid.dita#mid/img"/></p>', 'image').attributes, {
      href: '../shared/pic.png',
      width: '99',
    });
  });

  it('reads an href written in the middle of a chain from that file', () => {
    mkdirSync(join(dir, 'middle'));
    writeFileSync(
      join(dir, 'middle', 'mid.dita'),
      '<topic id="mid"><title>M</title><body><p><image id="img" conref="../shared/lib.dita#lib/img" href="mine.png"/></p></body></topic>',
    );
    const html = render('<p><image conref="../middle/mid.dita#mid/img"/></p>');
    assert.ok(html.includes(`src="${join(dir, 'middle', 'mine.png')}"`), html);
  });

  it("lets a key that names a resource win over the target's href", () => {
    const html = render('<p><image conref="../shared/lib.dita#lib/keyed"/></p>', keyMap);
    assert.ok(html.includes(`src="${join(dir, 'logo.png')}"`), html);
  });

  it("falls back to the target's href when the key is not defined", () => {
    const html = render('<p><image conref="../shared/lib.dita#lib/keyed"/></p>');
    assert.ok(html.includes(`src="${join(dir, 'shared', 'pic.png')}"`), html);
  });
});
