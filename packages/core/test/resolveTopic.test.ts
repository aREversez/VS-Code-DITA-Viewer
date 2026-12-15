import * as assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildKeyMapFromMap, extractText, pruneExcluded, parseDitaval, renderTopicXml, resolveTopicXml } from '../src/index';
import type { ResolvedNode, ResolvedTopic } from '../src/index';

describe('resolveTopicXml', () => {
  let dir: string;
  let topic: string;
  let lib: string;
  let keyMap: Map<string, string>;

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dv-resolve-'));
    mkdirSync(join(dir, 'topics'));
    mkdirSync(join(dir, 'shared'));
    topic = join(dir, 'topics', 'a.dita');
    lib = join(dir, 'shared', 'lib.dita');
    writeFileSync(
      lib,
      '<topic id="lib"><title>L</title><body>\n' +
        '<note id="warn">Unplug the <keyword keyref="product"/>.</note>\n' +
        '<ul><li id="one">One</li>\n<li id="two">Two</li></ul>\n' +
        '<p id="loop" conref="#lib/loop"/>\n' +
        '<p id="dead" conref="#lib/nothing"/>\n' +
        '<note id="pic"><p><image keyref="target"/></p></note>\n' +
        '</body></topic>\n',
    );
    writeFileSync(
      join(dir, 'm.ditamap'),
      '<map><keydef keys="product"><topicmeta><keywords><keyword>Viewer</keyword></keywords></topicmeta></keydef>' +
        '<keydef keys="target" href="shared/lib.dita"/><keydef keys="empty"/></map>',
    );
    keyMap = buildKeyMapFromMap(join(dir, 'm.ditamap'));
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const resolveBody = (body: string): ResolvedTopic =>
    resolveTopicXml({ xml: `<topic id="a"><title>A</title><body>\n${body}\n</body></topic>`, docFile: topic, keyMap });

  const all = (node: ResolvedNode): ResolvedNode[] => [node, ...node.children.flatMap(all)];
  const elements = (result: ResolvedTopic, tag: string): ResolvedNode[] => all(result.root!).filter((n) => n.tagName === tag);

  it('fills in a key and says which key gave the text', () => {
    const result = resolveBody('<p>Open <keyword keyref="product"/> now</p>');
    const [keyword] = elements(result, 'keyword');
    assert.strictEqual(extractText(keyword), 'Viewer');
    assert.strictEqual(keyword.children[0].fromKey, 'product');
    assert.strictEqual(keyword.file, topic);
    assert.strictEqual(keyword.reusedAt, undefined);
    assert.deepStrictEqual(result.unresolved, []);
  });

  it('keeps reused content at its own file and line, and says where it was brought in', () => {
    const result = resolveBody('<note conref="../shared/lib.dita#lib/warn"/>');
    const [note] = elements(result, 'note');
    assert.strictEqual(extractText(note), 'Unplug the Viewer.');
    // The element is the one written in the topic; its content is the library's.
    assert.strictEqual(note.file, topic);
    assert.strictEqual(note.reusedAt, undefined);
    for (const child of note.children) {
      assert.strictEqual(child.file, lib);
      assert.strictEqual(child.reusedAt!.startLine, 1);
    }
    assert.strictEqual(note.children[0].sourceRange.startLine, 1);
    assert.deepStrictEqual(result.files.sort(), [lib, topic].sort());
  });

  it('brings in a conrefend range, each item at its own line', () => {
    const result = resolveBody('<ul><li conref="../shared/lib.dita#lib/one" conrefend="../shared/lib.dita#lib/two"/></ul>');
    const items = elements(result, 'li');
    assert.deepStrictEqual(items.map((li) => extractText(li)), ['One', 'Two']);
    assert.strictEqual(items[1].file, lib);
    assert.strictEqual(items[1].sourceRange.startLine, 3);
    assert.strictEqual(items[1].reusedAt!.startLine, 1);
  });

  it('follows a conkeyref', () => {
    const [note] = elements(resolveBody('<note conkeyref="target/warn"/>'), 'note');
    assert.strictEqual(extractText(note), 'Unplug the Viewer.');
  });

  it('lists what it could not fill in', () => {
    const result = resolveBody(
      '<p conref="../shared/lib.dita#lib/gone"/>\n<p><ph keyref="nope"/><ph keyref="target"/></p>\n<p conref="../shared/lib.dita#lib/loop"/>',
    );
    assert.deepStrictEqual(result.unresolved, [
      { file: topic, line: 2, kind: 'conref', value: '../shared/lib.dita#lib/gone', reason: 'notFound' },
      { file: topic, line: 3, kind: 'keyref', value: 'nope', reason: 'undefinedKey' },
      { file: topic, line: 3, kind: 'keyref', value: 'target', reason: 'noText' },
      { file: lib, line: 5, kind: 'conref', value: '#lib/loop', reason: 'cycle' },
    ]);
  });

  it('says where a chain of references stops', () => {
    const result = resolveBody('<p conref="../shared/lib.dita#lib/dead"/>');
    assert.deepStrictEqual(result.unresolved, [{ file: lib, line: 6, kind: 'conref', value: '#lib/nothing', reason: 'notFound' }]);
  });

  it('keeps an element that has its own content, whatever its keyref says', () => {
    const result = resolveBody('<p><ph keyref="nope">mine</ph></p>');
    assert.strictEqual(extractText(elements(result, 'ph')[0]), 'mine');
    assert.deepStrictEqual(result.unresolved, []);
  });

  it('lists an image whose keyref names no key, and not one whose key supplies the picture', () => {
    const result = resolveBody('<p><image keyref="nope"/><image keyref="target"/></p>');
    assert.deepStrictEqual(result.unresolved, [
      { file: topic, line: 2, kind: 'keyref', value: 'nope', reason: 'undefinedKey' },
    ]);
  });

  it('lists an image whose key is defined but supplies neither picture nor alt', () => {
    const result = resolveBody('<p><image keyref="empty"/></p>');
    assert.deepStrictEqual(result.unresolved, [
      { file: topic, line: 2, kind: 'keyref', value: 'empty', reason: 'noText' },
    ]);
  });

  // An authored @href still renders when the key supplies nothing, so there is no gap to list.
  it('leaves an image or a link with its own href alone when its keyref names no key', () => {
    const result = resolveBody(
      '<p><image href=\"pic.gif\" keyref=\"nope\"/><xref href=\"a.dita\" keyref=\"nope\"/><link href=\"b.dita\" keyref=\"nope\"/></p>',
    );
    assert.deepStrictEqual(result.unresolved, []);
  });

  it('leaves an image with its own href alone when its key is defined but empty', () => {
    const result = resolveBody('<p><image href=\"pic.gif\" keyref=\"empty\"/></p>');
    assert.deepStrictEqual(result.unresolved, []);
  });

  it('still lists an element whose href is no help: a ph has no target to fall back on', () => {
    const result = resolveBody('<p><ph href=\"x.dita\" keyref=\"nope\"/></p>');
    assert.deepStrictEqual(result.unresolved, [
      { file: topic, line: 2, kind: 'keyref', value: 'nope', reason: 'undefinedKey' },
    ]);
  });

  it('leaves an image with its own alt alone when its keyref names no key', () => {
    const result = resolveBody('<p><image keyref="nope"><alt>mine</alt></image></p>');
    assert.deepStrictEqual(result.unresolved, []);
  });

  // The contract ResolvedNode.attributes documents: a keyref-supplied href is relative to the resolved
  // topic's folder (the value the preview hands the host), while `file` names where the node is written.
  it('keeps a keyref-supplied href relative to the resolved topic, and says where the image is written', () => {
    const result = resolveBody('<note conref="../shared/lib.dita#lib/pic"/>');
    const image = all(result.root!).find((n) => n.tagName === 'image')!;
    assert.strictEqual(image.file, lib);
    assert.strictEqual(image.attributes!.href, '../shared/lib.dita');
    assert.strictEqual(image.reusedAt!.startLine, 1);
  });

  it('can be filtered with pruneExcluded', () => {
    const result = resolveBody('<p audience="admin">secret</p><p>open</p>');
    pruneExcluded(result.root!, { ditaval: parseDitaval('<val><prop att="audience" val="admin" action="exclude"/></val>') });
    assert.deepStrictEqual(elements(result, 'p').map((p) => extractText(p)), ['open']);
  });

  it('says what the preview says for reused and keyed content', () => {
    const xml = '<topic id="a"><title>A</title><body><note conref="../shared/lib.dita#lib/warn"/></body></topic>';
    const html = renderTopicXml({ xml, docDir: join(dir, 'topics'), keyMap, headingLevel: 1 }).html;
    const shown = html.replace(/<span class="note__label[^>]*>[^<]*<\/span>/, '').replace(/<[^>]*>/g, '');
    const read = extractText(resolveTopicXml({ xml, docFile: topic, keyMap }).root!);
    assert.strictEqual(shown.replace(/\s+/g, ''), read.replace(/\s+/g, ''));
  });

  it('reports a topic that does not parse', () => {
    const result = resolveTopicXml({ xml: '<topic>', docFile: topic });
    assert.strictEqual(result.root, undefined);
    assert.ok(result.error);
  });
});
