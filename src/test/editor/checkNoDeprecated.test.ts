import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/check-no-deprecated.mjs keeps the extension off the names @dita-viewer/core has deprecated (DESIGN.md
// 5.5, step 5). The cases run it on a small project whose "core" and "other library" are folders, so what it
// catches and what it deliberately ignores is stated here.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-no-deprecated.mjs');

describe('scripts/check-no-deprecated.mjs', function () {
  this.timeout(60000);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'no-deprecated-'));
    write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'commonjs', types: [] }, include: ['src/**/*'] }));
    write(
      'lib/core/index.d.ts',
      `/** @deprecated Import from the internal entry. */
export declare const oldFn: (x: number) => number;
/** @deprecated Import from the internal entry. */
export type OldType = { a: string };
export declare const newFn: (x: number) => number;
export type NewType = { a: string };
`,
    );
    write('lib/core/internal.d.ts', 'export declare const oldFn: (x: number) => number;\nexport type OldType = { a: string };\n');
    write('lib/other/index.d.ts', '/** @deprecated Use something else. */\nexport declare const legacy: number;\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  const run = () => spawnSync(process.execPath, [SCRIPT, '--tsconfig', join(dir, 'tsconfig.json'), '--core', '/lib/core/'], { encoding: 'utf8' });

  it('fails on a call of a deprecated function and names the file and line', () => {
    write('src/a.ts', "import { oldFn } from '../lib/core';\nexport const y = oldFn(1);\n");
    const r = run();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /src[\\/]a\.ts:1:10 {2}'oldFn' is deprecated/);
    assert.match(r.stderr, /src[\\/]a\.ts:2:\d+ {2}'oldFn' is deprecated/);
    assert.match(r.stderr, /internal/);
  });

  it('fails on a deprecated type used only in a type position', () => {
    write('src/a.ts', "import type { OldType } from '../lib/core';\nexport const y: OldType = { a: '' };\n");
    const r = run();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /'OldType' is deprecated/);
  });

  it('passes on the stable names and on the same names imported from the internal entry', () => {
    write('src/a.ts', "import { newFn, type NewType } from '../lib/core';\nimport { oldFn, type OldType } from '../lib/core/internal';\nexport const y: NewType = { a: String(newFn(oldFn(1))) };\nexport type Z = OldType;\n");
    const r = run();
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /no use of a deprecated/);
  });

  it('ignores a deprecation that is not core\'s, and says how many it ignored', () => {
    write('src/a.ts', "import { legacy } from '../lib/other';\nexport const y = legacy;\n");
    const r = run();
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /\(2 other deprecation\(s\) ignored\)/);
  });

  it('checks test files too: it reads every file of the tsconfig', () => {
    write('src/test/t.ts', "import { oldFn } from '../../lib/core';\nexport const y = oldFn(1);\n");
    const r = run();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /src[\\/]test[\\/]t\.ts:1:10/);
  });

  describe('with more than one project', () => {
    const second = (): void => {
      write('tsconfig.extra.json', JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'ES2022', module: 'commonjs', types: [] }, include: ['extra/**/*', 'src/shared.ts'] }));
    };
    const runBoth = () =>
      spawnSync(process.execPath, [SCRIPT, '--tsconfig', join(dir, 'tsconfig.json'), '--tsconfig', join(dir, 'tsconfig.extra.json'), '--core', '/lib/core/'], { encoding: 'utf8' });

    it('reads every project given, and says which', () => {
      second();
      write('src/a.ts', "import { newFn } from '../lib/core';\nexport const y = newFn(1);\n");
      const r = runBoth();
      assert.strictEqual(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /in .*tsconfig\.json, .*tsconfig\.extra\.json /);
    });

    it('fails on a use that only the second project contains', () => {
      second();
      write('extra/b.ts', "import { oldFn } from '../lib/core';\nexport const y = oldFn(1);\n");
      assert.strictEqual(run().status, 0, 'the first project alone does not see the file');
      const r = runBoth();
      assert.strictEqual(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /extra[\\/]b\.ts:1:10 {2}'oldFn' is deprecated/);
    });

    it('reports a file that two projects contain once', () => {
      second();
      write('src/shared.ts', "import { oldFn } from '../lib/core';\nexport const y = oldFn(1);\n");
      const r = runBoth();
      assert.strictEqual(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /2 use\(s\) of a deprecated/);
    });
  });

  it('reads the tsconfig of every example under examples/ by default', function () {
    this.timeout(180000);
    const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    assert.ok(/examples[\\/]node-cli[\\/]tsconfig\.json/.test(r.stdout) && /examples[\\/]http-server[\\/]tsconfig\.json/.test(r.stdout), r.stdout);
  });
});
