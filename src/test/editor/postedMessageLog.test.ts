import * as assert from 'assert';
import Module = require('module');
import * as esbuild from 'esbuild';
import { rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

// The log of host-to-webview messages exists for the integration suite. It
// holds whole rendered pages and grows with every cursor move, so an installed
// extension must not keep it. Loads the REAL provider module, with vscode
// stubbed, as reverseSyncWiring.test.ts does.
type Loader = (request: string, ...rest: unknown[]) => unknown;
type ProviderModule = typeof import('../../editor/DitaViewerProvider');

describe('posted-message log', function () {
  this.timeout(60000);

  it('keeps nothing unless the integration suite turned it on', async () => {
    const out = join(tmpdir(), `dita-posted-log-${process.pid}.cjs`);
    await esbuild.build({
      entryPoints: [resolve(__dirname, '..', '..', '..', 'src/editor/DitaViewerProvider.ts')],
      outfile: out, bundle: true, format: 'cjs', platform: 'node', external: ['vscode'], logLevel: 'silent',
    });
    const anything = (): unknown => new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' || typeof prop === 'symbol' ? undefined : anything()),
      apply: () => anything(),
      construct: () => anything() as object,
    });
    const stub = Object.setPrototypeOf({ __esModule: true }, new Proxy(Object.create(null) as object, {
      get: (_t, prop) => (typeof prop === 'symbol' ? undefined : anything()),
    })) as object;
    const loader = Module as unknown as { _load: Loader };
    const realLoad = loader._load;
    loader._load = (request: string, ...rest: unknown[]) => (request === 'vscode' ? stub : realLoad.call(Module, request, ...rest));
    try {
      const provider = require(out) as ProviderModule;
      provider.recordPostedMessageForTesting('file:///a.dita', { type: 'updateContent', html: '<p/>' });
      assert.strictEqual(provider.getPostedMessagesForTesting('file:///a.dita'), undefined);
    } finally {
      loader._load = realLoad;
      rmSync(out, { force: true });
    }
  });
});
