import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/typecheck-examples.cjs is the gate that keeps every example inside the workspace rules
// (DESIGN.md 5.7): it has to fail on an example that sits outside them, not only on a type error.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'typecheck-examples.cjs');

describe('scripts/typecheck-examples.cjs', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'examples-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const run = (): { code: number | null; out: string } => {
    const r = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, EXAMPLES_ROOT: root }, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const goodPackage = (name: string): void => {
    write(`${name}/package.json`, JSON.stringify({ name: `example-${name}`, private: true, dependencies: { '@dita-viewer/core': '*' } }));
    write(`${name}/tsconfig.json`, JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'ES2022' }, files: ['a.ts'] }));
    write(`${name}/a.ts`, 'export const a: number = 1;\n');
  };

  it('passes with no examples, and with the sample project beside them', () => {
    write('sample/guide.ditamap', '<map/>');
    assert.strictEqual(run().code, 0);
  });

  it('passes on a well-formed example', () => {
    goodPackage('cli');
    assert.strictEqual(run().code, 0);
  });

  it('fails on a type error, naming the example', () => {
    goodPackage('cli');
    write('cli/a.ts', 'export const a: number = "no";\n');
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('cli: typecheck failed'), r.out);
  });

  it('fails on a directory that is not a package, so an example cannot sit outside the gate', () => {
    write('stray/a.ts', 'export const a = 1;\n');
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('stray: no package.json'), r.out);
  });

  it('fails on an example that is not private, one that lacks the core dependency and one without a tsconfig', () => {
    write('a/package.json', JSON.stringify({ name: 'a', dependencies: { '@dita-viewer/core': '*' } }));
    write('a/tsconfig.json', '{}');
    write('b/package.json', JSON.stringify({ name: 'b', private: true, dependencies: { '@dita-viewer/core': '^0.6.1' } }));
    write('b/tsconfig.json', '{}');
    write('c/package.json', JSON.stringify({ name: 'c', private: true, dependencies: { '@dita-viewer/core': '*' } }));
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('a: package.json must have "private": true'), r.out);
    assert.ok(r.out.includes('b: dependencies must have'), r.out);
    assert.ok(r.out.includes('c: no tsconfig.json'), r.out);
  });

  it('fails on an import of an internal entry of core, whatever the form, and names the file', () => {
    for (const [i, line] of [
      "import { x } from '@dita-viewer/core/internal';",
      "import type { T } from \"@dita-viewer/core/portable/internal\";",
      "const m = require('@dita-viewer/core/internal');",
      "const m = await import('@dita-viewer/core/portable/internal');",
    ].entries()) {
      rmSync(join(root, 'cli'), { recursive: true, force: true });
      goodPackage('cli');
      write('cli/src/deep/b.mjs', line + '\n');
      const r = run();
      assert.strictEqual(r.code, 1, `form ${i}: ${r.out}`);
      assert.ok(r.out.includes('cli: src/deep/b.mjs imports an internal entry'), `form ${i}: ${r.out}`);
    }
  });

  it('allows the stable entries, and ignores dist/ and expected/', () => {
    goodPackage('cli');
    write('cli/b.ts', "export { a } from '@dita-viewer/core';\nexport { n } from '@dita-viewer/core/node';\n");
    write('cli/dist/c.js', "require('@dita-viewer/core/internal');\n");
    write('cli/expected/d.js', "require('@dita-viewer/core/internal');\n");
    const r = run();
    assert.ok(!r.out.includes('internal entry'), r.out);
  });
});
