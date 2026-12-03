import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/check-stable-evidence.mjs (DESIGN.md 5.4 criterion 2, 5.7): every stable name has a consumer that is not
// its own test. These cases build a small tree with the layout the script reads and say what counts as one.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-stable-evidence.mjs');

describe('scripts/check-stable-evidence.mjs', function () {
  this.timeout(30000);

  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'stable-evidence-'));
    tiers(['alpha', 'beta'], { './node': ['gamma'] });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  function tiers(runtime: string[], subpath: Record<string, string[]>): void {
    write('packages/core/dist/apiTiers.js', `exports.STABLE_RUNTIME = ${JSON.stringify(runtime)}; exports.STABLE_SUBPATH = ${JSON.stringify(subpath)};`);
  }
  const example = (name: string, file: string, text: string): void => write(`examples/${name}/${file}`, text);
  const readme = (...blocks: string[]): void => write('packages/core/README.md', blocks.map((b) => '```' + b + '\n```\n').join('\n'));
  const obsidian = (...names: string[]): void => write('packages/core/test/fixtures/obsidian-dita-imports.json', JSON.stringify({ runtime: names }));
  const run = (...extra: string[]): { code: number | null; out: string } => {
    const r = spawnSync(process.execPath, [SCRIPT, '--root', root, ...extra], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  };

  it('passes when each stable name is used by an example, a compiled snippet or obsidian-dita, and lists where', () => {
    example('cli', 'src/a.ts', "import { alpha } from '@dita-viewer/core';\nalpha();\n");
    obsidian('beta');
    example('cli', 'src/b.ts', "import { gamma } from '@dita-viewer/core/node';\ngamma();\n");
    const r = run('--list');
    assert.strictEqual(r.code, 0, r.out);
    assert.ok(/alpha\s+example examples\/cli/.test(r.out), r.out);
    assert.ok(/beta\s+obsidian-dita/.test(r.out), r.out);
    assert.ok(r.out.includes('ok (3 stable names'), r.out);
  });

  it('fails and names a stable name that nothing uses', () => {
    example('cli', 'src/a.ts', "import { alpha } from '@dita-viewer/core';\nalpha();\n");
    obsidian('gamma');
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('1 stable name(s) with no consumer') && r.out.includes('- beta'), r.out);
    assert.ok(!r.out.includes('- alpha') && !r.out.includes('- gamma'), r.out);
  });

  it('does not count a name that only the example\'s verify harness imports', () => {
    example('cli', 'verify.mjs', "import { alpha } from '@dita-viewer/core';\nalpha();\n");
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('- alpha'), r.out);
  });

  it('does not count a name that an example only mentions in a comment or a string', () => {
    example('cli', 'src/a.ts', "// import { alpha, beta } from '@dita-viewer/core';\n/* import { gamma } from '@dita-viewer/core/node'; */\nconst s = 'alpha';\n");
    const r = run();
    assert.strictEqual(r.code, 1);
    for (const n of ['alpha', 'beta', 'gamma']) assert.ok(r.out.includes(`- ${n}`), r.out);
  });

  it('counts a README block tagged run or check, not one tagged skip, and not prose', () => {
    obsidian('gamma');
    readme("ts run\nimport { alpha } from '@dita-viewer/core';", "ts skip\nimport { beta } from '@dita-viewer/core';");
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('- beta') && !r.out.includes('- alpha'), r.out);
  });

  it('counts engine.<name> in an example, and no other receiver', () => {
    obsidian('gamma');
    example('app', 'src/a.ts', 'engine.alpha();\nother.beta();\n');
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('- beta') && !r.out.includes('- alpha'), r.out);
  });

  it('requires a name that is stable on a subpath only', () => {
    example('cli', 'src/a.ts', "import { alpha, beta } from '@dita-viewer/core';\nalpha(beta);\n");
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('- gamma'), r.out);
  });

  it('fails with a message when the package is not built', () => {
    rmSync(join(root, 'packages'), { recursive: true });
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('npm run build:core'), r.out);
  });

  it('names a corrupt obsidian-dita fixture instead of throwing', () => {
    tiers(['alpha'], {});
    write('packages/core/test/fixtures/obsidian-dita-imports.json', '{ not json');
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('obsidian-dita-imports.json is not valid JSON'), r.out);
    assert.ok(!r.out.includes('TypeError') && !r.out.includes('SyntaxError'), r.out);
  });

  it('says --root needs a directory when it has none', () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--root'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 1);
    assert.ok((r.stdout + r.stderr).includes('--root needs a directory'), r.stdout + r.stderr);
  });
});
