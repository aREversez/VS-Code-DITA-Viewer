import * as assert from 'assert';
import * as esbuild from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import Module = require('module');
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { MSG_NAV_CONTEXT, MSG_OPEN_CONREF_TARGET, MSG_OPEN_TOPIC_SOURCE, MSG_SET_ACTIVE_SITE_PAGE, MSG_SET_REVERSE_SYNC, MSG_SWITCH_SITE_PAGE } from '../../editor/mapMessages';
import { FOLLOW_ECHO_MS, REVERSE_SYNC_KEY } from '../../editor/reverseSync';

// "Preview follows source" as wired: the real MapViewerProvider, bundled with
// vscode replaced by a fake that has just enough of a window to open one map
// panel, switch the active text editor and hold an editor open half way. The
// e2e suite reads only the page the panel stores, so it cannot see the echo
// guard, the switch being persisted or the webview's message handler.

type Msg = { type: string; [key: string]: unknown };
type Editor = { document: { uri: { scheme: string; fsPath: string } } };
interface Open { path: string; finish(): void }

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Past the 150 ms debounce. */
const SETTLE_MS = 300;

const uriOf = (fsPath: string) => ({ scheme: 'file', fsPath, path: fsPath, toString: () => `file://${fsPath}` });

function fakeVscode(workspaceRoot?: string) {
  const workspaceFolders = workspaceRoot ? [{ uri: uriOf(workspaceRoot), name: 'tmp', index: 0 }] : undefined;
  const world = {
    editorListeners: [] as Array<(e: Editor | undefined) => void>,
    activeTextEditor: undefined as Editor | undefined,
    opens: [] as Open[],
    commands: [] as unknown[][],
  };
  const disposable = { dispose: () => undefined };
  // Anything not modelled below answers with another stub.
  const anything = (): unknown => new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : anything()),
    apply: () => anything(),
    construct: () => anything() as object,
  });
  const withFallback = (own: object): unknown => new Proxy(own, {
    get: (t, prop) => (prop in t || typeof prop === 'symbol' || prop === 'then' ? (t as Record<string | symbol, unknown>)[prop] : anything()),
  });
  const api: Record<string, unknown> = {
    __esModule: true,
    Uri: withFallback({ file: uriOf, joinPath: (base: { fsPath: string }, ...p: string[]) => uriOf(join(base.fsPath, ...p)) }),
    l10n: { t: (m: string) => m },
    env: withFallback({ language: 'en' }),
    ViewColumn: { Active: -1, Beside: -2, One: 1, Two: 2 },
    Position: class { constructor(readonly line: number, readonly character: number) {} },
    Range: class { constructor(readonly start: unknown, readonly end: unknown) {} },
    TabInputText: class {},
    window: withFallback({
      get activeTextEditor() { return world.activeTextEditor; },
      onDidChangeActiveTextEditor: (fn: (e: Editor | undefined) => void) => { world.editorListeners.push(fn); return disposable; },
      tabGroups: { all: [], activeTabGroup: undefined, onDidChangeTabGroups: () => disposable },
      activeColorTheme: { kind: 1 },
    }),
    workspace: withFallback({
      textDocuments: [],
      workspaceFolders,
      getConfiguration: () => ({ get: (_k: string, d?: unknown) => d, inspect: () => undefined }),
      getWorkspaceFolder: () => (workspaceFolders ? { uri: workspaceFolders[0].uri } : undefined),
      openTextDocument: () => Promise.reject(new Error('not in this fake')),
    }),
    commands: withFallback({
      executeCommand: (command: string, ...args: unknown[]) => {
        world.commands.push([command, ...args]);
        if (command !== 'vscode.openWith') return Promise.resolve();
        // An editor open takes as long as the test says.
        return new Promise<void>((done) => world.opens.push({ path: (args[0] as { fsPath: string }).fsPath, finish: done }));
      },
    }),
  };
  // esbuild's interop copies a module's own keys onto an object that has the
  // module's prototype, so the unmodelled names have to be answered from there.
  const rest = new Proxy(Object.create(null) as object, { get: (_t, prop) => (typeof prop === 'symbol' ? undefined : anything()) });
  const stub = Object.setPrototypeOf(api, rest) as object;
  return { world, stub };
}

async function withStubbedVscode<T>(entry: string, stub: unknown, use: (loaded: Record<string, unknown>) => Promise<T> | T): Promise<T> {
  const out = join(tmpdir(), `dita-reverse-wiring-${process.pid}-${Math.random().toString(36).slice(2)}.cjs`);
  await esbuild.build({
    entryPoints: [resolve(__dirname, '..', '..', '..', entry)],
    outfile: out, bundle: true, format: 'cjs', platform: 'node', external: ['vscode'], logLevel: 'silent',
  });
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const realLoad = loader._load;
  loader._load = (request: string, ...rest: unknown[]) => (request === 'vscode' ? stub : realLoad.call(Module, request, ...rest));
  try {
    return await use(require(out) as Record<string, unknown>);
  } finally {
    loader._load = realLoad;
    rmSync(out, { force: true });
  }
}

