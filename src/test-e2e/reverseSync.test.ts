import * as assert from 'assert';
import * as path from 'path';
import * as fsp from 'fs/promises';
import * as vscode from 'vscode';
import { updateAndSettle } from './updateAndSettle';

const EXTENSION_ID = 'dita-viewer.dita-viewer';
// reverseSync.ts REVERSE_SYNC_KEY and mapViewState.ts MAP_VIEW_STATE_KEY: per map document.
const REVERSE_SYNC_KEY = 'ditaViewer.sourceSyncByUri';
const MAP_VIEW_STATE_KEY = 'ditaViewer.mapViewStateByUri';
const MAP_VIEW_TYPE = 'ditaViewer.mapPreview';

// dist/e2e/reverseSync.test.js -> repo root is two levels up.
const repoRoot = path.resolve(__dirname, '..', '..');
// Written and removed by this suite; nothing in test-dita-file/manual is touched.
const e2eDir = path.join(repoRoot, 'test-dita-file', '__reverse-sync-e2e');
const abs = (name: string) => path.join(e2eDir, name);

const topic = (id: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<topic id="${id}"><title>Title ${id}</title><body><p>BODY-MARK-${id}</p></body></topic>\n`;
const map = (...hrefs: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<map><title>Map</title>\n${hrefs.map((h) => `  <topicref href="${h}"/>`).join('\n')}\n</map>\n`;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function waitFor(check: () => boolean, what: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

/** Long enough for the 150 ms debounce plus a render, for the cases that assert nothing moved. */
const QUIET_MS = 1500;

describe('Preview follows source', () => {
  let ext: vscode.Extension<{ _test: { globalState: vscode.Memento } }>;
  const uri = (name: string) => vscode.Uri.file(abs(name));
  const mapUri = () => uri('map-a.ditamap');
  const state = () => ext.exports._test.globalState;

  /** The page the map panel last settled on, from the per-map view state the panel writes on every page it shows. */
  const storedPage = (): string | undefined => {
    const bucket = state().get<Record<string, { sitePage?: string }>>(MAP_VIEW_STATE_KEY) ?? {};
    const page = bucket[mapUri().toString()]?.sitePage;
    return page === undefined ? undefined : path.basename(page);
  };

  const setSwitch = (on: boolean) =>
    updateAndSettle(state(), REVERSE_SYNC_KEY, on ? { [mapUri().toString()]: true } : undefined);

  const mapTab = (): vscode.Tab | undefined =>
    vscode.window.tabGroups.all
      .flatMap((g) => g.tabs)
      .find((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === MAP_VIEW_TYPE && t.input.uri.toString() === mapUri().toString());

  /** Opens the map in site view on `page` and waits until the panel is up on it. */
  async function openMapOn(page: string): Promise<void> {
    await updateAndSettle(state(), MAP_VIEW_STATE_KEY, { [mapUri().toString()]: { mode: 'site', sitePage: abs(page) } });
    await vscode.commands.executeCommand('vscode.openWith', mapUri(), MAP_VIEW_TYPE, { viewColumn: vscode.ViewColumn.One, preview: false });
    await waitFor(() => mapTab() !== undefined && storedPage() === page, `the map to open on ${page}`);
  }

  const showSource = (name: string, column: vscode.ViewColumn = vscode.ViewColumn.Beside) =>
    vscode.window.showTextDocument(uri(name), { viewColumn: column, preview: false });

  before(async () => {
    ext = vscode.extensions.getExtension(EXTENSION_ID)!;
    await ext.activate();
    await fsp.rm(e2eDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await fsp.mkdir(e2eDir, { recursive: true });
    const files: Record<string, string> = {
      't1.dita': topic('t1'),
      't2.dita': topic('t2'),
      't3.dita': topic('t3'),
      'orphan.dita': topic('orphan'), // in no map
      'map-a.ditamap': map('t1.dita', 't2.dita', 't3.dita'),
    };
    for (const [name, content] of Object.entries(files)) await fsp.writeFile(abs(name), content);
    await setSwitch(false);
  });

  afterEach(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await setSwitch(false);
  });

  after(async () => {
    await updateAndSettle(state(), MAP_VIEW_STATE_KEY, undefined);
    await fsp.rm(e2eDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('does nothing while the switch is off, which is how it starts', async () => {
    await openMapOn('t1.dita');
    await showSource('t2.dita');
    await sleep(QUIET_MS);
    assert.strictEqual(storedPage(), 't1.dita');
  });

  it('moves the visible preview to each topic the editor switches to, and leaves the editor where it is', async () => {
    await setSwitch(true);
    await openMapOn('t1.dita');

    await showSource('t2.dita');
    await waitFor(() => storedPage() === 't2.dita', 'the preview to move to t2');
    await showSource('t3.dita');
    await waitFor(() => storedPage() === 't3.dita', 'the preview to move to t3');

    await sleep(QUIET_MS);
    assert.strictEqual(storedPage(), 't3.dita', 'no bounce back to an earlier page');
    assert.strictEqual(path.basename(vscode.window.activeTextEditor?.document.uri.fsPath ?? ''), 't3.dita', 'the move must not take the editor away from the reader');
    assert.strictEqual(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom).length, 1, 'still one preview tab');
  });

  it('leaves the preview alone for a topic that is not in its map', async () => {
    await setSwitch(true);
    await openMapOn('t1.dita');
    await showSource('orphan.dita');
    await sleep(QUIET_MS);
    assert.strictEqual(storedPage(), 't1.dita');
  });

  it('does not move a hidden preview, and does not catch it up when it comes back', async () => {
    await setSwitch(true);
    await openMapOn('t1.dita');
    // The source goes into the preview's own group: the preview is tabbed away behind it.
    await showSource('t2.dita', mapTab()!.group.viewColumn);
    await waitFor(() => mapTab()?.isActive === false, 'the preview to be hidden behind the editor');
    await sleep(QUIET_MS);
    assert.strictEqual(storedPage(), 't1.dita', 'a hidden preview is not woken for a page nobody sees');

    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => t.input instanceof vscode.TabInputText)!);
    await waitFor(() => mapTab()?.isActive === true, 'the preview to come back');
    await sleep(QUIET_MS);
    assert.strictEqual(storedPage(), 't1.dita', 'it keeps the page the reader left it on');
  });
});
