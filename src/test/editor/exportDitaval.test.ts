import * as assert from 'assert';
import Module = require('module');
import * as esbuild from 'esbuild';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

// Export as HTML ships a file, so what a .ditaval excludes must not be in it at
// all -- hidden is not enough. Runs the REAL exportHtml.ts, with vscode stubbed,
// as reverseSyncWiring.test.ts does.
type Loader = (request: string, ...rest: unknown[]) => unknown;
type ExportModule = typeof import('../../editor/exportHtml');
interface Item { label: string; choice: string }

const topic = (id: string, body: string, attrs = '') =>
  `<topic id="${id}"${attrs}><title>T-${id}</title><body>${body}</body></topic>`;

const FILES: Record<string, string> = {
  'm.ditamap':
    '<map><title><ph keyref="product"/> manual</title>' +
    '<keydef keys="product" audience="admin"><topicmeta><keywords><keyword>SECRET-key</keyword></keywords></topicmeta></keydef>' +
    '<keydef keys="product" audience="user"><topicmeta><keywords><keyword>Portal</keyword></keywords></topicmeta></keydef>' +
    '<keydef keys="edition"><topicmeta><keywords><keyword audience="admin">SECRET-edition</keyword><keyword>Basic</keyword></keywords></topicmeta></keydef>' +
    '<keydef keys="lib" href="lib.dita"/>' +
    '<topicref href="a.dita"/>' +
    '<topicref href="b.dita" audience="admin"/>' +
    '<topicref href="c.dita"/>' +
    '</map>',
  'a.dita': topic('a',
    '<p>Welcome to <ph keyref="product"/>, <ph keyref="edition"/>.</p>' +
    '<p audience="admin">SECRET-paragraph</p>' +
    '<p conref="lib.dita#lib/own"/>' +
    '<p conref="lib.dita#lib/nested"/>' +
    '<p conkeyref="lib/nested"/>' +
    '<p conref="lib.dita#lib/kept"/>' +
    '<p>See <xref href="c.dita"/>.</p>'),
  'b.dita': topic('b', '<p>SECRET-topicref</p>'),
  'c.dita': topic('c', '<p>SECRET-root</p>', ' audience="admin"'),
  'lib.dita': topic('lib',
    '<p id="own" audience="admin">SECRET-own</p>' +
    '<section audience="admin"><p id="nested">SECRET-nested</p></section>' +
    '<p id="kept">Shared text</p>'),
  'admin.ditaval': '<val><prop att="audience" val="admin" action="exclude"/></val>',
  'broken.ditaval': '<val><prop',
};

