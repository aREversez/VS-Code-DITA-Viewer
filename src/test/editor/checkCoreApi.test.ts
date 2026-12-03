import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/check-core-api.mjs pins the public surface of @dita-viewer/core (DESIGN.md 5.4, "API report").
// These cases run it on small declaration files, so what the report records is stated here and not only
// in the committed packages/core/api/*.api.txt, which would pass whatever the script printed.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-core-api.mjs');

describe('scripts/check-core-api.mjs', function () {
  // Every case starts a node process that creates a TypeScript program (1 to 3 s on a slow runner), some start several.
  this.timeout(60000);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'core-api-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  const run = (args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  /** The `name | kind | text` rows of the report of dist/<file>, without header and blocks. */
  const rows = (file = 'entry.d.ts'): string[] => {
    const r = run(['--print', join(dir, file)]);
    assert.strictEqual(r.status, 0, r.stderr);
    const out: string[] = [];
    for (const line of r.stdout.split('\n')) {
      if (line.startsWith('## ')) break;
      if (line && !line.startsWith('#')) out.push(line);
    }
    return out;
  };

  it('records kind and a normalized declaration, sorted by name, comments and layout removed', () => {
    write(
      'entry.d.ts',
      `/** Doc comment. */
export declare function zeta(a: string,
  b?: number): void; // trailing
export interface Alpha {
  /** the id */
  id: string;
}
export declare const MAX: 5;
export type Kind = 'a' | 'b';
export declare class Box { size: number; }
export declare enum Mode { A = 0 }
`,
    );
    assert.deepStrictEqual(rows(), [
      'Alpha | interface | interface Alpha { id: string; }',
      'Box | class | class Box { size: number; }',
      'Kind | type | type Kind = \'a\' | \'b\';',
      'MAX | const | const MAX: 5',
      'Mode | enum | enum Mode { A = 0 }',
      'zeta | function | function zeta(a: string, b?: number): void;',
    ]);
  });

  it('follows `export *` and shows a rename, since the declared name is part of the contract', () => {
    write('impl.d.ts', 'export declare function inner(): void;\nexport declare function other(): void;\n');
    write('entry.d.ts', "export * from './impl';\nexport { inner as outer } from './impl';\n");
    assert.deepStrictEqual(rows(), [
      'inner | function | function inner(): void;',
      'other | function | function other(): void;',
      'outer | function | function inner(): void;',
    ]);
  });

  it('marks a function that is exported only as a type, and counts it as type-only', () => {
    write('impl.d.ts', 'export declare function f(): void;\nexport declare function g(): void;\nexport interface I { x: 1 }\n');
    // `export type *` makes every name a type for the importer; the explicit `export { g }` gives g a run-time path again.
    write('entry.d.ts', "export type * from './impl';\nexport { g } from './impl';\n");
    assert.deepStrictEqual(rows(), [
      'I | interface | interface I { x: 1 }',
      'f | function [type-only export] | function f(): void;',
      'g | function | function g(): void;',
    ]);
    const namesLine = run(['--print', join(dir, 'entry.d.ts')]).stdout.split('\n').find((l) => l.startsWith('# 3 names:'));
    assert.match(namesLine ?? '', /3 names: 1 runtime, 2 type-only/);
  });

  it('keeps a @deprecated tag on a declaration and on a member, and a removed tag changes the line', () => {
    write(
      'entry.d.ts',
      `/** @deprecated Use b. */
export declare const a: number;
export interface E {
  /** @deprecated Use y. */
  x(): void;
  y(): void;
}
`,
    );
    assert.deepStrictEqual(rows(), [
      'E | interface | interface E { /*@deprecated*/ x(): void; y(): void; }',
      'a | const | /*@deprecated*/ const a: number',
    ]);
    write('entry.d.ts', 'export declare const a: number;\nexport interface E { x(): void; y(): void; }\n');
    assert.ok(rows().every((r) => !r.includes('@deprecated')));
  });

  it('lists a type that a signature mentions but the entry does not export, so a change to it shows', () => {
    write('impl.d.ts', 'export interface Hidden { n: number }\nexport declare function f(h: Hidden): void;\n');
    write('entry.d.ts', "export { f } from './impl';\n");
    const text = run(['--print', join(dir, 'entry.d.ts')]).stdout;
    assert.match(text, /## reachable, not exported[\s\S]*impl\.d\.ts \| Hidden \| interface \| interface Hidden \{ n: number \}/);
    write('impl.d.ts', 'export interface Hidden { n: number; m: string }\nexport declare function f(h: Hidden): void;\n');
    assert.match(run(['--print', join(dir, 'entry.d.ts')]).stdout, /interface Hidden \{ n: number; m: string \}/);
  });

  it('refuses an export it cannot resolve instead of recording a hole', () => {
    write('entry.d.ts', "export { missing } from './nowhere';\n");
    const r = run(['--print', join(dir, 'entry.d.ts')]);
    assert.notStrictEqual(r.status, 0);
    assert.match(r.stderr, /'missing' of .* does not resolve to a declaration/);
  });

  it('refuses a default export and `export =` instead of calling them type-only', () => {
    for (const text of ['declare function f(): void;\nexport default f;\n', 'export default function f(): void;\n', 'declare function f(): void;\nexport { f as default };\n']) {
      write('entry.d.ts', text);
      const r = run(['--print', join(dir, 'entry.d.ts')]);
      assert.notStrictEqual(r.status, 0, text);
      assert.match(r.stderr, /not supported by the API report/);
    }
  });

  describe('check mode', () => {
    const pkg = (): void => {
      write(
        'package.json',
        JSON.stringify({ exports: { '.': { types: './dist/index.d.ts' }, './sub': { types: './dist/sub.d.ts' }, './styles/x.css': './styles/x.css' } }),
      );
      write('dist/index.d.ts', 'export declare function a(x: string): void;\nexport declare function b(): void;\n');
      write('dist/sub.d.ts', 'export declare const c: 1;\n');
    };
    const check = (...extra: string[]) => run(['--package', dir, ...extra]);

    it('fails when the report is not committed, passes after --write, and names an entry by its subpath', () => {
      pkg();
      assert.notStrictEqual(check().status, 0);
      assert.strictEqual(check('--write').status, 0);
      assert.ok(readFileSync(join(dir, 'api', 'index.api.txt'), 'utf8').includes('a | function |'));
      assert.ok(readFileSync(join(dir, 'api', 'sub.api.txt'), 'utf8').includes('c | const |'));
      const ok = check();
      assert.strictEqual(ok.status, 0, ok.stderr);
    });

    it('fails on a pure reordering of the report, and on a line that appears twice instead of once', () => {
      pkg();
      check('--write');
      const file = join(dir, 'api', 'index.api.txt');
      const lines = readFileSync(file, 'utf8').split('\n');
      const at = lines.findIndex((l) => l.startsWith('a | function |'));
      // The same lines in another order: a set comparison would call this identical.
      const swapped = [...lines];
      [swapped[at], swapped[at + 1]] = [swapped[at + 1], swapped[at]];
      writeFileSync(file, swapped.join('\n'));
      const reordered = check();
      assert.strictEqual(reordered.status, 1, reordered.stderr);
      // The same set of lines, one of them twice.
      writeFileSync(file, [...lines.slice(0, at + 1), lines[at], ...lines.slice(at + 1)].join('\n'));
      const duplicated = check();
      assert.strictEqual(duplicated.status, 1, duplicated.stderr);
    });

    it('fails on a removed export, a changed parameter type and an added export', () => {
      pkg();
      check('--write');
      write('dist/index.d.ts', 'export declare function a(x: string): void;\n');
      const removed = check();
      assert.strictEqual(removed.status, 1);
      assert.match(removed.stderr, /-b \| function \|/);
      write('dist/index.d.ts', 'export declare function a(x: number): void;\nexport declare function b(): void;\n');
      const retyped = check();
      assert.strictEqual(retyped.status, 1);
      assert.match(retyped.stderr, /-a \| function \| function a\(x: string\)[\s\S]*\+a \| function \| function a\(x: number\)/);
      write('dist/index.d.ts', 'export declare function a(x: string): void;\nexport declare function b(): void;\nexport declare function d(): void;\n');
      const added = check();
      assert.strictEqual(added.status, 1);
      assert.match(added.stderr, /\+d \| function \|/);
    });

    it('accepts a CRLF checkout of a committed report and fails on a report with no entry', () => {
      pkg();
      check('--write');
      const f = join(dir, 'api', 'index.api.txt');
      writeFileSync(f, readFileSync(f, 'utf8').replace(/\n/g, '\r\n'));
      assert.strictEqual(check().status, 0);
      write('api/gone.api.txt', '# nothing\n');
      const stale = check();
      assert.strictEqual(stale.status, 1);
      assert.match(stale.stderr, /gone\.api\.txt has no entry/);
    });

    it('records the TypeScript version in the header, and a version-only difference is reported as such', () => {
      pkg();
      assert.strictEqual(check('--write').status, 0);
      const f = join(dir, 'api', 'index.api.txt');
      // The header states the TypeScript version the report was generated with: the declaration text
      // depends on how that version prints .d.ts files (DESIGN.md 5.11).
      assert.match(readFileSync(f, 'utf8'), /^# typescript /m);
      // A TypeScript upgrade: the declarations unchanged, the version line different. The check still
      // fails (the committed report differs), but the message must not read like an API change.
      writeFileSync(f, readFileSync(f, 'utf8').replace(/^# typescript .*$/m, '# typescript 0.0.0-upgrade'));
      const r = check();
      assert.strictEqual(r.status, 1);
      assert.match(r.stderr, /differs only in the TypeScript version line \(0\.0\.0-upgrade -> /);
      assert.match(r.stderr, /no declaration changed/);
      assert.doesNotMatch(r.stderr, /-a \| function \|/);
    });

    it('asks for a build instead of reporting an empty surface when a declaration file is missing', () => {
      pkg();
      rmSync(join(dir, 'dist'), { recursive: true });
      const r = check();
      assert.strictEqual(r.status, 2);
      assert.match(r.stderr, /not built/);
    });
  });
});
