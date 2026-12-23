import * as assert from 'assert';
import * as path from 'path';
import * as fsp from 'fs/promises';
import * as vscode from 'vscode';
import { updateAndSettle } from './updateAndSettle';

const EXTENSION_ID = 'dita-viewer.dita-viewer';

// dist/e2e/ditavalKeyText.test.js -> repo root is two levels up.
const repoRoot = path.resolve(__dirname, '..', '..');
const scratch = path.join(repoRoot, 'test-dita-file', '__ditaval-key-e2e');
const mapFile = path.join(scratch, 'keys.ditamap');
const topicAFile = path.join(scratch, 'topicA.dita');
const topicBFile = path.join(scratch, 'topicB.dita');
const userDitaval = path.join(scratch, 'user.ditaval');
const adminDitaval = path.join(scratch, 'admin.ditaval');

const DITAVAL_KEY = 'ditaViewer.ditavalByUri';
const MAP_VIEW_STATE_KEY = 'ditaViewer.mapViewStateByUri';

type PostedMessage = { type?: string; [key: string]: unknown };

type TestApi = {
  getLastRenderedHtml: (uri: string) => string | undefined;
  getLastRenderedMapHtml: (uri: string) => string | undefined;
  getPostedMessages: (uri: string) => readonly unknown[] | undefined;
  sendWebviewMessage: (uri: string, message: { type?: string; [key: string]: unknown }) => boolean;
  globalState: vscode.Memento;
};

const api = (): TestApi => (vscode.extensions.getExtension(EXTENSION_ID)!.exports as { _test: TestApi })._test;

async function waitFor(check: () => boolean, timeoutMs = 20000, intervalMs = 100, givesUp = 'Timed out waiting for the preview to update.'): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(givesUp);
}

const posted = (uri: vscode.Uri): PostedMessage[] => (api().getPostedMessages(uri.toString()) ?? []) as PostedMessage[];
const since = (uri: vscode.Uri, start: number): PostedMessage[] => posted(uri).slice(start);

function messageText(message: PostedMessage): string {
  if (typeof message.html === 'string') return message.html;
  if (Array.isArray(message.updates)) {
    return (message.updates as Array<{ html?: unknown }>)
      .map((u) => (typeof u.html === 'string' ? u.html : ''))
      .join('\n');
  }
  return '';
}