describe('Export as HTML with a DITAVAL', function () {
  this.timeout(60000);
  let dir: string;
  const at = (name: string) => join(dir, name);
  const uriOf = (fsPath: string) => ({ scheme: 'file', fsPath, path: fsPath, toString: () => `file://${fsPath}` });

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'export-ditaval-'));
    for (const [name, text] of Object.entries(FILES)) writeFileSync(at(name), text);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  /** Exports `source`; `pick` answers the filter prompt. */
  async function run(
    source: string,
    opts: { panel?: string; pick: (items: Item[]) => Item | undefined; dialog?: string },
  ): Promise<{ html?: string; offered: string[]; errors: string[] }> {
    const out = at('entry.cjs');
    await esbuild.build({
      entryPoints: [resolve(__dirname, '..', '..', '..', 'src/editor/exportHtml.ts')],
      outfile: out, bundle: true, format: 'cjs', platform: 'node', external: ['vscode'], logLevel: 'silent',
    });
    const target = at('out.html');
    rmSync(target, { force: true });
    const offered: string[] = [];
    const errors: string[] = [];
    const folder = { uri: uriOf(dir), name: 'tmp', index: 0 };
    // Anything not modelled here answers with another stub.
    const anything = (): unknown => new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : anything()),
      apply: () => anything(),
      construct: () => anything() as object,
    });
    const own = {
      __esModule: true,
      Uri: { file: uriOf },
      l10n: { t: (m: string, ...args: unknown[]) => m.replace(/\{(\d)\}/g, (_x, i) => String(args[Number(i)])) },
      env: { language: 'en' },
      workspace: { workspaceFolders: [folder], getWorkspaceFolder: () => folder, textDocuments: [], getConfiguration: () => ({ get: (_k: string, d?: unknown) => d }) },
      window: {
        showQuickPick: async (items: Item[]) => {
          offered.push(...items.map((i) => i.choice));
          return opts.pick(items);
        },
        showOpenDialog: async () => (opts.dialog ? [uriOf(at(opts.dialog))] : undefined),
        showSaveDialog: async () => uriOf(target),
        showErrorMessage: (m: string) => { errors.push(m); },
        showInformationMessage: async () => undefined,
      },
    };
    const stub = Object.setPrototypeOf(own, new Proxy(Object.create(null) as object, {
      get: (_t, prop) => (typeof prop === 'symbol' ? undefined : anything()),
    })) as object;
    const loader = Module as unknown as { _load: Loader };
    const realLoad = loader._load;
    loader._load = (request: string, ...rest: unknown[]) => (request === 'vscode' ? stub : realLoad.call(Module, request, ...rest));
    try {
      // Keyed by the real path, which differs from `out` where tmpdir() is a symlink (macOS).
      delete require.cache[require.resolve(out)];
      const mod = require(out) as ExportModule;
      const data: Record<string, unknown> = opts.panel
        ? { 'ditaViewer.ditavalByUri': { [uriOf(at(source)).toString()]: at(opts.panel) } }
        : {};
      const context = {
        extensionPath: resolve(__dirname, '..', '..', '..'),
        globalState: { get: (k: string, d?: unknown) => (k in data ? data[k] : d), update: async () => undefined },
      };
      await mod.exportFsPathToHtml(context as unknown as Parameters<ExportModule['exportFsPathToHtml']>[0], at(source));
    } finally {
      loader._load = realLoad;
    }
    // The stylesheet is inlined; only the content matters here.
    const html = existsSync(target) ? readFileSync(target, 'utf8').replace(/<style>[\s\S]*?<\/style>/, '') : undefined;
    return { html, offered, errors };
  }

  const first = (items: Item[]) => items[0];
  const choose = (choice: string) => (items: Item[]) => items.find((i) => i.choice === choice);

  it('offers the panel\'s file first, and leaves out everything it excludes from a map', async () => {
    const { html, offered, errors } = await run('m.ditamap', { panel: 'admin.ditaval', pick: first });
    assert.deepStrictEqual(errors, []);
    assert.deepStrictEqual(offered, ['panel', 'choose', 'none']);
    assert.deepStrictEqual(html!.match(/SECRET-[a-z]+/g), null);
    assert.ok(!html!.includes('T-b') && !html!.includes('T-c'), 'no heading or link text of an excluded topic');
    assert.ok(html!.includes('Portal manual') && html!.includes('Basic') && html!.includes('Shared text'));
  });

  it('filters a single topic with a file chosen at export time', async () => {
    const { html, offered } = await run('a.dita', { pick: choose('choose'), dialog: 'admin.ditaval' });
    assert.deepStrictEqual(offered, ['none', 'choose']);
    assert.deepStrictEqual(html!.match(/SECRET-[a-z]+/g), null);
    assert.ok(html!.includes('Portal') && html!.includes('Shared text'));
  });

  it('keeps everything when the reader picks no filter', async () => {
    const { html } = await run('m.ditamap', { panel: 'admin.ditaval', pick: choose('none') });
    for (const text of ['SECRET-key', 'SECRET-paragraph', 'SECRET-nested', 'SECRET-topicref', 'SECRET-root']) {
      assert.ok(html!.includes(text), text);
    }
  });

  it('writes nothing when the prompt or the file dialog is dismissed', async () => {
    assert.strictEqual((await run('a.dita', { pick: () => undefined })).html, undefined);
    assert.strictEqual((await run('a.dita', { pick: choose('choose') })).html, undefined);
  });

  it('refuses rather than exporting unfiltered when the file cannot be applied', async () => {
    for (const panel of ['broken.ditaval', 'gone.ditaval']) {
      const { html, errors } = await run('a.dita', { panel, pick: first });
      assert.strictEqual(html, undefined, panel);
      assert.strictEqual(errors.length, 1, panel);
    }
  });

  it('says so when the file excludes the whole topic', async () => {
    const { html, errors } = await run('c.dita', { panel: 'admin.ditaval', pick: first });
    assert.strictEqual(html, undefined);
    assert.strictEqual(errors.length, 1);
  });
});