describe('preview follows source: provider wiring (vscode faked)', function () {
  this.timeout(60000);

  let dir: string;
  const at = (name: string): string => join(dir, name);

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-reverse-wiring-'));
    for (const id of ['a', 'b', 'c']) writeFileSync(at(`${id}.dita`), `<topic id="${id}"><title>${id}</title><body><p>${id}</p></body></topic>`);
    writeFileSync(at('m.ditamap'), '<map><title>M</title><topicref href="a.dita"/><topicref href="b.dita"/><topicref href="c.dita"/></map>');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  /** One map panel in site view on a.dita; `use` drives it. */
  async function withPanel(
    opts: {
      sync?: boolean;
      follow?: boolean;
      /** A topic editor that is active before the provider exists ('atStart') or before the map is opened ('beforeMap'). */
      editor?: { editor: Editor; when: 'atStart' | 'beforeMap' };
    },
    use: (p: {
      send(m: Msg): void;
      /** The page of every host-side move, by file name. */
      moves(): string[];
      switchEditor(name: string | undefined): Editor | undefined;
      focus(editor: Editor | undefined): void;
      opens(): Open[];
      stored(key: string): unknown;
    }) => Promise<void>,
  ): Promise<void> {
    const { world, stub } = fakeVscode(dir);
    await withStubbedVscode('src/editor/MapViewerProvider.ts', stub, async (loaded) => {
      const mapUri = uriOf(at('m.ditamap'));
      const data: Record<string, unknown> = {
        'ditaViewer.mapViewStateByUri': { [mapUri.toString()]: { mode: 'site', sitePage: at('a.dita') } },
        'ditaViewer.sourceFollowByUri': { [mapUri.toString()]: opts.follow === true },
        ...(opts.sync ? { [REVERSE_SYNC_KEY]: { [mapUri.toString()]: true } } : {}),
      };
      const context = {
        subscriptions: [] as Array<{ dispose(): void }>,
        extensionPath: resolve(__dirname, '..', '..', '..'),
        extensionUri: uriOf(resolve(__dirname, '..', '..', '..')),
        globalState: { get: (k: string, d?: unknown) => (k in data ? data[k] : d), update: (k: string, v: unknown) => { data[k] = v; return Promise.resolve(); } },
      };
      const posted: Msg[] = [];
      let receive: (m: Msg) => void = () => undefined;
      let dispose: () => void = () => undefined;
      const disposable = { dispose: () => undefined };
      const webviewPanel = {
        visible: true,
        active: true,
        viewColumn: 1,
        webview: {
          options: {}, html: '', cspSource: 'csp',
          asWebviewUri: (u: unknown) => u,
          postMessage: (m: Msg) => { posted.push(m); return Promise.resolve(true); },
          onDidReceiveMessage: (fn: (m: Msg) => void) => { receive = fn; return disposable; },
        },
        onDidChangeViewState: () => disposable,
        onDidDispose: (fn: () => void) => { dispose = fn; return disposable; },
      };
      const Provider = loaded.MapViewerProvider as new (c: unknown) => { resolveCustomTextEditor(d: unknown, p: unknown, t: unknown): Promise<void> };
      const document = { uri: mapUri, fileName: mapUri.fsPath, getText: () => '<map><title>M</title><topicref href="a.dita"/><topicref href="b.dita"/><topicref href="c.dita"/></map>', isDirty: false, version: 1 };
      if (opts.editor?.when === 'atStart') world.activeTextEditor = opts.editor.editor;
      const provider = new Provider(context);
      const focus = (editor: Editor | undefined): void => {
        world.activeTextEditor = editor;
        for (const fn of world.editorListeners) fn(editor);
      };
      if (opts.editor?.when === 'beforeMap') {
        focus(opts.editor.editor);
        focus(undefined);
      }
      await provider.resolveCustomTextEditor(document, webviewPanel, {});
      assert.ok(webviewPanel.webview.html.includes('site-nav-link'), 'the fake is complete enough for the first site render');
      try {
        await use({
          send: (m) => receive(m),
          moves: () => posted.filter((m) => m.type === MSG_SET_ACTIVE_SITE_PAGE).map((m) => String(m.target).split(/[\\/]/).pop() as string),
          switchEditor: (name) => {
            const editor = name === undefined ? undefined : { document: { uri: uriOf(at(name)) } };
            focus(editor);
            return editor;
          },
          focus,
          opens: () => world.opens,
          stored: (key) => (data[key] as Record<string, unknown> | undefined)?.[mapUri.toString()],
        });
      } finally {
        dispose();
        for (const s of context.subscriptions) s.dispose();
      }
    });
  }

  it('moves the preview when the editor switches to another topic of the map', async () => {
    await withPanel({ sync: true }, async (p) => {
      p.switchEditor('b.dita');
      await sleep(SETTLE_MS);
      assert.deepStrictEqual(p.moves(), ['b.dita']);
    });
  });

  it('stores the switch the webview reports, and acts on it', async () => {
    await withPanel({}, async (p) => {
      p.switchEditor('b.dita');
      await sleep(SETTLE_MS);
      assert.deepStrictEqual(p.moves(), [], 'off to start with');
      p.send({ type: MSG_SET_REVERSE_SYNC, value: true });
      assert.strictEqual(p.stored(REVERSE_SYNC_KEY), true);
      p.switchEditor('c.dita');
      await sleep(SETTLE_MS);
      assert.deepStrictEqual(p.moves(), ['c.dita']);
    });
  });

  it('a followed source arriving late does not pull the preview back (click B, click C, B opens)', async () => {
    await withPanel({ sync: true, follow: true }, async (p) => {
      p.send({ type: MSG_SWITCH_SITE_PAGE, target: at('b.dita') });
      p.send({ type: MSG_SWITCH_SITE_PAGE, target: at('c.dita') });
      assert.deepStrictEqual(p.opens().map((o) => o.path), [at('b.dita')], 'B is opening, C waits behind it');
      p.switchEditor('b.dita'); // B's editor is up, its open not yet settled
      await sleep(SETTLE_MS);
      assert.deepStrictEqual(p.moves(), []);
      p.opens()[0].finish();
    });
  });

  it('does not move when the focus comes back to the same editor', async () => {
    await withPanel({ sync: true }, async (p) => {
      const editor = p.switchEditor('b.dita');
      await sleep(SETTLE_MS);
      p.send({ type: MSG_SWITCH_SITE_PAGE, target: at('c.dita') }); // the reader browses on
      p.focus(undefined); // the preview has the focus
      p.focus(editor); // and back to typing
      await sleep(SETTLE_MS);
      assert.deepStrictEqual(p.moves(), ['b.dita']);
    });
  });

  it('moves for a tab brought up again, which is a new editor', async () => {
    await withPanel({ sync: true }, async (p) => {
      p.switchEditor('b.dita');
      await sleep(SETTLE_MS);
      p.send({ type: MSG_SWITCH_SITE_PAGE, target: at('c.dita') });
      p.focus(undefined);
      p.switchEditor('b.dita');
      await sleep(SETTLE_MS);
      assert.deepStrictEqual(p.moves(), ['b.dita', 'b.dita']);
    });
  });

  it('does not move on the way back to an editor that was there before the extension or the map', async () => {
    for (const when of ['atStart', 'beforeMap'] as const) {
      const editor = { document: { uri: uriOf(at('b.dita')) } };
      await withPanel({ sync: true, editor: { editor, when } }, async (p) => {
        p.focus(undefined);
        p.focus(editor);
        await sleep(SETTLE_MS);
        assert.deepStrictEqual(p.moves(), [], when);
      });
    }
  });

  // The preview's own ways of opening another topic's source.
  const opensFromPreview: Array<[string, () => Msg]> = [
    ['a conref jump', () => ({ type: MSG_OPEN_CONREF_TARGET, file: at('b.dita'), line: 0, col: 0 })],
    ['"Open source" on another sidebar row', () => ({ type: MSG_NAV_CONTEXT, action: 'openSource', target: at('b.dita') })],
    ['the Source button', () => ({ type: MSG_OPEN_TOPIC_SOURCE, target: at('b.dita') })],
  ];
  for (const [name, message] of opensFromPreview) {
    it(`${name} opens the source without moving the preview`, async () => {
      await withPanel({ sync: true }, async (p) => {
        p.send(message());
        await sleep(20);
        assert.deepStrictEqual(p.opens().map((o) => o.path), [at('b.dita')]);
        const editor = p.switchEditor('b.dita'); // the opened editor takes the focus
        p.opens()[0].finish();
        await sleep(SETTLE_MS);
        assert.deepStrictEqual(p.moves(), []);
        // Long after the echo window, coming back to it is still no switch.
        await sleep(FOLLOW_ECHO_MS);
        p.focus(undefined);
        p.focus(editor);
        await sleep(SETTLE_MS);
        assert.deepStrictEqual(p.moves(), []);
      });
    });
  }
});

describe('preview follows source: the webview handler', () => {
  it('hands a host move to showSitePageFromHost, in site view only', async function () {
    this.timeout(60000);
    const { stub } = fakeVscode();
    const script = await withStubbedVscode('src/editor/webview/mapScript.ts', stub, (loaded) =>
      (loaded.getMapWebviewScript as (t: unknown[], s: string) => string)([], ''));
    const start = script.indexOf(`e.data.type === '${MSG_SET_ACTIVE_SITE_PAGE}'`);
    assert.ok(start >= 0, 'the script has a branch for the message');
    const body = script.slice(script.indexOf('{', start) + 1, script.indexOf('} else if', start));
    const run = (mode: string): unknown[] => {
      const seen: unknown[] = [];
      new Function('e', 'currentMode', 'showSitePageFromHost', body)({ data: { target: '/m/b.dita' } }, mode, (t: unknown) => seen.push(t));
      return seen;
    };
    assert.deepStrictEqual(run('site'), ['/m/b.dita']);
    assert.deepStrictEqual(run('book'), []);
  });
});
