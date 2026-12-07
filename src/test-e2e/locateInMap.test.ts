import * as assert from 'assert';
import * as path from 'path';
import * as fsp from 'fs/promises';
import * as vscode from 'vscode';
import { updateAndSettle } from './updateAndSettle';

const EXTENSION_ID = 'dita-viewer.dita-viewer';
// locateInMapCommand.ts LOCATE_MAP_KEY: per topic, the map it was last located in.
const LOCATE_MAP_KEY = 'ditaViewer.locateMapByUri';
const MAP_VIEW_TYPE = 'ditaViewer.mapPreview';

// dist/e2e/locateInMap.test.js -> repo root is two levels up.
const repoRoot = path.resolve(__dirname, '..', '..');
// Inside the workspace folder, so the command's real `findFiles` sees it (same
// reason as rename.test.ts). Written and removed by this suite; nothing in
// test-dita-file/manual is touched.
const e2eDir = path.join(repoRoot, 'test-dita-file', '__locate-e2e');
const abs = (name: string) => path.join(e2eDir, name);

/**
 * Every body carries a marker no other file has. Site mode renders ONE page, so
 * "the marker of topic X is in the map's HTML and the marker of its neighbour is
 * not" proves both that the map opened on X and that it is the site view (book
 * mode would carry every marker). Waiting on a marker, not on "some HTML
 * exists", keeps a stale earlier render from satisfying the wait (plan 6).
 */
