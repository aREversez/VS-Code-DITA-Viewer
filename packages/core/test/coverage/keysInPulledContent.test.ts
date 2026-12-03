// Probe behind the COVERAGE.md row "Keys inside content pulled in by conref" (the fix-and-optimize
// plan's F3). The CHANGELOG (1.0.9) says a key inside content that a conref or conkeyref pulls in "is
// still not covered"; the README says such a keyref, on the pulled-in element or on anything below it,
// "is resolved in the key space of the document that does the pulling". Both cannot be true. Each case
// pulls an element that carries a key reference into a topic and asks what the preview shows.

import * as assert from 'assert';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildKeySpace } from '../../src/editor/keySpace';
import { clearTopicRenderCache, renderTopicToHtml } from '../../src/editor/topicRender';

const read = (p: string, enc: 'utf-8') => readFileSync(p, enc);

describe('coverage probes: keys inside content pulled in by conref / conkeyref', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'coverage-pulled-keys-'));
    clearTopicRenderCache();
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (name: string, text: string): string => {
    const p = join(root, name);
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, text);
    return p;
  };

  /** Keys: a keyword, a link target with link text, an image, and `lib` (a conkeyref target). */
  const MAP_KEYS =
    '<keydef keys="brand"><topicmeta><keywords><keyword>ACME</keyword></keywords></topicmeta></keydef>' +
    '<keydef keys="lnk" href="other.dita"><topicmeta><linktext>LinkText</linktext></topicmeta></keydef>' +
    '<keydef keys="pic" href="images/pic.png"/>' +
    '<keydef keys="lib" href="lib.dita"/>';

  /** The content that gets pulled in: every key form, on the element itself and below it. */
  const LIB =
    '<topic id="lib"><title>L</title><body>' +
    '<p id="below">Hello <keyword keyref="brand"/>!</p>' +
    '<p id="selfp"><ph id="self" keyref="brand"/></p>' +
    '<p id="xr">See <xref keyref="lnk"/></p>' +
    '<p id="im"><image keyref="pic"/></p>' +
    '<p id="undef">Gone <xref keyref="nosuchkey"/></p>' +
    '<p id="cjk">打开<keyword keyref="brand"/>软件</p>' +
    '<p id="hop">via <ph conref="lib.dita#lib/below"/></p>' +
    '</body></topic>';

  const FILES: Record<string, string> = {
    'lib.dita': LIB,
    'other.dita': '<topic id="o"><title>OTitle</title></topic>',
    'images/pic.png': 'not really a png',
  };

  /** The body of a topic rendered through a map that defines MAP_KEYS, without the data-* bookkeeping attributes. */
  function body(topicBody: string): string {
    for (const [name, text] of Object.entries(FILES)) write(name, text);
    const topic = write('t.dita', `<?xml version="1.0"?><topic id="t"><title>T</title><body>${topicBody}</body></topic>`);
    const map = write('a.ditamap', `<?xml version="1.0"?><map>${MAP_KEYS}<topicref href="t.dita"/></map>`);
    const space = buildKeySpace(map, [], read);
    const r = renderTopicToHtml({
      filePath: topic,
      keyMap: space.keys,
      asWebviewUri: (p) => p,
      headingLevel: 1,
      clickableExternalXrefs: true,
    });
    assert.ok(!r.error, r.error);
    return (r.html.split('class="body">')[1] ?? r.html).replace(/ data-[a-z-]+="[^"]*"/g, '');
  }

  const text = (html: string): string => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

  for (const via of ['conref', 'conkeyref'] as const) {
    const pull = (id: string): string => (via === 'conref' ? `conref="lib.dita#lib/${id}"` : `conkeyref="lib/${id}"`);

    describe(`pulled in by ${via}`, () => {
      it('a keyref on a descendant of the pulled-in element resolves', () => {
        const html = body(`<p ${pull('below')}/>`);
        assert.strictEqual(text(html), 'Hello ACME!', html);
      });

      it('a keyref on the pulled-in element itself resolves', () => {
        const html = body(`<p><ph ${pull('self')}/></p>`);
        assert.strictEqual(text(html), 'ACME', html);
      });

      it('an xref keyref below the pulled-in element becomes a real link with the key\'s link text', () => {
        const html = body(`<p ${pull('xr')}/>`);
        assert.match(html, /<a [^>]*class="xref">LinkText<\/a>/, html);
      });

      it('an image keyref below the pulled-in element gives the image its src', () => {
        const html = body(`<p ${pull('im')}/>`);
        assert.match(html, /<img src="images\/pic\.png"/, html);
      });

      // The marker is the xref's own: an undefined key on an xref is a visible, titled placeholder.
      it('an undefined key on an xref in the pulled-in content is marked unresolved, as when written directly', () => {
        const html = body(`<p ${pull('undef')}/>`);
        assert.match(html, /unresolved-keyref/, html);
        assert.strictEqual(html, body('<p>Gone <xref keyref="nosuchkey"/></p>'));
      });

      // The README's claim: the key space is that of the document that pulls the content in. A second map
      // lists the source topic and defines the same key differently; it must play no part. A pin, not a
      // kill test: the renderer has one key map per render, so nothing short of a new design could make
      // pulled content follow the source's map, and this case would fail if one did.
      it('keys are those of the document that pulls the content in, not of another map that lists its source', () => {
        write(
          'b.ditamap',
          '<map><keydef keys="brand"><topicmeta><keywords><keyword>OTHERCO</keyword></keywords></topicmeta></keydef><topicref href="lib.dita"/></map>',
        );
        assert.strictEqual(text(body(`<p ${pull('below')}/>`)), 'Hello ACME!');
      });

      it('every key form renders the same pulled in as written directly', () => {
        const direct: Record<string, string> = {
          below: '<p>Hello <keyword keyref="brand"/>!</p>',
          xr: '<p>See <xref keyref="lnk"/></p>',
          im: '<p><image keyref="pic"/></p>',
        };
        for (const [id, written] of Object.entries(direct)) assert.strictEqual(body(`<p ${pull(id)}/>`), body(written), id);
      });

      // CHANGELOG 1.0.9: a space is inserted where a Chinese character touches a Latin key value. Whether the
      // boundary is written directly or arrives through a reference makes no difference in the preview.
      it('CJK spacing around a key value is the same pulled in as written directly', () => {
        const written = body('<p>打开<keyword keyref="brand"/>软件</p>');
        assert.match(text(written), /打开 ACME 软件/, 'baseline: the directly written boundary is spaced');
        assert.strictEqual(body(`<p ${pull('cjk')}/>`), written);
      });

      it('a conref chain (pulled content that itself pulls content with a keyref) resolves the key at the end', () => {
        const html = body(`<p ${pull('hop')}/>`);
        assert.strictEqual(text(html), 'via Hello ACME!', html);
      });
    });
  }
});
