import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/run-examples.cjs is what CI's `examples` job runs (DESIGN.md 5.7). It has to fail when an example
// does not build, when its expectation does not match, and when an example has nothing to run at all.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'run-examples.cjs');

describe('scripts/run-examples.cjs', function () {
  // Each case starts node and npm child processes; a slow runner needs more than mocha's default.
  this.timeout(30000);

  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'run-examples-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const example = (name: string, scripts: Record<string, string> | undefined): void =>
    write(`${name}/package.json`, JSON.stringify({ name: `example-${name}`, private: true, scripts }));
  const run = (): { code: number | null; out: string } => {
    const r = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, EXAMPLES_ROOT: root }, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const ok = 'node -e "process.exit(0)"';
  const bad = 'node -e "process.exit(1)"';

  it('passes with no examples, and with the sample project beside them', () => {
    write('sample/guide.ditamap', '<map/>');
    assert.strictEqual(run().code, 0);
  });

  it('builds, then verifies, each example', () => {
    example('cli', { build: ok, verify: ok });
    const r = run();
    assert.strictEqual(r.code, 0, r.out);
    assert.ok(r.out.includes('1 package(s) built and verified: cli'), r.out);
  });

  it('fails when the build fails, and does not run verify after it', () => {
    example('cli', { build: bad, verify: 'node -e "console.log(\'VERIFY-RAN\')"' });
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('cli: build failed'), r.out);
    assert.ok(!r.out.includes('VERIFY-RAN'), r.out);
  });

  it('fails when verify fails, and still reports the examples after it', () => {
    example('a', { build: ok, verify: bad });
    example('b', { build: bad });
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('a: verify failed'), r.out);
    assert.ok(r.out.includes('b: package.json has no "verify" script'), r.out);
  });

  it('fails on an example with no scripts at all', () => {
    example('bare', undefined);
    const r = run();
    assert.strictEqual(r.code, 1);
    assert.ok(r.out.includes('bare: package.json has no "verify" script'), r.out);
  });

  it('names the directory, and still runs the others, when a package.json is missing or not JSON', () => {
    example('good', { build: ok, verify: ok });
    write('corrupt/package.json', '{ not json');
    mkdirSync(join(root, 'empty'));
    const r = run();
    assert.strictEqual(r.code, 1, r.out);
    assert.ok(r.out.includes('corrupt: package.json is not valid JSON'), r.out);
    assert.ok(r.out.includes('empty: no package.json'), r.out);
    assert.ok(!r.out.includes('SyntaxError') && !r.out.includes('ENOENT'), r.out);
    assert.ok(r.out.includes('== examples/good'), r.out);
  });
});