const topic = (id: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<topic id="${id}"><title>Title ${id}</title><body><p>BODY-MARK-${id}</p></body></topic>\n`;
const map = (...hrefs: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<map><title>Map</title>\n${hrefs.map((h) => `  <topicref href="${h}"/>`).join('\n')}\n</map>\n`;
const submapRef = (href: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<map><title>Root</title>\n  <mapref href="${href}"/>\n</map>\n`;

async function waitFor(check: () => boolean, what: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

/** Map-preview tabs open on `uri`, across all groups. */
function mapTabs(uri: vscode.Uri): vscode.Tab[] {
  return vscode.window.tabGroups.all
    .flatMap((g) => g.tabs)
    .filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === MAP_VIEW_TYPE && t.input.uri.toString() === uri.toString());
}

describe('Locate in Map', () => {
  let ext: vscode.Extension<{ _test: { getLastRenderedMapHtml: (u: string) => string | undefined; globalState: vscode.Memento } }>;
  const html = (mapUri: vscode.Uri) => ext.exports._test.getLastRenderedMapHtml(mapUri.toString());
  const uri = (name: string) => vscode.Uri.file(abs(name));

  /** Waits for the map's render to show `marker`, and returns it. */
  async function renderedWith(mapUri: vscode.Uri, marker: string): Promise<string> {
    await waitFor(() => html(mapUri)?.includes(marker) === true, `${path.basename(mapUri.fsPath)} to render ${marker}`);
    return html(mapUri)!;
  }

  /** Closes the map tabs and waits for the panel's own cleanup (it drops the render-cache entry). */
  async function closeMap(mapUri: vscode.Uri): Promise<void> {
    for (const tab of mapTabs(mapUri)) await vscode.window.tabGroups.close(tab);
    await waitFor(() => html(mapUri) === undefined, `${path.basename(mapUri.fsPath)} to be disposed`, 4000);
  }

  before(async () => {
    ext = vscode.extensions.getExtension(EXTENSION_ID)!;
    await ext.activate();

    await fsp.rm(e2eDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await fsp.mkdir(e2eDir, { recursive: true });
    const files: Record<string, string> = {
      'solo.dita': topic('solo'), // only map-a
      'second.dita': topic('second'), // only map-a
      'shared.dita': topic('shared'), // map-a and map-b: two roots
      'other.dita': topic('other'), // only map-b
      'deep.dita': topic('deep'), // reached through sub.ditamap
      'orphan.dita': topic('orphan'), // referenced by nothing
      'map-a.ditamap': map('solo.dita', 'second.dita', 'shared.dita'),
      'map-b.ditamap': map('shared.dita', 'other.dita'),
      'sub.ditamap': map('deep.dita'),
      'map-root.ditamap': submapRef('sub.ditamap'),
    };
    for (const [name, content] of Object.entries(files)) await fsp.writeFile(abs(name), content);

    // A previous run may have left a remembered map for these very URIs.
    await updateAndSettle(ext.exports._test.globalState, LOCATE_MAP_KEY, undefined);

    // findFiles is backed by an asynchronously built index: wait until the four
    // maps show up, so the first locate does not race the indexer and see no
    // maps. A timeout must say so -- falling through silently would surface
    // later as a render timeout with the real cause hidden.
    const deadline = Date.now() + 15000;
    for (;;) {
      const found = await vscode.workspace.findFiles('**/*.ditamap', '**/{node_modules,.git}/**');
      const ours = found.filter((u) => path.normalize(u.fsPath).startsWith(path.normalize(e2eDir)));
      if (ours.length >= 4) break;
      if (Date.now() > deadline) throw new Error('The file indexer did not list the four scratch maps within 15s; a locate here would race it.');
      await new Promise((r) => setTimeout(r, 200));
    }
  });

  afterEach(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    // Every locate writes globalState (the remembered map, the map's stored
    // view, the panel's own view write), and each write is echoed back some
    // tens of milliseconds later with the store as it was then. An echo that
    // arrives after the NEXT test's first write replaces the whole local copy
    // and takes that write with it for good -- the "chosen map to be
    // remembered" timeout, which no wait can recover from. Settling here, as
    // updateAndSettle.ts asks for the restore in a `finally`, lets this
    // test's echoes land before the next one starts writing.
    await updateAndSettle(ext.exports._test.globalState, LOCATE_MAP_KEY, undefined);
  });

  after(async () => {
    await updateAndSettle(ext.exports._test.globalState, LOCATE_MAP_KEY, undefined);
    await fsp.rm(e2eDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('opens the only referencing map in site mode on that topic', async () => {
    const mapA = uri('map-a.ditamap');
    await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('solo.dita'));

    const page = await renderedWith(mapA, 'BODY-MARK-solo');
    assert.ok(!page.includes('BODY-MARK-second'), 'a site page carries one topic; the neighbour\'s body means this was the book view');
    assert.ok(!page.includes('BODY-MARK-shared'), 'a site page carries one topic; the neighbour\'s body means this was the book view');
    assert.strictEqual(mapTabs(mapA).length, 1);
    await closeMap(mapA);
  });

  it('reuses an already open map panel instead of opening a second one', async () => {
    const mapA = uri('map-a.ditamap');
    await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('solo.dita'));
    await renderedWith(mapA, 'BODY-MARK-solo');

    await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('second.dita'));
    // The same panel moved: its render now carries the new marker...
    const page = await renderedWith(mapA, 'BODY-MARK-second');
    assert.ok(!page.includes('BODY-MARK-solo'), 'the panel must show the new page, not both');
    // ...and there is still exactly one tab on the map.
    assert.strictEqual(mapTabs(mapA).length, 1, 'locating into an open map must not open another tab');
    await closeMap(mapA);
  });

  it('finds the root map of a topic that sits in a submap', async () => {
    const root = uri('map-root.ditamap');
    await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('deep.dita'));

    await renderedWith(root, 'BODY-MARK-deep');
    assert.strictEqual(mapTabs(uri('sub.ditamap')).length, 0, 'the submap itself is not what opens; its root is');
    await closeMap(root);
  });

  it('says so, and opens nothing, for a topic no map references', async () => {
    const shown: string[] = [];
    const original = vscode.window.showInformationMessage;
    (vscode.window as { showInformationMessage: unknown }).showInformationMessage = (message: string) => {
      shown.push(message);
      return Promise.resolve(undefined);
    };
    try {
      await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('orphan.dita'));
      await waitFor(() => shown.length > 0, 'the orphan message', 5000);
    } finally {
      (vscode.window as { showInformationMessage: unknown }).showInformationMessage = original;
    }
    assert.match(shown[0], /No map in this workspace references orphan\.dita/);
    for (const name of ['map-a', 'map-b', 'sub', 'map-root']) assert.strictEqual(mapTabs(uri(`${name}.ditamap`)).length, 0);
  });

  it('asks which map when several roots reference the topic, remembers the choice, and then announces the others', async () => {
    const mapB = uri('map-b.ditamap');
    const quickPicks: Array<{ labels: string[] }> = [];
    const messages: string[] = [];
    const win = vscode.window as { showQuickPick: unknown; showInformationMessage: unknown };
    const originalPick = win.showQuickPick;
    const originalInfo = win.showInformationMessage;
    // Neither prompt can be operated from here, so both are answered in place:
    // the pick chooses map-b, the notification is recorded and left unanswered.
    win.showQuickPick = (items: Array<vscode.QuickPickItem & { mapPath: string }>) => {
      quickPicks.push({ labels: items.map((i) => path.basename(i.mapPath)) });
      return Promise.resolve(items.find((i) => path.basename(i.mapPath) === 'map-b.ditamap'));
    };
    win.showInformationMessage = (message: string) => {
      messages.push(message);
      return new Promise(() => undefined);
    };
    try {
      // No remembered map and two roots: the QuickPick is the way in.
      await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('shared.dita'));
      await renderedWith(mapB, 'BODY-MARK-shared');
      assert.strictEqual(quickPicks.length, 1, 'two candidate maps and no memory: the user is asked');
      assert.deepStrictEqual([...quickPicks[0].labels].sort(), ['map-a.ditamap', 'map-b.ditamap']);
      assert.deepStrictEqual(messages, [], 'a map the user picked needs no "located in" notification');
      await closeMap(mapB);

      // The choice is remembered, so the next locate opens it without asking and says that others exist.
      await waitFor(() => {
        const bucket = ext.exports._test.globalState.get<Record<string, string>>(LOCATE_MAP_KEY) ?? {};
        return bucket[uri('shared.dita').toString()] !== undefined;
      }, 'the chosen map to be remembered', 5000);
      await vscode.commands.executeCommand('ditaViewer.locateInMap', uri('shared.dita'));
      await renderedWith(mapB, 'BODY-MARK-shared');
      await waitFor(() => messages.length > 0, 'the "located in" notification', 5000);
      assert.strictEqual(quickPicks.length, 1, 'the remembered map is used without asking again');
      assert.match(messages[0], /1 other map references this document/);
    } finally {
      win.showQuickPick = originalPick;
      win.showInformationMessage = originalInfo;
    }
    await closeMap(mapB);
  });
});
