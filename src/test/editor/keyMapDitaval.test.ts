import * as assert from 'assert';
import Module = require('module');
import { mkdtempSync, writeFileSync, rmSync, utimesSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// The preview substitutes key text on the host, so the .ditaval chosen in the
// Filter panel has to reach buildKeyMap: hiding in the webview cannot undo the
// text of an excluded definition. Loads the REAL keyMap.ts against a stand-in
// for vscode, as keyMapContext.test.ts does.
type Loader = (request: string, ...rest: unknown[]) => unknown;
type KeyMapModule = typeof import('../../editor/keyMap');
type DocUri = Parameters<KeyMapModule['buildKeyMap']>[0];

describe('buildKeyMap under a DITAVAL', () => {
  let root: string;
  let topic: DocUri;
  let ditaval: string;
  let keyMap: KeyMapModule;
  const internals = Module as unknown as { _load: Loader };
  const originalLoad = internals._load;

  const kd = (audience: string, value: string) =>
    `<keydef keys="product" audience="${audience}"><topicmeta><keywords><keyword>${value}</keyword></keywords></topicmeta></keydef>`;
  const exclude = (audience: string) => `<val><prop att="audience" val="${audience}" action="exclude"/></val>`;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'keymap-ditaval-'));
    const vscodeStub = {
      Uri: { file: (p: string) => ({ fsPath: p }) },
      workspace: {
        getWorkspaceFolder: () => ({ uri: { fsPath: root } }),
        workspaceFolders: [{ uri: { fsPath: root } }],
      },
    };
    internals._load = function (request: string, ...rest: unknown[]) {
      return request === 'vscode' ? vscodeStub : originalLoad.call(this, request, ...rest);
    };
    // A copy of its own: another test's may be cached, bound to that test's stand-in.
    delete require.cache[require.resolve('../../editor/keyMap')];
    keyMap = require('../../editor/keyMap') as KeyMapModule;
  });

  after(() => {
    internals._load = originalLoad;
    rmSync(root, { recursive: true, force: true });
  });

  beforeEach(() => {
    keyMap.clearKeyMapCache();
    writeFileSync(join(root, 'guide.ditamap'), `<map>${kd('admin', 'Console')}${kd('user', 'Portal')}</map>`);
    ditaval = join(root, 'user.ditaval');
    writeFileSync(ditaval, exclude('admin'));
    topic = { fsPath: join(root, 'a.dita') } as DocUri;
  });

  it('passes over an excluded definition, and keeps the filtered and unfiltered maps apart', () => {
    const plain = keyMap.buildKeyMap(topic);
    const filtered = keyMap.buildKeyMap(topic, ditaval);
    assert.strictEqual(plain.get('product'), 'Console');
    assert.strictEqual(filtered.get('product'), 'Portal');
    // The same Map each time: the render caches compare it by identity.
    assert.strictEqual(keyMap.buildKeyMap(topic), plain);
    assert.strictEqual(keyMap.buildKeyMap(topic, ditaval), filtered);
  });

  it('reads an edited .ditaval again', () => {
    assert.strictEqual(keyMap.buildKeyMap(topic, ditaval).get('product'), 'Portal');
    writeFileSync(ditaval, exclude('user'));
    const later = new Date(Date.now() + 5000);
    utimesSync(ditaval, later, later);
    assert.strictEqual(keyMap.buildKeyMap(topic, ditaval).get('product'), 'Console');
  });

  it('filters nothing for a .ditaval that is missing or not well-formed', () => {
    assert.strictEqual(keyMap.buildKeyMap(topic, join(root, 'gone.ditaval')).get('product'), 'Console');
    writeFileSync(ditaval, '<val><prop');
    assert.strictEqual(keyMap.buildKeyMap(topic, ditaval).get('product'), 'Console');
  });

  it('tells apart two maps whose keys differ only in the resource they point to', () => {
    const ref = (audience: string, href: string) => `<keydef keys="shared" audience="${audience}" href="${href}"/>`;
    writeFileSync(join(root, 'guide.ditamap'), `<map>${ref('admin', 'admin.dita')}${ref('user', 'user.dita')}</map>`);
    const plain = keyMap.buildKeyMap(topic);
    const filtered = keyMap.buildKeyMap(topic, ditaval);
    // Neither definition has text, so the values alone are equal.
    assert.strictEqual(plain.get('shared'), filtered.get('shared'));
    assert.strictEqual(keyMap.sameKeys(plain, filtered), false);
    assert.strictEqual(keyMap.sameKeys(plain, plain), true);
  });

  it('takes no text from excluded metadata inside a definition it keeps', () => {
    writeFileSync(join(root, 'guide.ditamap'), '<map><keydef keys="product"><topicmeta><keywords><keyword audience="admin">Console</keyword><keyword>Portal</keyword></keywords></topicmeta></keydef></map>');
    assert.strictEqual(keyMap.buildKeyMap(topic, ditaval).get('product'), 'Portal');
    assert.strictEqual(keyMap.buildKeyMap(topic).get('product'), 'Console');
  });
});