const exclude = (value: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<val><prop att="audience" val="${value}" action="exclude"/></val>\n`;

const topicXml = (id: string, label: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<topic id="${id}"><title><ph keyref="product"/> ${label}</title><body><p>Welcome to <ph keyref="product"/>.</p></body></topic>\n`;

const mapXml =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<map>\n` +
  `  <title><ph keyref="product"/></title>\n` +
  `  <keydef keys="product" audience="admin"><topicmeta><keywords><keyword>Console</keyword></keywords></topicmeta></keydef>\n` +
  `  <keydef keys="product" audience="user"><topicmeta><keywords><keyword>Portal</keyword></keywords></topicmeta></keydef>\n` +
  `  <topicref href="topicA.dita"><topicmeta><navtitle><ph keyref="product"/></navtitle></topicmeta></topicref>\n` +
  `  <topicref href="topicB.dita"><topicmeta><navtitle><ph keyref="product"/></navtitle></topicmeta></topicref>\n` +
  `</map>\n`;

// Every write gets a strictly newer mtime so buildKeyMap's stamp sees it even
// when the edited content has the same byte length ("admin" vs "user").
let nextStamp = Date.now();
async function writeFixture(file: string, content: string): Promise<void> {
  await fsp.writeFile(file, content, 'utf8');
  nextStamp = Math.max(Date.now(), nextStamp + 1000);
  const d = new Date(nextStamp);
  await fsp.utimes(file, d, d);
}

async function updateBucket(key: string, mutate: (bucket: Record<string, unknown>) => void): Promise<void> {
  const store = api().globalState;
  const bucket = { ...(store.get<Record<string, unknown>>(key) ?? {}) };
  mutate(bucket);
  await updateAndSettle(store, key, bucket);
}

async function openTopic(file: string, column: vscode.ViewColumn = vscode.ViewColumn.One): Promise<vscode.Uri> {
  const uri = vscode.Uri.file(file);
  await vscode.commands.executeCommand('vscode.openWith', uri, 'ditaViewer.preview', column);
  await waitFor(() => !!api().getLastRenderedHtml(uri.toString()));
  return uri;
}

async function openMap(column: vscode.ViewColumn = vscode.ViewColumn.One): Promise<vscode.Uri> {
  const uri = vscode.Uri.file(mapFile);
  await vscode.commands.executeCommand('vscode.openWith', uri, 'ditaViewer.mapPreview', column);
  await waitFor(() => !!api().getLastRenderedMapHtml(uri.toString()));
  return uri;
}

async function closeAllAndWait(...uris: vscode.Uri[]): Promise<void> {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
  for (const uri of uris) {
    await waitFor(
      () =>
        api().getPostedMessages(uri.toString()) === undefined &&
        api().getLastRenderedHtml(uri.toString()) === undefined &&
        api().getLastRenderedMapHtml(uri.toString()) === undefined,
      4000,
      25,
      `The preview on ${uri.toString()} did not finish disposing.`,
    );
  }
}

async function chooseDitaval(uri: vscode.Uri, file: string): Promise<void> {
  const win = vscode.window as unknown as {
    showOpenDialog: (options: unknown) => Thenable<vscode.Uri[] | undefined>;
  };
  const original = win.showOpenDialog;
  const start = posted(uri).length;
  win.showOpenDialog = async () => [vscode.Uri.file(file)];
  try {
    assert.strictEqual(api().sendWebviewMessage(uri.toString(), { type: 'chooseDitaval' }), true);
    await waitFor(
      () => since(uri, start).some((m) => m.type === 'setDitaval'),
      5000,
      50,
      'The chooseDitaval request never posted setDitaval.',
    );
  } finally {
    win.showOpenDialog = original;
  }
}

async function clearDitaval(uri: vscode.Uri): Promise<void> {
  const start = posted(uri).length;
  assert.strictEqual(api().sendWebviewMessage(uri.toString(), { type: 'clearDitaval' }), true);
  await waitFor(
    () => since(uri, start).some((m) => m.type === 'setDitaval' && m.ditaval === null),
    5000,
    50,
    'The clearDitaval request never posted setDitaval:null.',
  );
}

function waitForContent(uri: vscode.Uri, start: number, expected: string, absent: string, givesUp: string): Promise<void> {
  return waitFor(
    () =>
      since(uri, start).some(
        (m) =>
          (m.type === 'updateContent' || m.type === 'patchContent') &&
          messageText(m).includes(expected) &&
          !messageText(m).includes(absent),
      ),
    10000,
    100,
    givesUp,
  );
}

function waitForMapTitle(uri: vscode.Uri, start: number, expected: string): Promise<void> {
  return waitFor(
    () => since(uri, start).some((m) => m.type === 'setMapTitle' && m.title === expected),
    10000,
    100,
    `The map preview never posted a map title update to ${expected}.`,
  );
}

function waitForMessageHtml(
  uri: vscode.Uri,
  start: number,
  types: string[],
  check: (html: string) => boolean,
  givesUp: string,
): Promise<void> {
  return waitFor(
    () => since(uri, start).some((m) => types.includes(m.type ?? '') && check(messageText(m))),
    10000,
    100,
    givesUp,
  );
}

const mapTitleHtml = (value: string) => `<h1 class="map-title">${value}</h1>`;
const treeLabelHtml = (value: string) => `class="map-tree-label">${value}<`;
const sidebarTitleHtml = (value: string) => `${value} guide`;

async function switchMapMode(uri: vscode.Uri, mode: 'tree' | 'book' | 'site'): Promise<void> {
  const start = posted(uri).length;
  assert.strictEqual(api().sendWebviewMessage(uri.toString(), { type: 'switchMode', mode }), true);
  await waitFor(
    () =>
      since(uri, start).some(
        (m) => m.type === 'applyModeStage' && (m.stage as { mode?: string } | undefined)?.mode === mode,
      ),
    10000,
    100,
    `${mode} mode did not switch.`,
  );
}

describe('DITAVAL key text in previews', () => {
  before(async () => {
    await vscode.extensions.getExtension(EXTENSION_ID)?.activate();
    await fsp.rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await fsp.mkdir(scratch, { recursive: true });
  });

  beforeEach(async () => {
    await writeFixture(mapFile, mapXml);
    await writeFixture(topicAFile, topicXml('topicA', 'guide'));
    await writeFixture(topicBFile, topicXml('topicB', 'handbook'));
    await writeFixture(userDitaval, exclude('admin'));
    await writeFixture(adminDitaval, exclude('user'));
    const uris = [mapFile, topicAFile, topicBFile].map((f) => vscode.Uri.file(f).toString());
    await updateBucket(DITAVAL_KEY, (b) => {
      for (const u of uris) delete b[u];
    });
    await updateBucket(MAP_VIEW_STATE_KEY, (b) => {
      delete b[vscode.Uri.file(mapFile).toString()];
    });
  });

  afterEach(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    const uris = [mapFile, topicAFile, topicBFile].map((f) => vscode.Uri.file(f).toString());
    await waitFor(
      () => uris.every((u) => api().getPostedMessages(u) === undefined),
      5000,
      25,
      'An open preview did not finish disposing.',
    ).catch(() => undefined);
  });

  after(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    await fsp.rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('topic preview: choosing a DITAVAL updates key text and clearing restores it, in place', async () => {
    const uri = await openTopic(topicAFile);
    const initial = api().getLastRenderedHtml(uri.toString())!;
    assert.ok(initial.includes('Console') && !initial.includes('Portal'), 'unfiltered topic should use the first definition');

    const start = posted(uri).length;
    await chooseDitaval(uri, userDitaval);
    await waitForContent(uri, start, 'Portal', 'Console', 'Choosing a DITAVAL that excludes admin did not update the topic text to the user value.');
    assert.ok(
      since(uri, start).some((m) => m.type === 'setDitaval' && (m.ditaval as { name?: string } | null)?.name === 'user.ditaval'),
      'expected setDitaval with the chosen file payload',
    );
    assert.strictEqual(api().getLastRenderedHtml(uri.toString()), initial, 'choosing a DITAVAL must update content without reloading the page');

    const clearStart = posted(uri).length;
    await clearDitaval(uri);
    await waitForContent(uri, clearStart, 'Console', 'Portal', 'Clearing the DITAVAL did not restore the admin value.');
    assert.strictEqual(api().getLastRenderedHtml(uri.toString()), initial, 'clearing a DITAVAL must update content without reloading the page');

    await closeAllAndWait(uri);
  });

  it('topic preview: reload after editing the chosen DITAVAL picks up the new key text', async () => {
    const uri = vscode.Uri.file(topicAFile);
    await updateBucket(DITAVAL_KEY, (b) => {
      b[uri.toString()] = userDitaval;
    });
    await openTopic(topicAFile);
    assert.ok(api().getLastRenderedHtml(uri.toString())!.includes('Portal'), 'the chosen DITAVAL should apply on first render');

    await writeFixture(userDitaval, exclude('user'));
    const before = api().getLastRenderedHtml(uri.toString());
    assert.strictEqual(api().sendWebviewMessage(uri.toString(), { type: 'refresh' }), true);
    await waitFor(() => {
      const html = api().getLastRenderedHtml(uri.toString());
      return !!html && html !== before && html.includes('Console') && !html.includes('Portal');
    }, 10000, 100, 'Reloading after editing the DITAVAL did not update the topic key text.');

    await closeAllAndWait(uri);
  });

  it('keeps two open topic previews on different DITAVALs independent', async () => {
    const a = vscode.Uri.file(topicAFile);
    const b = vscode.Uri.file(topicBFile);
    await updateBucket(DITAVAL_KEY, (bucket) => {
      bucket[a.toString()] = userDitaval;
      bucket[b.toString()] = adminDitaval;
    });
    await openTopic(topicAFile, vscode.ViewColumn.One);
    await openTopic(topicBFile, vscode.ViewColumn.Two);
    const pageA = api().getLastRenderedHtml(a.toString())!;
    const pageB = api().getLastRenderedHtml(b.toString())!;
    assert.ok(pageA.includes('Portal') && !pageA.includes('Console'), 'preview A should use its own user DITAVAL');
    assert.ok(pageB.includes('Console') && !pageB.includes('Portal'), 'preview B should use its own admin DITAVAL');

    const bMessagesBefore = posted(b).length;
    const clearStart = posted(a).length;
    await clearDitaval(a);
    await waitForContent(a, clearStart, 'Console', 'Portal', 'Clearing preview A did not update its text.');
    await new Promise((r) => setTimeout(r, 500));
    assert.strictEqual(posted(b).length, bMessagesBefore, 'clearing preview A must not post updates to preview B');

    const aMessagesBefore = posted(a).length;
    const bStart = posted(b).length;
    await chooseDitaval(b, userDitaval);
    await waitForContent(b, bStart, 'Portal', 'Console', 'Choosing a DITAVAL for preview B did not update its text.');
    await new Promise((r) => setTimeout(r, 500));
    assert.strictEqual(posted(a).length, aMessagesBefore, 'choosing a DITAVAL in preview B must not post updates to preview A');

    await closeAllAndWait(a, b);
  });

  it('map preview Outline view: choosing and clearing updates titles and navigation entries', async () => {
    const uri = await openMap();
    const initial = api().getLastRenderedMapHtml(uri.toString())!;
    assert.ok(initial.includes(mapTitleHtml('Console')), 'unfiltered outline should resolve the map title to the first definition');
    assert.ok(initial.includes(treeLabelHtml('Console')), 'unfiltered outline should resolve nav entries to the first definition');

    const start = posted(uri).length;
    await chooseDitaval(uri, userDitaval);
    await waitForMessageHtml(
      uri,
      start,
      ['updateContent'],
      (html) => html.includes(mapTitleHtml('Portal')) && html.includes(treeLabelHtml('Portal')),
      'Outline view did not update its map title / entries to the user value.',
    );
    await waitForMapTitle(uri, start, 'Portal');
    assert.strictEqual(api().getLastRenderedMapHtml(uri.toString()), initial, 'Outline update must not reload the page');

    const clearStart = posted(uri).length;
    await clearDitaval(uri);
    await waitForMessageHtml(
      uri,
      clearStart,
      ['updateContent'],
      (html) => html.includes(mapTitleHtml('Console')) && html.includes(treeLabelHtml('Console')),
      'Outline view did not restore the admin value.',
    );
    await waitForMapTitle(uri, clearStart, 'Console');
    assert.strictEqual(api().getLastRenderedMapHtml(uri.toString()), initial, 'Outline clear must not reload the page');
  });

  it('map preview Book view: choosing and clearing updates titles, content and sidebar entries', async () => {
    const uri = await openMap();
    await switchMapMode(uri, 'book');
    const baseline = api().getLastRenderedMapHtml(uri.toString());

    const start = posted(uri).length;
    await chooseDitaval(uri, userDitaval);
    await waitForMessageHtml(
      uri,
      start,
      ['patchContent'],
      (html) => html.includes('Portal') && !html.includes('Console'),
      'Book view content did not update to the user value.',
    );
    await waitForMapTitle(uri, start, 'Portal');
    await waitForMessageHtml(
      uri,
      start,
      ['updateSidebar'],
      (html) => html.includes(sidebarTitleHtml('Portal')) && !html.includes(sidebarTitleHtml('Console')),
      'Book view sidebar entries did not update to the user value.',
    );
    assert.strictEqual(api().getLastRenderedMapHtml(uri.toString()), baseline, 'Book update must not reload the page');

    const clearStart = posted(uri).length;
    await clearDitaval(uri);
    await waitForMessageHtml(
      uri,
      clearStart,
      ['patchContent'],
      (html) => html.includes('Console') && !html.includes('Portal'),
      'Book view content did not restore the admin value.',
    );
    await waitForMapTitle(uri, clearStart, 'Console');
    await waitForMessageHtml(
      uri,
      clearStart,
      ['updateSidebar'],
      (html) => html.includes(sidebarTitleHtml('Console')) && !html.includes(sidebarTitleHtml('Portal')),
      'Book view sidebar entries did not restore the admin value.',
    );
    assert.strictEqual(api().getLastRenderedMapHtml(uri.toString()), baseline, 'Book clear must not reload the page');
  });

  it('map preview Docsite view: choosing and clearing updates titles, page and sidebar entries', async () => {
    const uri = await openMap();
    await switchMapMode(uri, 'site');
    const baseline = api().getLastRenderedMapHtml(uri.toString());

    const start = posted(uri).length;
    await chooseDitaval(uri, userDitaval);
    await waitForMessageHtml(
      uri,
      start,
      ['updateContent'],
      (html) => html.includes(`<h1 class="site-home-title">Portal</h1>`) && html.includes('site-home-tile-title">Portal guide<'),
      'Docsite view page did not update to the user value.',
    );
    await waitForMapTitle(uri, start, 'Portal');
    await waitForMessageHtml(
      uri,
      start,
      ['updateSidebar'],
      (html) => html.includes(sidebarTitleHtml('Portal')) && !html.includes(sidebarTitleHtml('Console')),
      'Docsite view sidebar entries did not update to the user value.',
    );
    assert.strictEqual(api().getLastRenderedMapHtml(uri.toString()), baseline, 'Docsite update must not reload the page');

    const clearStart = posted(uri).length;
    await clearDitaval(uri);
    await waitForMessageHtml(
      uri,
      clearStart,
      ['updateContent'],
      (html) => html.includes(`<h1 class="site-home-title">Console</h1>`) && html.includes('site-home-tile-title">Console guide<'),
      'Docsite view page did not restore the admin value.',
    );
    await waitForMapTitle(uri, clearStart, 'Console');
    await waitForMessageHtml(
      uri,
      clearStart,
      ['updateSidebar'],
      (html) => html.includes(sidebarTitleHtml('Console')) && !html.includes(sidebarTitleHtml('Portal')),
      'Docsite view sidebar entries did not restore the admin value.',
    );
    assert.strictEqual(api().getLastRenderedMapHtml(uri.toString()), baseline, 'Docsite clear must not reload the page');
  });

  it('map preview: reload after editing the chosen DITAVAL picks up the new key text', async () => {
    const uri = vscode.Uri.file(mapFile);
    await updateBucket(DITAVAL_KEY, (b) => {
      b[uri.toString()] = userDitaval;
    });
    await openMap();
    assert.ok(api().getLastRenderedMapHtml(uri.toString())!.includes(mapTitleHtml('Portal')), 'the chosen DITAVAL should apply on first map render');

    await writeFixture(userDitaval, exclude('user'));
    const before = api().getLastRenderedMapHtml(uri.toString());
    assert.strictEqual(api().sendWebviewMessage(uri.toString(), { type: 'refresh' }), true);
    await waitFor(() => {
      const html = api().getLastRenderedMapHtml(uri.toString());
      return !!html && html !== before && html.includes(mapTitleHtml('Console')) && !html.includes(mapTitleHtml('Portal')) && html.includes(treeLabelHtml('Console')) && !html.includes(treeLabelHtml('Portal'));
    }, 10000, 100, 'Reloading after editing the DITAVAL did not update the map key text.');

    await closeAllAndWait(uri);
  });
});
