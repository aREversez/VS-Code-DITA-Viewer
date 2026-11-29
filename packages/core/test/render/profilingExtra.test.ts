import * as assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { renderBookXml } from '../../src/bookRender';
import { clearTopicRenderCache, renderTopicCached, renderTopicXml } from '../../src/editor/topicRender';
import { isExcluded, parseDitaval, profileValuesOfKeys } from '../../src/profiling';
import { renderSiteXml } from '../../src/siteRender';

// Step 8b-2. An element that writes a props specialization as its own attribute
// (region="emea") is stamped with data-profile-keys and a chip when the render is
// told the name, so the webview's Filter panel and a DITAVAL can see it. The name
// comes from the DITAVAL (ditavalProfileAttrs); without it nothing changes.

const TOPIC = '<topic id="t"><title>T</title><body><p region="emea">m1</p><p region="apac">m2</p><p audience="a" region="emea apac">m3</p><p>m4</p></body></topic>';
const render = (extra?: readonly string[]): string =>
  renderTopicXml({ xml: TOPIC, docDir: __dirname, keyMap: new Map(), asWebviewUri: (p) => p, headingLevel: 1, extraProfilingAttrs: extra }).html;
const keysOf = (html: string): string[] => [...html.matchAll(/data-profile-keys="([^"]*)"/g)].map((m) => m[1]);

describe('profiling stamps for a directly-written specialization', () => {
  it('stamps and labels the named attribute on the element that writes it', () => {
    const html = render(['region']);
    assert.deepStrictEqual(keysOf(html), ['region:emea', 'region:apac', 'audience:a,region:emea,region:apac']);
    assert.match(html, /profiling-chip">Region <span class="profiling-chip__value">\[emea\]/);
  });

  it('leaves the element as it was when the name is not given', () => {
    assert.deepStrictEqual(keysOf(render()), ['audience:a']);
    assert.deepStrictEqual(keysOf(render([])), ['audience:a']);
    assert.deepStrictEqual(keysOf(render(['lang'])), ['audience:a']);
  });

  it('does not stamp a name twice when it is one of the ten', () => {
    assert.deepStrictEqual(keysOf(render(['audience'])), ['audience:a']);
  });

  it('what the stamps say agrees with the filter that named the attribute', () => {
    const ditaval = parseDitaval('<val><prop att="region" val="emea" action="exclude"/></val>');
    const hidden = keysOf(render(['region'])).map((k) => isExcluded(profileValuesOfKeys(k, ['region']), { ditaval }));
    assert.deepStrictEqual(hidden, [true, false, false]);
  });
});

describe('profiling stamps through the topic render cache', () => {
  let root: string;
  let file: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'profiling-extra-'));
    file = join(root, 't.dita');
    writeFileSync(file, TOPIC);
    clearTopicRenderCache();
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const keyMap = new Map<string, string>();
  const cached = (extra?: readonly string[]): string[] =>
    keysOf(renderTopicCached({ filePath: file, keyMap, asWebviewUri: (p) => p, headingLevel: 1, extraProfilingAttrs: extra }).html);

  it('never serves a render stamped for one filter to a render made for another', () => {
    assert.deepStrictEqual(cached(), ['audience:a']);
    assert.strictEqual(cached(['region']).length, 3, 'the preview with the DITAVAL loaded is not the cached plain one');
    assert.deepStrictEqual(cached(), ['audience:a'], 'and the plain one is still served afterwards');
    assert.strictEqual(cached(['region']).length, 3);
  });

  it('treats the same names in another order as the same render', () => {
    const html = (extra: readonly string[]): string => renderTopicCached({ filePath: file, keyMap, asWebviewUri: (p) => p, headingLevel: 1, extraProfilingAttrs: extra }).html;
    const a = html(['region', 'lang']);
    assert.strictEqual(html(['lang', 'region']), a);
  });
});

describe('book and site views stamp the names their filter adds', () => {
  let dir: string;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'profiling-extra-map-'));
    mkdirSync(join(dir, 'topics'));
    writeFileSync(join(dir, 'topics', 'one.dita'), TOPIC);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));
  const xml = '<map><title>Guide</title><topicref href="topics/one.dita"/></map>';
  const filter = { ditaval: parseDitaval('<val><prop att="region" val="emea" action="exclude"/></val>') };

  it('book view', () => {
    assert.deepStrictEqual(keysOf(renderBookXml({ xml, docDir: dir }).html), ['audience:a']);
    assert.deepStrictEqual(keysOf(renderBookXml({ xml, docDir: dir, filter }).html), ['region:emea', 'region:apac', 'audience:a,region:emea,region:apac']);
  });

  it('site view', () => {
    const page = (f?: typeof filter): string[] => keysOf(renderSiteXml({ xml, docDir: dir, filter: f }).html);
    assert.deepStrictEqual(page(), ['audience:a']);
    assert.deepStrictEqual(page(filter), ['region:emea', 'region:apac', 'audience:a,region:emea,region:apac']);
  });
});
