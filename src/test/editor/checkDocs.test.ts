import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

// scripts/check-docs.mjs compiles and runs the code blocks of the documentation against the built
// @dita-viewer/core (DESIGN.md 5.6). These cases give it small Markdown files, so what counts as a failure is
// stated here and not only in the committed README, which would pass whatever the script did.
const ROOT = resolve(__dirname, '..', '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'check-docs.mjs');

describe('scripts/check-docs.mjs', function () {
  // Each case starts node and tsc (several seconds on a slow runner).
  this.timeout(120000);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'check-docs-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const fence = '```';
  const run = (md: string) => {
    const file = join(dir, 'doc.md');
    writeFileSync(file, md);
    return spawnSync(process.execPath, [SCRIPT, '--file', file], { encoding: 'utf8' });
  };
  const out = (r: ReturnType<typeof run>): string => `${r.stdout}${r.stderr}`;

  it('compiles and runs a `run` block, compiles a `check` block, counts a `skip` block, ignores other languages', () => {
    const r = run(
      [
        '# Doc',
        `${fence}ts run`,
        "import { parseDita } from '@dita-viewer/core';",
        "if (typeof parseDita !== 'function') throw new Error('no parseDita');",
        fence,
        `${fence}ts check`,
        "import { isPathInside } from '@dita-viewer/core';",
        'export const f = isPathInside;',
        fence,
        `${fence}ts skip`,
        'this is not a program',
        fence,
        `${fence}sh`,
        'npm install not-a-snippet',
        fence,
        '',
      ].join('\n'),
    );
    assert.strictEqual(r.status, 0, out(r));
    assert.match(r.stdout, /2 snippets compiled, 1 run, 1 skipped/);
  });

  it('fails on a snippet that imports a name the package does not export, naming file and line', () => {
    const r = run(['intro', '', `${fence}ts check`, "import { noSuchName } from '@dita-viewer/core';", 'console.log(noSuchName);', fence, ''].join('\n'));
    assert.notStrictEqual(r.status, 0);
    assert.match(out(r), /doc\.md:4: .*noSuchName/);
  });

  it('fails on a snippet that does not type-check', () => {
    const r = run([`${fence}ts check`, "const n: number = 'text';", fence, ''].join('\n'));
    assert.notStrictEqual(r.status, 0);
    assert.match(out(r), /doc\.md:2: .*not assignable/);
  });

  it('fails on a `run` block that throws, and shows the message', () => {
    const r = run([`${fence}ts run`, "throw new Error('boom from the snippet');", fence, ''].join('\n'));
    assert.notStrictEqual(r.status, 0);
    assert.match(out(r), /doc\.md:1: the snippet failed when run/);
    assert.match(out(r), /boom from the snippet/);
  });

  it('does not run a `check` block', () => {
    const r = run([`${fence}ts check`, "throw new Error('must not run');", fence, ''].join('\n'));
    assert.strictEqual(r.status, 0, out(r));
  });

  it('fails on a ts block with no tag, so that nothing is silently unchecked', () => {
    const r = run([`${fence}ts`, 'console.log(1);', fence, ''].join('\n'));
    assert.notStrictEqual(r.status, 0);
    assert.match(out(r), /doc\.md:1: a ts block needs a tag/);
  });

  it('fails on a block that is never closed', () => {
    const r = run([`${fence}ts run`, 'console.log(1);', ''].join('\n'));
    assert.notStrictEqual(r.status, 0);
    assert.match(out(r), /never closed/);
  });

  it('leaves no scratch directory behind', () => {
    const r = run([`${fence}ts check`, 'export const a = 1;', fence, ''].join('\n'));
    assert.strictEqual(r.status, 0, out(r));
    assert.strictEqual(existsSync(join(ROOT, '.docs-check')), false);
  });
});
