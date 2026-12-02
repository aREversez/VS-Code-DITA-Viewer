import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import { join, resolve } from 'path';

// scripts/build-core-reference.mjs makes the API reference (site/api) from the STABLE names only (DESIGN.md D6).
// This runs the real build once and looks at what came out, because the thing that can go wrong is exactly that:
// a deprecated root alias leaking in, a stable name left out, or the summaries not reaching the pages.
const ROOT = resolve(__dirname, '..', '..', '..');
const OUT = join(ROOT, 'site', 'api');

describe('scripts/build-core-reference.mjs', function () {
  this.timeout(300000);
  let status: number | null;
  let output: string;
  before(() => {
    rmSync(OUT, { recursive: true, force: true });
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-core-reference.mjs')], { encoding: 'utf8', cwd: ROOT });
    status = r.status;
    output = `${r.stdout}${r.stderr}`;
  });

  it('builds with no warning', () => {
    assert.strictEqual(status, 0, output);
    assert.ok(existsSync(join(OUT, 'index.html')));
  });

  it('has a page for a stable function, with its summary', () => {
    const page = readFileSync(join(OUT, 'functions', '_dita-viewer_core.renderBookXml.html'), 'utf8');
    assert.match(page, /Renders a map and every topic it reaches as one HTML page/);
  });

  it('has a page for each public entry', () => {
    const pages = readdirSync(join(OUT, 'modules'));
    assert.deepStrictEqual(pages.sort(), ['_dita-viewer_core.html', '_dita-viewer_core_node.html', '_dita-viewer_core_portable.html']);
  });

  it('leaves the deprecated root aliases out', () => {
    const all = ['functions', 'variables', 'types', 'interfaces'].flatMap((d) => readdirSync(join(OUT, d)));
    assert.strictEqual(all.some((f) => f.includes('BASE_TYPE_RENDERERS')), false);
  });
});
