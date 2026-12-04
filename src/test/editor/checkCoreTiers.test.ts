import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/check-core-tiers.mjs holds the API tiers of @dita-viewer/core to the built declarations (DESIGN.md 5.4).
// The types have no run-time form, so this is the only place they are classified; these cases run it on small
// packages so that each way a tier can drift is shown to be caught.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-core-tiers.mjs');

interface Tiers {
  runtime?: string[];
  types?: string[];
  subpath?: Record<string, string[]>;
}

describe('scripts/check-core-tiers.mjs', function () {
  // Each case starts a node process that creates a TypeScript program.
  this.timeout(60000);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'core-tiers-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  /** A package with a root entry and its internal twin, and the stable lists. */
  const pack = (index: string, internal: string, tiers: Tiers, extraExports: Record<string, string> = {}): void => {
    const exports: Record<string, { types: string }> = { '.': { types: './dist/index.d.ts' }, './internal': { types: './dist/internal.d.ts' } };
    for (const [key, file] of Object.entries(extraExports)) exports[key] = { types: file };
    write('package.json', JSON.stringify({ name: 'fixture', exports }));
    write('dist/index.d.ts', index);
    write('dist/internal.d.ts', internal);
    write('test/fixtures/obsidian-dita-imports.json', JSON.stringify({ measuredAt: 'fixture', runtime: [], types: [] }));
    write('dist/apiTiers.js', `module.exports = ${JSON.stringify({ STABLE_RUNTIME: tiers.runtime ?? [], STABLE_TYPES: tiers.types ?? [], STABLE_SUBPATH: tiers.subpath ?? {} })};`);
  };
  const run = () => spawnSync(process.execPath, [SCRIPT, '--package', dir], { encoding: 'utf8' });
  const fails = (pattern: RegExp): void => {
    const r = run();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    assert.ok(pattern.test(r.stderr), r.stderr);
  };

  const GOOD_INDEX = `export declare function render(o: Opts): string;
export interface Opts { mode: Mode; }
export type Mode = 'a' | 'b';
export declare function helper(): void;
export interface Hidden { x: number; }
`;
  const GOOD_INTERNAL = `export { helper } from './index';
export type { Hidden } from './index';
`;
  const GOOD: Tiers = { runtime: ['render'], types: ['Mode', 'Opts'] };

  it('passes on a package whose stable names and internal twin cover every export', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, GOOD);
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(/1 stable run-time names, 2 stable types/.test(r.stdout), r.stdout);
  });

  it('reports a new export that is in neither tier', () => {
    pack(GOOD_INDEX + 'export declare function fresh(): void;\n', GOOD_INTERNAL, GOOD);
    fails(/'fresh' is in neither tier/);
  });

  it('reports a name that is both stable and exported by the internal entry', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL + "export { render } from './index';\n", GOOD);
    fails(/'render' is stable.*also exported by \.\/internal/);
  });

  it('reports a stable signature that mentions an internal type, with the path to it', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, { runtime: ['render'], types: ['Mode'] });
    fails(/stable signature reaches internal 'Opts': render -> Opts/);
  });

  it('follows a type through its members: a stable function reaches an internal type two steps away', () => {
    pack(
      `export declare function f(o: Outer): void;
export interface Outer { inner: Inner; }
export interface Inner { deep: Deepest; }
export interface Deepest { n: number; }
`,
      "export type { Deepest } from './index';\n",
      { runtime: ['f'], types: ['Inner', 'Outer'] },
    );
    fails(/reaches internal 'Deepest': f -> Outer -> Inner -> Deepest/);
  });

  it('follows a `typeof` query to an internal constant', () => {
    pack(
      `export declare const KINDS: readonly ["a", "b"];
export type Kind = (typeof KINDS)[number];
export declare function f(k: Kind): void;
`,
      "export { KINDS } from './index';\n",
      { runtime: ['f'], types: ['Kind'] },
    );
    fails(/reaches internal 'KINDS': f -> Kind -> KINDS/);
  });

  it('follows an import type, which is how a declaration file names a type it does not import', () => {
    write('dist/hidden.d.ts', 'export interface Inner { n: number; }\n');
    pack(
      `export declare function f(o: import('./hidden').Inner): void;\nexport type { Inner } from './hidden';\n`,
      "export type { Inner } from './hidden';\n",
      { runtime: ['f'] },
    );
    fails(/reaches internal 'Inner': f -> Inner/);
  });

  it('reports a stable signature that mentions an internal type the root does not export', () => {
    write('dist/hidden.d.ts', 'export interface Inner { n: number; }\n');
    pack("export declare function f(o: import('./hidden').Inner): void;\n", "export type { Inner } from './hidden';\n", { runtime: ['f'] });
    fails(/reaches internal 'Inner': f -> Inner/);
  });

  it('follows a heritage clause', () => {
    pack(
      `export declare function f(o: Child): void;
export interface Child extends Base { c: number; }
export interface Base { b: number; }
`,
      "export type { Base } from './index';\n",
      { runtime: ['f'], types: ['Child'] },
    );
    fails(/reaches internal 'Base'/);
  });

  it('reports a stable type that no stable signature mentions', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL.replace("export type { Hidden } from './index';\n", ''), { runtime: ['render'], types: ['Hidden', 'Mode', 'Opts'] });
    fails(/'Hidden' is in STABLE_TYPES but no stable run-time name's signature mentions it/);
  });

  it('reports a stable name that nothing exports', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, { runtime: ['render', 'ghost'], types: ['Mode', 'Opts'] });
    fails(/'ghost' is in a stable list of apiTiers.ts and exported by no entry/);
  });

  it('fails when the obsidian-dita imports fixture is missing, instead of skipping the check', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, GOOD);
    rmSync(join(dir, 'test', 'fixtures', 'obsidian-dita-imports.json'));
    fails(/obsidian-dita-imports\.json is missing/);
  });

  it('reports a name that obsidian-dita imports when it is not stable', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, GOOD);
    write('test/fixtures/obsidian-dita-imports.json', JSON.stringify({ measuredAt: 'abc1234', runtime: ['render', 'helper'], types: [] }));
    fails(/obsidian-dita imports 'helper' \(abc1234\), which is not stable/);
  });

  it('does not ask for a value that /portable exports only as a type to be placed there', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, GOOD, { './portable': './dist/portable.d.ts', './portable/internal': './dist/portableInternal.d.ts' });
    // /portable re-exports the whole root as types; `helper` has no run-time path there, so only the root classifies it.
    write('dist/portable.d.ts', "export type * from './index';\nexport declare function pure(): void;\n");
    write('dist/portableInternal.d.ts', "export { pure } from './portable';\nexport type { Hidden } from './index';\n");
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
  });

  it('reports a /portable export that its internal twin does not cover', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, GOOD, { './portable': './dist/portable.d.ts', './portable/internal': './dist/portableInternal.d.ts' });
    write('dist/portable.d.ts', "export type * from './index';\nexport declare function pure(): void;\n");
    write('dist/portableInternal.d.ts', "export type { Hidden } from './index';\n");
    fails(/\.\/portable: 'pure' is in neither tier/);
  });

  it('reports an entry that has no internal twin', () => {
    pack(GOOD_INDEX, GOOD_INTERNAL, GOOD, { './portable': './dist/portable.d.ts' });
    write('dist/portable.d.ts', "export type * from './index';\n");
    fails(/entry \.\/portable has no internal twin \.\/portable\/internal/);
  });
});
