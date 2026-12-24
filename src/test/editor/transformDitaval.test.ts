import * as assert from 'assert';
import Module = require('module');
import * as esbuild from 'esbuild';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { discoverTemplates } from '../../editor/siteTemplates';

// DITA-OT filters the pages it writes by the .ditaval. The navigation and
// titles added around them are built from the source map, so they have to be
// filtered by the same file. Runs the REAL injection code of
// transformCommand.ts over a stand-in for DITA-OT's output, with vscode stubbed.
type Loader = (request: string, ...rest: unknown[]) => unknown;

const ROOT = resolve(__dirname, '..', '..', '..');
const FEATURES = { navToolbar: true, sidebar: true, onPageToc: false, copyCode: false, backToTop: false, darkMode: false };

const topic = (id: string, title: string, attrs = '') =>
  `<topic id="${id}"${attrs}><title>${title}</title><body><p>x</p></body></topic>`;

const FILES: Record<string, string> = {
  'm.ditamap':
    '<map><title><ph audience="admin">SECRET-maptitle</ph></title>' +
    '<keydef keys="product" audience="admin"><topicmeta><keywords><keyword>SECRET-key</keyword></keywords></topicmeta></keydef>' +
    '<keydef keys="product" audience="user"><topicmeta><keywords><keyword>Portal</keyword></keywords></topicmeta></keydef>' +
    '<topicref href="a.dita"/>' +
    '<topicref href="b.dita" audience="admin"><topicmeta><navtitle>SECRET-navtitle</navtitle></topicmeta></topicref>' +
    '<topicref href="c.dita"><topicmeta><navtitle>SECRET-rootnav</navtitle></topicmeta><topicref href="child.dita"/></topicref>' +
    '<topichead><topicmeta><navtitle>Group <ph audience="admin">SECRET-head</ph></navtitle></topicmeta><topicref href="d.dita"/></topichead>' +
    '</map>',
  'a.dita': topic('a', 'About <ph keyref="product"/><ph audience="admin">SECRET-title</ph>'),
  'b.dita': topic('b', 'SECRET-b'),
  'c.dita': topic('c', 'SECRET-c', ' audience="admin"'),
  'child.dita': topic('child', 'Child page'),
  'd.dita': topic('d', 'Last page'),
  'admin.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>',
  'broken.ditaval': '<val><prop',
};

describe('DITA-OT site enhancements with a DITAVAL', function () {
  this.timeout(60000);
  let dir: string;
  let inject: {
    injectSiteChrome: (...args: unknown[]) => Promise<void>;
    injectTemplateChrome: (...args: unknown[]) => Promise<void>;
  };
  const at = (name: string) => join(dir, name);
  const uriOf = (fsPath: string) => ({ scheme: 'file', fsPath, path: fsPath, toString: () => `file://${fsPath}` });
  const template = discoverTemplates([{ dir: join(ROOT, 'media', 'templates'), builtin: true }]).templates[0];
  const loader = Module as unknown as { _load: Loader };
  const realLoad = loader._load;

  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'transform-ditaval-'));
    for (const [name, text] of Object.entries(FILES)) writeFileSync(at(name), text);
    const out = at('entry.cjs');
    await esbuild.build({
      entryPoints: [join(ROOT, 'src', 'transformCommand.ts')],
      outfile: out, bundle: true, format: 'cjs', platform: 'node', external: ['vscode'], logLevel: 'silent',
    });
    const anything = (): unknown => new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : anything()),
      apply: () => anything(),
      construct: () => anything() as object,
    });
    const folder = { uri: uriOf(dir), name: 'tmp', index: 0 };
    const own = {
      __esModule: true,
      Uri: { file: uriOf },
      l10n: { t: (m: string) => m },
      env: { language: 'en' },
      workspace: { workspaceFolders: [folder], getWorkspaceFolder: () => folder, textDocuments: [] },
    };
    const stub = Object.setPrototypeOf(own, new Proxy(Object.create(null) as object, {
      get: (_t, prop) => (typeof prop === 'symbol' ? undefined : anything()),
    })) as object;
    loader._load = (request: string, ...rest: unknown[]) => (request === 'vscode' ? stub : realLoad.call(Module, request, ...rest));
    inject = require(out) as typeof inject;
  });
  after(() => {
    loader._load = realLoad;
    rmSync(dir, { recursive: true, force: true });
  });

  /** A fresh stand-in for DITA-OT's output; its pages carry no source text. */
  function site(name: string): string {
    const out = at(name);
    mkdirSync(out);
    for (const page of ['index', 'a', 'child', 'd']) {
      writeFileSync(join(out, `${page}.html`), '<!DOCTYPE html><html><head><title>p</title></head><body><main role="main"><p>x</p></main></body></html>');
    }
    return out;
  }

  /** Everything written into the site, the copied template folder aside. */
  function written(out: string): string {
    return readdirSync(out)
      .filter((f) => !statSync(join(out, f)).isDirectory() && !f.endsWith('.css'))
      .map((f) => readFileSync(join(out, f), 'utf8'))
      .join('\n');
  }

  it('leaves excluded titles, key text and pages out of a template site', async () => {
    const out = site('template');
    await inject.injectTemplateChrome(ROOT, at('m.ditamap'), out, template, FEATURES, at('admin.ditaval'));
    const all = written(out);
    assert.deepStrictEqual(all.match(/SECRET-[a-z]+/g), null);
    assert.ok(!all.includes('b.html') && !all.includes('c.html'), 'no link to a page DITA-OT leaves out');
    for (const kept of ['About Portal', 'Child page', 'Group', 'Last page']) assert.ok(all.includes(kept), kept);
  });

  it('leaves them out of the plain site enhancements', async () => {
    const out = site('plain');
    await inject.injectSiteChrome(ROOT, at('m.ditamap'), out, FEATURES, at('admin.ditaval'));
    const all = written(out);
    assert.deepStrictEqual(all.match(/SECRET-[a-z]+/g), null);
    assert.ok(all.includes('child.html') && all.includes('d.html'));
  });

  it('adds nothing when the file cannot be applied', async () => {
    const plain = site('broken-plain');
    await assert.rejects(inject.injectSiteChrome(ROOT, at('m.ditamap'), plain, FEATURES, at('broken.ditaval')));
    const templated = site('broken-template');
    await assert.rejects(inject.injectTemplateChrome(ROOT, at('m.ditamap'), templated, template, FEATURES, at('broken.ditaval')));
    assert.ok(!written(plain).includes('b.html') && !written(templated).includes('b.html'));
  });

  it('keeps every entry without a filter', async () => {
    const out = site('unfiltered');
    await inject.injectSiteChrome(ROOT, at('m.ditamap'), out, FEATURES, undefined);
    const all = written(out);
    for (const text of ['b.html', 'c.html', 'SECRET-navtitle', 'SECRET-rootnav']) assert.ok(all.includes(text), text);
  });
});
