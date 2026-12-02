import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/check-core-jsdoc.mjs fails for a stable name of @dita-viewer/core with no JSDoc summary (DESIGN.md 5.4, 5.6).
// These cases run it on small packages, so what counts as a summary is stated here and not only in the script.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-core-jsdoc.mjs');

interface Tiers {
  runtime?: string[];
  types?: string[];
  subpath?: Record<string, string[]>;
}

describe('scripts/check-core-jsdoc.mjs', function () {
  // Each case starts a node process that creates a TypeScript program.
  this.timeout(60000);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'core-jsdoc-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  const pack = (index: string, tiers: Tiers, extra: Record<string, string> = {}): void => {
    const exports: Record<string, { types: string }> = { '.': { types: './dist/index.d.ts' } };
    for (const [key, file] of Object.entries(extra)) exports[key] = { types: file };
    write('package.json', JSON.stringify({ name: 'fixture', exports }));
    write('dist/index.d.ts', index);
    write('dist/apiTiers.js', `module.exports = ${JSON.stringify({ STABLE_RUNTIME: tiers.runtime ?? [], STABLE_TYPES: tiers.types ?? [], STABLE_SUBPATH: tiers.subpath ?? {} })};`);
  };
  const run = () => spawnSync(process.execPath, [SCRIPT, '--package', dir], { encoding: 'utf8' });
  const fails = (...patterns: RegExp[]): void => {
    const r = run();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    for (const p of patterns) assert.ok(p.test(r.stderr), r.stderr);
  };

  it('passes when every stable name has a summary, and ignores a name that is not stable', () => {
    pack(
      `/** Renders it. */
export declare function render(o: Opts): string;
/** What render takes. */
export interface Opts { mode: string; }
export declare function helper(): void;
`,
      { runtime: ['render'], types: ['Opts'] },
    );
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /2 stable names/);
  });

  it('fails for a function with no comment and names it with its file and line', () => {
    pack(`export declare function render(): string;\n`, { runtime: ['render'] });
    fails(/render: no JSDoc summary \(dist\/index\.d\.ts:1\)/);
  });

  it('fails for an interface whose members are documented but which has no summary of its own', () => {
    pack(`export interface Opts {\n  /** the mode */\n  mode: string;\n}\n`, { types: ['Opts'] });
    fails(/Opts: no JSDoc summary/);
  });

  it('fails for a type alias and a const with no comment', () => {
    pack(`export type Mode = 'a' | 'b';\nexport declare const LIMIT: 5;\n`, { runtime: ['LIMIT'], types: ['Mode'] });
    fails(/Mode: no JSDoc summary/, /LIMIT: no JSDoc summary/);
  });

  it('does not take a comment that holds only tags as a summary', () => {
    pack(`/** @deprecated */\nexport declare function render(): string;\n`, { runtime: ['render'] });
    fails(/render: no JSDoc summary/);
  });

  it('follows a re-export to the declaration that carries the comment', () => {
    pack(`export { render } from './impl';\n`, { runtime: ['render'] });
    write('dist/impl.d.ts', `/** Renders it. */\nexport declare function render(): string;\n`);
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
  });

  it('reads a name that only a subpath entry exports', () => {
    pack(`/** Renders it. */\nexport declare function render(): string;\n`, { runtime: ['render'], subpath: { './portable': ['createEngine'] } }, { './portable': './dist/portable.d.ts' });
    write('dist/portable.d.ts', `export declare function createEngine(): void;\n`);
    fails(/createEngine: no JSDoc summary \(dist\/portable\.d\.ts:1\)/);
    write('dist/portable.d.ts', `/** Makes an engine. */\nexport declare function createEngine(): void;\n`);
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
  });

  it('checks the members of Engine that are not deprecated, and skips the deprecated ones', () => {
    const engine = (members: string) => `/** Renders it. */\nexport declare function render(): string;\n/** An engine. */\nexport interface Engine {\n${members}\n}\n`;
    pack(engine('  readonly platform: string;\n  render: () => string;'), { runtime: ['render'] });
    fails(/Engine\.platform: no JSDoc summary/, /Engine\.render: no JSDoc summary/);

    // a comment that holds only @deprecated is not a summary, but a deprecated member is not checked at all
    pack(engine('  /** The platform. */\n  readonly platform: string;\n  /** @deprecated Use asInternal(engine).old. */\n  old: () => void;\n  /** Renders it. */\n  render: () => string;'), { runtime: ['render'] });
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /2 stable Engine members/);
  });

  it('fails for a stable name that no entry exports', () => {
    pack(`/** Renders it. */\nexport declare function render(): string;\n`, { runtime: ['render', 'gone'] });
    fails(/gone: a stable name that no entry exports/);
  });
});
