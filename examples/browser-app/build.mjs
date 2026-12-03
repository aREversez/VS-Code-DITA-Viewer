// Typecheck, then bundle src/app.ts for the browser into dist/ (app.js, index.html, dita-content.css).
//
// Two things keep Node out of the page. tsconfig.json has no Node types and no Node lib, so a `node:` import
// does not typecheck; and esbuild runs with platform "browser", where a Node built-in that survives to the
// bundle is an error, not a warning. verify.mjs then looks at the bundle and at the requests the page makes.

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const dist = join(here, 'dist');

const tsc = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--noEmit', '-p', here], { stdio: 'inherit' });
if (tsc.status !== 0) process.exit(1);

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
await build({
  entryPoints: [join(here, 'src', 'app.ts')],
  outfile: join(dist, 'app.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  logLevel: 'info',
});
copyFileSync(join(here, 'index.html'), join(dist, 'index.html'));
copyFileSync(require.resolve('@dita-viewer/core/styles/dita-content.css'), join(dist, 'dita-content.css'));
