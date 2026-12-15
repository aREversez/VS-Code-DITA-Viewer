import * as assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, relative } from 'path';
import { renderTopicXml, buildKeyMapFromMap } from '../../src/index';

// A path written inside reused content (conref, conrefend, chain) is relative to the file the content was
// written in, not to the topic that reuses it.
describe('image and link paths inside content brought in from another folder', () => {
  let dir: string;

  // A 3x5 GIF: the smallest file whose natural size the renderer can read.
  const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 3, 0, 5, 0, 0, 0, 0]);

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dv-reused-paths-'));
    mkdirSync(join(dir, 'topics'));
    mkdirSync(join(dir, 'shared', 'img'), { recursive: true });
    mkdirSync(join(dir, 'shared', 'sub'));
    writeFileSync(join(dir, 'shared', 'img', 'pic.gif'), gif);
    writeFileSync(
      join(dir, 'shared', 'lib.dita'),
      '<topic id="lib"><title>L</title><body>' +
        '<note id="pic"><p><image href="img/pic.gif"/></p></note>' +
        '<note id="spaced"><p><image href="img/my%20pic.gif"/></p></note>' +
        '<note id="deepRef"><note conref="sub/deep.dita#deep/pic"/></note>' +
        '<ul id="range"><li conref="sub/deep.dita#deep/first" conrefend="sub/deep.dita#deep/last"/></ul>' +
        '<note id="ref"><p><xref href="sub/deep.dita#deep/pic"/></p></note>' +
        '<note id="refWithFragment"><p><xref href="sub/deep.dita#deep/pic">go</xref></p></note>' +
        '<note id="map"><imagemap><image href="img/pic.gif"/><area><shape>rect</shape><coords>0,0,1,1</coords><xref href="sub/deep.dita">d</xref></area></imagemap></note>' +
        '<note id="ext"><p><xref href="docs/page.html" scope="external">e</xref></p></note>' +
        '<note id="frag"><p><xref href="#lib/local">here</xref></p></note>' +
        '<note id="fragMap"><imagemap><image href="img/pic.gif"/><area><shape>rect</shape><coords>0,0,1,1</coords><xref href="#lib/local">h</xref></area></imagemap></note>' +
        '<p id="local">SAME FILE TEXT</p>' +
        '<note id="web"><p><image href="https://example.com/a.png"/> <xref href="https://example.com/x" scope="external">w</xref></p></note>' +
        '<note id="keyed"><p><image keyref="docpic"/></p></note>' +
        '<note id="keylink"><p><xref keyref="docdoc">go</xref></p></note>' +
        '<note id="keyrange"><p><xref id="kx1" keyref="docdoc">a</xref><xref id="kx2">b</xref></p></note>' +
        '<note id="keypics"><p><image id="ki1" keyref="docpic"/><image id="ki2" href="img/pic.gif"/></p></note>' +
        '</body></topic>',
    );
    // A key space with resource targets, for the keyref cases below: the keydef href is relative to
    // the map's folder, and resolveKeyHref hands the renderer a path relative to the topic's folder.
    writeFileSync(
      join(dir, 'm.ditamap'),
      '<map><keydef keys="docpic" href="shared/img/pic.gif"/><keydef keys="docdoc" href="topics/sibling.dita"/></map>',
    );
    writeFileSync(
      join(dir, 'shared', 'sub', 'deep.dita'),
      '<topic id="deep"><title>Deep title</title><body>' +
        '<note id="pic"><p><image href="deeper.gif"/></p></note>' +
        '<note id="up"><p><image href="../up.gif"/></p></note>' +
        '<ul><li id="first"><image href="first.gif"/></li><li id="last"><image href="last.gif"/></li></ul>' +
        '</body></topic>',
    );
    // A document whose own content comes back to it through another file.
    writeFileSync(
      join(dir, 'topics', 'loop.dita'),
      '<topic id="loop"><title>Loop</title><body><p id="mine">M <xref href="#loop/other">o</xref></p><p id="other">O</p>' +
        '<note conref="../shared/loopLib.dita#loopLib/back"/></body></topic>',
    );
    writeFileSync(
      join(dir, 'shared', 'loopLib.dita'),
      '<topic id="loopLib"><title>LL</title><body><note id="back" conref="../topics/loop.dita#loop/mine"/></body></topic>',
    );
    // Same folder as the topics: nothing to rebase.
    writeFileSync(
      join(dir, 'topics', 'sibling.dita'),
      '<topic id="sibling"><title>S</title><body><note id="pic"><p><image href="img/a%20b.gif"/></p></note></body></topic>',
    );
  });

  after(() => rmSync(dir, { recursive: true, force: true }));

  const render = (body: string, extra: Record<string, unknown> = {}, tail = ''): string =>
    renderTopicXml({
      xml: `<topic id="a"><title>A</title><body>${body}</body>${tail}</topic>`,
      docDir: join(dir, 'topics'),
      keyMap: new Map(),
      headingLevel: 1,
      ...extra,
    }).html;

  // What the host is asked to show: the absolute file an <img> points at.
  const requested = (body: string): string[] => {
    const seen: string[] = [];
    render(body, { toResourceUrl: (p: string) => (seen.push(p), `res:${p}`) });
    return seen;
  };

  it('reads an image of the reused file from the reused file’s folder', () => {
    assert.deepStrictEqual(requested('<note conref="../shared/lib.dita#lib/pic"/>'), [join(dir, 'shared', 'img', 'pic.gif')]);
  });

  it('follows a path that leaves the reused file’s folder', () => {
    assert.deepStrictEqual(requested('<note conref="../shared/sub/deep.dita#deep/up"/>'), [join(dir, 'shared', 'up.gif')]);
  });

  it('keeps an escaped name decodable', () => {
    assert.deepStrictEqual(requested('<note conref="../shared/lib.dita#lib/spaced"/>'), [join(dir, 'shared', 'img', 'my pic.gif')]);
  });

  it('reads an image reached through a chain from the folder of the file it is in', () => {
    assert.deepStrictEqual(requested('<note conref="../shared/lib.dita#lib/deepRef"/>'), [join(dir, 'shared', 'sub', 'deeper.gif')]);
  });

  it('reads the images of a conrefend range from the file they are in', () => {
    assert.deepStrictEqual(requested('<ul conref="../shared/lib.dita#lib/range"/>'), [
      join(dir, 'shared', 'sub', 'first.gif'),
      join(dir, 'shared', 'sub', 'last.gif'),
    ]);
  });

  it('hands asWebviewUri a path relative to the topic’s folder, so every host resolves it the same way', () => {
    const seen: string[] = [];
    render('<note conref="../shared/lib.dita#lib/pic"/>', { asWebviewUri: (h: string) => (seen.push(h), h) });
    assert.deepStrictEqual(seen, ['../shared/img/pic.gif']);
  });

  it('reserves the box from the size of the file it really is', () => {
    const html = render('<note conref="../shared/lib.dita#lib/pic"/>', { toResourceUrl: (p: string) => `res:${p}` });
    assert.ok(/width="3"/.test(html) && /height="5"/.test(html), html);
  });

  it('leaves an image of the reused file alone when it sits in the topic’s own folder', () => {
    const seen: string[] = [];
    render('<note conref="sibling.dita#sibling/pic"/>', { asWebviewUri: (h: string) => (seen.push(h), h) });
    assert.deepStrictEqual(seen, ['img/a%20b.gif']);
  });

  it('leaves an image of the topic itself alone', () => {
    const seen: string[] = [];
    render('<p><image href="img/own.gif"/></p>', { asWebviewUri: (h: string) => (seen.push(h), h) });
    assert.deepStrictEqual(seen, ['img/own.gif']);
  });

  it('leaves a web address alone', () => {
    const seen: string[] = [];
    const html = render('<note conref="../shared/lib.dita#lib/web"/>', {
      asWebviewUri: (h: string) => (seen.push(h), h),
      clickableExternalXrefs: true,
    });
    assert.deepStrictEqual(seen, ['https://example.com/a.png']);
    assert.ok(html.includes('data-dita-href="https://example.com/x"'), html);
  });

  it('opens an xref of the reused file at the file it points to', () => {
    const html = render('<note conref="../shared/lib.dita#lib/refWithFragment"/>', { clickableExternalXrefs: true });
    assert.ok(html.includes('data-dita-href="../shared/sub/deep.dita#deep/pic"'), html);
  });

  it('labels an empty xref of the reused file with the title of the file it points to', () => {
    const html = render('<note conref="../shared/lib.dita#lib/ref"/>');
    assert.ok(html.includes('Deep title'), html);
  });

  it('points a related link of the reused file at the file it names', () => {
    const lib = join(dir, 'shared', 'links.dita');
    writeFileSync(
      lib,
      '<topic id="links"><title>K</title><body/><related-links id="rl"><link href="sub/deep.dita"/></related-links></topic>',
    );
    const html = render('', {}, '<related-links conref="../shared/links.dita#links/rl"/>');
    assert.ok(html.includes('href="../shared/sub/deep.dita"'), html);
  });

  it('reads the image and the hotspots of a reused image map from the reused file’s folder', () => {
    const seen: string[] = [];
    const html = render('<note conref="../shared/lib.dita#lib/map"/>', { asWebviewUri: (h: string) => (seen.push(h), h) });
    assert.deepStrictEqual(seen, ['../shared/img/pic.gif']);
    assert.ok(html.includes('href="../shared/sub/deep.dita"'), html);
  });

  it('leaves a target outside the doc set as written', () => {
    const html = render('<note conref="../shared/lib.dita#lib/ext"/>', { clickableExternalXrefs: true });
    assert.ok(html.includes('data-dita-href="docs/page.html"'), html);
  });

  it('points a same-file fragment of the reused file at that file, not at the reusing page', () => {
    const html = render('<note conref="../shared/lib.dita#lib/frag"/>', { clickableExternalXrefs: true });
    assert.ok(html.includes('data-dita-href="../shared/lib.dita#lib/local"'), html);
    assert.ok(!/href="#lib\/local"|href="#local"/.test(html), html);
  });

  it('does the same for the hotspot of a reused image map', () => {
    const html = render('<note conref="../shared/lib.dita#lib/fragMap"/>');
    assert.ok(html.includes('href="../shared/lib.dita#lib/local"'), html);
  });

  it('keeps a same-file fragment of the topic itself as an anchor', () => {
    const html = render('<p id="mine">x</p><p><xref href="#a/mine">m</xref></p>');
    assert.ok(html.includes('href="#mine"'), html);
  });

  // A keyref-resolved href arrives relative to the topic's folder (resolveKeyHref's contract): it must
  // not be rebased again as if the source file had written it.
  it('reads the target of a keyref inside reused content from the topic’s folder, not the source file’s', () => {
    const seen: string[] = [];
    render('<note conref="../shared/lib.dita#lib/keyed"/>', {
      asWebviewUri: (h: string) => (seen.push(h), h),
      keyMap: buildKeyMapFromMap(join(dir, 'm.ditamap')),
    });
    assert.deepStrictEqual(seen, ['../shared/img/pic.gif']);
  });

  it('points a keyref link inside reused content at the topic-folder path of the key’s target', () => {
    const html = render('<note conref="../shared/lib.dita#lib/keylink"/>', {
      clickableExternalXrefs: true,
      keyMap: buildKeyMapFromMap(join(dir, 'm.ditamap')),
    });
    assert.ok(html.includes('data-dita-href="sibling.dita"'), html);
  });

  // A conrefend range's first member resolves its keyref exactly as a single-target conref does.
  it('resolves a keyref carried onto a range’s first member', () => {
    const html = render(
      '<xref conref="../shared/lib.dita#lib/kx1" conrefend="../shared/lib.dita#lib/kx2">go</xref>',
      { clickableExternalXrefs: true, keyMap: buildKeyMapFromMap(join(dir, 'm.ditamap')) },
    );
    assert.ok(html.includes('data-dita-href="sibling.dita"'), html);
  });

  it('reads a keyref target on a range’s first member from the topic’s folder, like the authored href beside it', () => {
    const seen: string[] = [];
    render('<ph conref="../shared/lib.dita#lib/ki1" conrefend="../shared/lib.dita#lib/ki2"/>', {
      asWebviewUri: (h: string) => (seen.push(h), h),
      keyMap: buildKeyMapFromMap(join(dir, 'm.ditamap')),
    });
    assert.deepStrictEqual(seen, ['../shared/img/pic.gif', '../shared/img/pic.gif']);
  });

  // The copy that came back is the document's own content, so its fragment stays an anchor of the page.
  const renderLoop = (docFile: string): string =>
    renderTopicXml({
      xml: readFileSync(join(dir, 'topics', 'loop.dita'), 'utf8'),
      docDir: join(dir, 'topics'),
      docFile,
      keyMap: new Map(),
      headingLevel: 1,
      clickableExternalXrefs: true,
    }).html;

  it('keeps a same-file fragment of content that loops back to the topic itself as an anchor', () => {
    const html = renderLoop(join(dir, 'topics', 'loop.dita'));
    assert.strictEqual(html.match(/href="#other"/g)?.length, 2, html);
    assert.ok(!html.includes('loop.dita#'), html);
  });

  it('recognises the topic itself when the host gives docFile as a relative path', () => {
    const html = renderLoop(relative(process.cwd(), join(dir, 'topics', 'loop.dita')));
    assert.strictEqual(html.match(/href="#other"/g)?.length, 2, html);
  });
});
