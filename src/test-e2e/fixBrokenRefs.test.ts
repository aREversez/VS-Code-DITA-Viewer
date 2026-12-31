import * as assert from 'assert';
import * as path from 'path';
import * as fsp from 'fs/promises';
import * as vscode from 'vscode';

const EXTENSION_ID = 'aREversez.dita-viewer';

async function waitFor(check: () => boolean, timeoutMs = 8000, intervalMs = 150): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for the broken-reference diagnostic.');
}

function missingFileDiagnostics(uri: vscode.Uri): vscode.Diagnostic[] {
  return vscode.languages.getDiagnostics(uri).filter((d) => d.code === 'missing-file');
}

/**
 * VS Code cancels a code action request when the model changes while the
 * provider is still looking the name up, and the cancellation surfaces here as
 * a rejected executeCommand. That is a normal answer to "the document moved
 * under you", not a verdict on the fix, and a real client simply asks again --
 * so the helper does too, a few times, and lets any other error through.
 */
async function requestCodeActions(
  doc: vscode.TextDocument,
  diagnostic: vscode.Diagnostic,
  attempts = 5,
): Promise<Array<vscode.CodeAction | vscode.Command> | undefined> {
  for (let i = 1; ; i++) {
    try {
      return await vscode.commands.executeCommand<Array<vscode.CodeAction | vscode.Command>>(
        'vscode.executeCodeActionProvider',
        doc.uri,
        diagnostic.range,
      );
    } catch (err) {
      const cancelled = err instanceof Error && (err.name === 'Canceled' || err.message === 'Canceled');
      if (!cancelled || i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

async function codeActionsFor(
  doc: vscode.TextDocument,
  diagnostic: vscode.Diagnostic,
): Promise<vscode.CodeAction[]> {
  const result = await requestCodeActions(doc, diagnostic);
  // kind crosses the RPC boundary as a CodeActionKind, whose toString() is not
  // the kind's value: read .value instead of stringifying it.
  const kindValue = (action: vscode.CodeAction): string =>
    typeof action.kind === 'string' ? action.kind : (action.kind?.value ?? '');
  return (result ?? []).filter(
    (a): a is vscode.CodeAction => 'edit' in a && kindValue(a as vscode.CodeAction).startsWith('quickfix'),
  );
}

/** A closed file's edit lands on disk asynchronously: poll, rather than race it. */
async function textOf(file: string, want: (text: string) => boolean, timeoutMs = 5000): Promise<string> {
  const start = Date.now();
  let text = await fsp.readFile(file, 'utf8');
  while (Date.now() - start < timeoutMs) {
    if (want(text)) return text;
    await new Promise((r) => setTimeout(r, 100));
    text = await fsp.readFile(file, 'utf8');
  }
  return text;
}

/**
 * The Quick Fix (registered in brokenRefCodeAction.ts) and the command's apply
 * step (fixBrokenRefsCommand.ts, driven through its _test seam) against real
 * files: the rewrite itself is computeRefEdits', and the picker's own rules are
 * pinned by the unit tests in src/test/editor/brokenRefs.test.ts. What is
 * pinned here is the wiring -- that the fix is offered only when a file of that
 * name exists, that only a name with exactly one candidate is preferred, and
 * that applying it writes the new path.
 */
describe('Fix Broken References — Quick Fix and command', () => {
  // Every name in this suite carries the extension host's pid. This build
  // sometimes opens a second window whose host runs the same suite at the same
  // time (both windows inherit --extensionTestsPath), and a shared folder would
  // let one run's before() hook delete the other's fixtures mid-test -- while a
  // shared file name would make the workspace-wide lookup behind the fix find
  // two files and legitimately answer "several candidates".
  const tag = `${process.pid}`;
  const name = (base: string, ext: string): string => `${base}-${tag}.${ext}`;
  const dir = path.resolve(__dirname, '..', '..', 'test-dita-file', `__fix-broken-refs-e2e-${tag}`);
  const abs = (...rel: string[]) => path.join(dir, ...rel);
  const write = async (rel: string, text: string): Promise<void> => {
    const file = abs(rel);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(file, text);
  };

  before(async () => {
    const ext = vscode.extensions.getExtension(EXTENSION_ID);
    await ext?.activate();
    await fsp.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    await fsp.mkdir(dir, { recursive: true });
    await fsp.mkdir(abs('submodule'), { recursive: true });
    await write('.gitmodules', '[submodule "mod"]\n\tpath = submodule\n');
  });

  after(async () => {
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    await fsp.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('offers the one file of that name as the preferred fix, and applying it rewrites the reference', async () => {
    const only = name('only', 'dita');
    await write(
      'unique/topics/a.dita',
      `<topic id="a"><title>A</title><body>\n  <p><xref href="old/${only}"/></p>\n  <p><xref href="old/${only}#t/x"/></p>\n</body></topic>\n`,
    );
    await write(`unique/moved/${only}`, '<topic id="o"><title>O</title></topic>\n');

    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs('unique/topics/a.dita')));
    await vscode.window.showTextDocument(doc);
    await waitFor(() => missingFileDiagnostics(doc.uri).length > 0);

    // The fix looks the name up with findFiles, so the workspace search has to
    // see the fixture. A folder written from outside VS Code reaches the search
    // index a moment later, so poll instead of racing it.
    let seen: vscode.Uri[] = [];
    for (let i = 0; i < 40 && seen.length === 0; i++) {
      seen = await vscode.workspace.findFiles(`**/${only}`, '**/{node_modules,.git}/**');
      if (seen.length === 0) await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(seen.length, 1, `findFiles saw: ${seen.map((u) => u.fsPath).join(', ') || 'nothing'}`);
    const diagnostics = missingFileDiagnostics(doc.uri);
    assert.strictEqual(diagnostics.length, 2, 'one per reference: the fix groups them, the diagnostic does not');

    const actions = await codeActionsFor(doc, diagnostics[0]);
    assert.strictEqual(actions.length, 1, actions.map((a) => a.title).join(', '));
    const [fix] = actions;
    assert.ok(fix.title.includes(only), `expected the fix to name the file, got: ${fix.title}`);
    assert.strictEqual(fix.isPreferred, true, 'exactly one file of that name is the answer, so Enter picks it');
    assert.ok(fix.edit, 'the fix must carry its edit');

    assert.strictEqual(await vscode.workspace.applyEdit(fix.edit as vscode.WorkspaceEdit), true);
    const rewritten = doc.getText();
    assert.ok(rewritten.includes(`href="../moved/${only}"`), rewritten);
    assert.ok(rewritten.includes(`href="../moved/${only}#t/x"`), 'the fragment is kept');

    // Leave the editor clean before the next case reads its own file.
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  it('offers every file of that name when there are several, and preselects none of them', async () => {
    const twin = name('twin', 'dita');
    await write(
      'twin/topics/b.dita',
      `<topic id="b"><title>B</title><body>\n  <p><xref href="gone/${twin}"/></p>\n</body></topic>\n`,
    );
    await write(`twin/one/${twin}`, '<topic id="t1"><title>1</title></topic>\n');
    await write(`twin/two/${twin}`, '<topic id="t2"><title>2</title></topic>\n');

    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs('twin/topics/b.dita')));
    await vscode.window.showTextDocument(doc);
    await waitFor(() => missingFileDiagnostics(doc.uri).length > 0);

    const actions = await codeActionsFor(doc, missingFileDiagnostics(doc.uri)[0]);
    assert.strictEqual(actions.length, 2, actions.map((a) => a.title).join(', '));
    assert.deepStrictEqual(
      actions.filter((a) => a.isPreferred).length,
      0,
      'two files of that name is a question, not a default',
    );

    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  it('skips a closed GBK topic without rewriting its bytes, and still repairs a UTF-8 control', async () => {
    const only = name('gbk-target', 'dita');
    const gbkName = name('gbk-topic', 'dita');
    const utf8Name = name('utf8-control', 'dita');
    const dirRel = 'encoding-fix';
    const gbkPath = abs(`${dirRel}/topics/${gbkName}`);
    const utf8Path = abs(`${dirRel}/topics/${utf8Name}`);
    const ref = `old/${only}`;
    const gbkBytes = Buffer.concat([
      Buffer.from(`<?xml version="1.0" encoding="GBK"?>\n<topic id="gbk"><title>`, 'ascii'),
      Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
      Buffer.from(`</title><body>\n  <p><xref href="${ref}"/></p>\n</body></topic>\n`, 'ascii'),
    ]);
    await fsp.mkdir(path.dirname(gbkPath), { recursive: true });
    await fsp.writeFile(gbkPath, gbkBytes);
    await write(
      `${dirRel}/topics/${utf8Name}`,
      `<topic id="utf8"><title>中文</title><body>\n  <p><xref href="${ref}"/></p>\n</body></topic>\n`,
    );
    await write(`${dirRel}/moved/${only}`, '<topic id="moved"><title>Moved</title></topic>\n');

    // The candidate index is backed by the workspace search: wait for it to see the moved file.
    let seen: vscode.Uri[] = [];
    for (let i = 0; i < 40 && seen.length === 0; i++) {
      seen = await vscode.workspace.findFiles(`**/${only}`, '**/{node_modules,.git}/**');
      if (seen.length === 0) await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(seen.length, 1, `findFiles saw: ${seen.map((u) => u.fsPath).join(', ') || 'nothing'}`);

    const api = vscode.extensions.getExtension(EXTENSION_ID)?.exports as {
      _test: {
        fixBrokenRefs: (opts: { scope: string }) => Promise<{
          updated: number;
          files: number;
          skipped: Array<{ path: string; reason: string }>;
        }>;
      };
    };
    const result = await api._test.fixBrokenRefs({ scope: abs(dirRel) });

    assert.strictEqual(result.updated, 1, 'only the UTF-8 control is repaired');
    assert.strictEqual(result.files, 1);
    const skipped = result.skipped.find((s) => path.normalize(s.path) === path.normalize(gbkPath));
    assert.ok(skipped, `expected the GBK topic in skipped, got: ${JSON.stringify(result.skipped)}`);
    assert.strictEqual(skipped!.reason, 'not-utf8');

    const after = await fsp.readFile(gbkPath);
    assert.deepStrictEqual(after, gbkBytes, 'the GBK file bytes must be unchanged');
    assert.ok(!after.includes(Buffer.from([0xef, 0xbf, 0xbd])), 'must not contain U+FFFD bytes');
    assert.ok(after.includes(Buffer.from([0xd6, 0xd0, 0xce, 0xc4])), 'the GBK Chinese text must survive');

    const control = await textOf(utf8Path, (text) => text.includes(`moved/${only}`));
    assert.ok(control.includes(`href="../moved/${only}"`), control);
  });

  it('offers no Quick Fix for an open GBK topic and leaves its bytes unchanged', async () => {
    const only = name('gbk-quickfix-target', 'dita');
    const gbkName = name('gbk-quickfix-topic', 'dita');
    const dirRel = 'encoding-quickfix';
    const gbkPath = abs(`${dirRel}/topics/${gbkName}`);
    const ref = `old/${only}`;
    const gbkBytes = Buffer.concat([
      Buffer.from(`<?xml version="1.0" encoding="GBK"?>\n<topic id="gbk"><title>`, 'ascii'),
      Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
      Buffer.from(`</title><body>\n  <p><xref href="${ref}"/></p>\n</body></topic>\n`, 'ascii'),
    ]);
    await fsp.mkdir(path.dirname(gbkPath), { recursive: true });
    await fsp.writeFile(gbkPath, gbkBytes);
    await write(`${dirRel}/moved/${only}`, '<topic id="moved"><title>Moved</title></topic>\n');

    let seen: vscode.Uri[] = [];
    for (let i = 0; i < 40 && seen.length === 0; i++) {
      seen = await vscode.workspace.findFiles(`**/${only}`, '**/{node_modules,.git}/**');
      if (seen.length === 0) await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(seen.length, 1, `findFiles saw: ${seen.map((u) => u.fsPath).join(', ') || 'nothing'}`);

    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(gbkPath));
    await vscode.window.showTextDocument(doc);
    await waitFor(() => missingFileDiagnostics(doc.uri).length > 0);

    const actions = await codeActionsFor(doc, missingFileDiagnostics(doc.uri)[0]);
    assert.strictEqual(actions.length, 0, actions.map((a) => a.title).join(', '));

    const after = await fsp.readFile(gbkPath);
    assert.deepStrictEqual(after, gbkBytes, 'the GBK file bytes must be unchanged');
    assert.ok(!after.includes(Buffer.from([0xef, 0xbf, 0xbd])), 'must not contain U+FFFD bytes');

    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  it('does not preselect or apply a same-named file for a target inside a git submodule', async () => {
    const only = name('submodule-target', 'dita');
    const refRel = `submodule-case/topics/ref-${tag}.dita`;
    const refPath = abs(refRel);
    await write(
      refRel,
      `<topic id="r"><title>R</title><body>\n  <p><xref href="../../submodule/${only}"/></p>\n</body></topic>\n`,
    );
    await write(`elsewhere/${only}`, '<topic id="c"><title>C</title></topic>\n');

    let seen: vscode.Uri[] = [];
    for (let i = 0; i < 40 && seen.length === 0; i++) {
      seen = await vscode.workspace.findFiles(`**/${only}`, '**/{node_modules,.git}/**');
      if (seen.length === 0) await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(seen.length, 1, `findFiles saw: ${seen.map((u) => u.fsPath).join(', ') || 'nothing'}`);

    const api = vscode.extensions.getExtension(EXTENSION_ID)?.exports as {
      _test: {
        fixBrokenRefs: (opts: { scope: string }) => Promise<{
          proposals: Array<{ target: string; kind: string; candidates: string[]; preselect?: string; protected?: boolean }>;
          updated: number;
          files: number;
        }>;
      };
    };
    const result = await api._test.fixBrokenRefs({ scope: abs('submodule-case') });

    assert.strictEqual(result.proposals.length, 1);
    assert.strictEqual(result.proposals[0].protected, true, 'a target inside a git submodule is protected');
    assert.strictEqual(result.proposals[0].preselect, undefined, 'a same-named file of this repository must not be preselected');
    assert.strictEqual(result.updated, 0);
    assert.strictEqual(result.files, 0);
    const after = await fsp.readFile(refPath, 'utf8');
    assert.ok(after.includes(`../../submodule/${only}`), after);
  });

  it('offers no Quick Fix for a target inside a git submodule', async () => {
    const only = name('submodule-quickfix-target', 'dita');
    const refRel = `submodule-quickfix/topics/ref-${tag}.dita`;
    await write(
      refRel,
      `<topic id="r"><title>R</title><body>\n  <p><xref href="../../submodule/${only}"/></p>\n</body></topic>\n`,
    );
    await write(`elsewhere/${only}`, '<topic id="c"><title>C</title></topic>\n');

    let seen: vscode.Uri[] = [];
    for (let i = 0; i < 40 && seen.length === 0; i++) {
      seen = await vscode.workspace.findFiles(`**/${only}`, '**/{node_modules,.git}/**');
      if (seen.length === 0) await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(seen.length, 1, `findFiles saw: ${seen.map((u) => u.fsPath).join(', ') || 'nothing'}`);

    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs(refRel)));
    await vscode.window.showTextDocument(doc);
    await waitFor(() => missingFileDiagnostics(doc.uri).length > 0);

    const actions = await codeActionsFor(doc, missingFileDiagnostics(doc.uri)[0]);
    assert.strictEqual(actions.length, 0, actions.map((a) => a.title).join(', '));

    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  it('scans .bookmap and .xml files for broken references', async () => {
    const only = name('extra-ext-target', 'dita');
    const bookmap = name('extra-book', 'bookmap');
    const xml = name('extra-xml', 'xml');
    const dirRel = 'extra-extensions';
    await write(
      `${dirRel}/${bookmap}`,
      `<bookmap><chapter href="old/${only}"/></bookmap>\n`,
    );
    await write(
      `${dirRel}/${xml}`,
      `<map><topicref href="old/${only}"/></map>\n`,
    );
    await write(`${dirRel}/new/${only}`, '<topic id="new"><title>New</title></topic>\n');

    let seen: vscode.Uri[] = [];
    for (let i = 0; i < 40 && seen.length === 0; i++) {
      seen = await vscode.workspace.findFiles(`**/${only}`, '**/{node_modules,.git}/**');
      if (seen.length === 0) await new Promise((r) => setTimeout(r, 200));
    }
    assert.strictEqual(seen.length, 1, `findFiles saw: ${seen.map((u) => u.fsPath).join(', ') || 'nothing'}`);

    const api = vscode.extensions.getExtension(EXTENSION_ID)?.exports as {
      _test: { fixBrokenRefs: (opts: { scope: string }) => Promise<{ updated: number; files: number }> };
    };
    const result = await api._test.fixBrokenRefs({ scope: abs(dirRel) });

    assert.strictEqual(result.updated, 2);
    assert.strictEqual(result.files, 2);
    const bookmapText = await textOf(abs(`${dirRel}/${bookmap}`), (text) => text.includes(`new/${only}`));
    assert.ok(bookmapText.includes(`href="new/${only}"`), bookmapText);
    const xmlText = await textOf(abs(`${dirRel}/${xml}`), (text) => text.includes(`new/${only}`));
    assert.ok(xmlText.includes(`href="new/${only}"`), xmlText);
  });

  it('repairs a folder that moved, in one edit, across the files that reference it', async () => {
    const one = name('one', 'dita');
    const two = name('two', 'dita');
    const topic = name('topic', 'dita');
    const map = name('map', 'ditamap');
    await write(
      `moved-folder/${map}`,
      `<map>\n  <topicref href="old/${one}"/>\n  <topicref href="old/${two}"/>\n</map>\n`,
    );
    await write(
      `moved-folder/${topic}`,
      `<topic id="t"><title>T</title><body>\n  <p><xref href="old/${one}#t/x"/></p>\n</body></topic>\n`,
    );
    await write(`moved-folder/new/${one}`, '<topic id="one"><title>One</title></topic>\n');
    await write(`moved-folder/new/${two}`, '<topic id="two"><title>Two</title></topic>\n');

    const api = vscode.extensions.getExtension(EXTENSION_ID)?.exports as {
      _test: { fixBrokenRefs: (opts: { scope: string }) => Promise<{ updated: number; files: number }> };
    };
    const result = await api._test.fixBrokenRefs({ scope: abs('moved-folder') });

    // One missing-file diagnostic per reference, two targets: the batch is one
    // edit over the two files that hold the three references.
    assert.strictEqual(result.updated, 3);
    assert.strictEqual(result.files, 2);
    const mapText = await textOf(abs(`moved-folder/${map}`), (text) => text.includes(`new/${two}`));
    assert.ok(mapText.includes(`href="new/${one}"`), mapText);
    assert.ok(mapText.includes(`href="new/${two}"`), mapText);
    const topicText = await textOf(abs(`moved-folder/${topic}`), (text) => text.includes(`new/${one}`));
    assert.ok(topicText.includes(`href="new/${one}#t/x"`), topicText);
  });
});
