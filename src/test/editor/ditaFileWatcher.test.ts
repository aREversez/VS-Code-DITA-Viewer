import * as assert from 'assert';
import Module = require('module');

// ditaFileWatcher.ts imports vscode at module scope, which the mocha process
// does not have (same approach as keyMapContext.test.ts). This loads the REAL
// module against a minimal stand-in and pins the extension rule that
// isWatchedDitaPath derives from DITA_FILE_GLOB, so a change to the glob's
// shape cannot silently break the rule the membership index's forgetUnwatched
// depends on.
type Loader = (request: string, ...rest: unknown[]) => unknown;
interface ModuleInternals {
  _load: Loader;
}
type WatcherModule = typeof import('../../editor/ditaFileWatcher');

describe('isWatchedDitaPath (real ditaFileWatcher.ts, vscode stubbed)', () => {
  let watcher: WatcherModule;
  const internals = Module as unknown as ModuleInternals;
  const originalLoad = internals._load;

  before(() => {
    // Loading touches one vscode member outside the predicate: sourceOverlayFeed
    // builds its emitter at module scope. The predicate itself calls nothing.
    const vscodeStub = {
      EventEmitter: class {
        event = (_listener: unknown) => ({ dispose(): void { /* nothing to undo */ } });
        fire(): void { /* no listeners behind the stub */ }
        dispose(): void { /* nothing to undo */ }
      },
    };
    internals._load = function (request: string, ...rest: unknown[]) {
      return request === 'vscode' ? vscodeStub : originalLoad.call(this, request, ...rest);
    };
    watcher = require('../../editor/ditaFileWatcher') as WatcherModule;
  });

  after(() => {
    internals._load = originalLoad;
  });

  it('hears about every extension the shared glob names, and nothing else', () => {
    // Every extension DITA_FILE_GLOB names, in either case and either separator.
    for (const ext of ['dita', 'ditamap', 'css', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp']) {
      assert.strictEqual(watcher.isWatchedDitaPath(`x/file.${ext}`), true, ext);
      assert.strictEqual(watcher.isWatchedDitaPath(`x\\file.${ext.toUpperCase()}`), true, ext);
    }
    // Extensions the glob does not name stay outside the watcher's hearing --
    // the neighbouring-extension traps (.xml key maps, .ditaval) included.
    for (const ext of ['xml', 'ditaval', 'svgz', 'webm', 'txt', 'ditamap2']) {
      assert.strictEqual(watcher.isWatchedDitaPath(`x/file.${ext}`), false, ext);
    }
  });

  it('derives the rule from the brace group the glob still names', () => {
    // The derivation slices the brace group out of the constant; if the glob
    // ever loses that shape, the most likely misforms throw at module load and
    // reach this test as loud SyntaxErrors -- this assertion documents the
    // shape the derivation expects.
    assert.match(watcher.DITA_FILE_GLOB, /\{[a-z0-9,]+\}$/);
  });
});
