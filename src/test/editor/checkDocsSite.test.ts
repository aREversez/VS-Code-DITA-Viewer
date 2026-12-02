import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/check-docs-site.mjs fails when an internal link of the generated site does not resolve (DESIGN.md 5.6).
// These cases give it small sites, so what counts as broken is stated here and not only in the real build.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-docs-site.mjs');

describe('scripts/check-docs-site.mjs', function () {
  this.timeout(30000);
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'docs-site-'));
    // the pages every site must have
    page('index.html', '<a href="documents/CHANGELOG.html">changes</a>');
    page('documents/CHANGELOG.html', '<h1 id="top">Changelog</h1>');
    page('documents/COVERAGE.html', '<h1>Coverage</h1>');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const page = (rel: string, body: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), `<html><body>${body}</body></html>`);
  };
  const run = () => spawnSync(process.execPath, [SCRIPT, dir], { encoding: 'utf8' });
  const fails = (...patterns: RegExp[]): void => {
    const r = run();
    assert.strictEqual(r.status, 1, r.stdout + r.stderr);
    for (const p of patterns) assert.ok(p.test(r.stderr), r.stderr);
  };

  it('passes for a site whose links resolve, including a fragment, a directory and an absolute URL', () => {
    page('functions/f.html', '<a href="../documents/CHANGELOG.html#top">a</a><a href="#here" >b</a><h2 id="here">x</h2><a href="https://example.com/gone">e</a><a href="../modules/">d</a>');
    page('modules/index.html', 'm');
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 external not followed/);
  });

  it('fails for a link to a page that does not exist, naming the page it is on', () => {
    page('functions/f.html', '<a href="../functions/missing.html">x</a>');
    fails(/functions\/f\.html: \.\.\/functions\/missing\.html -> no such file/);
  });

  it('fails for a fragment that the target page does not have', () => {
    page('functions/f.html', '<a href="../documents/CHANGELOG.html#nope">x</a>');
    fails(/#nope in documents\/CHANGELOG\.html/);
  });

  it('fails for a bare fragment that the same page does not have', () => {
    page('functions/f.html', '<a href="#nope">x</a>');
    fails(/f\.html: #nope -> no #nope in functions\/f\.html/);
  });

  it('fails for a broken src, and for a link that leaves the site', () => {
    page('functions/f.html', '<img src="../assets/none.png"><a href="../../../etc/passwd">x</a>');
    fails(/none\.png -> no such file/, /leaves the site/);
  });

  it('does not look up a fragment on the hierarchy page, which builds its anchors with a script', () => {
    page('hierarchy.html', '<script id="tsd-hierarchy-script"></script>');
    page('functions/f.html', '<a href="../hierarchy.html#@dita-viewer/core.Thing">x</a>');
    const r = run();
    assert.strictEqual(r.status, 0, r.stderr);
  });

  it('fails when the changelog page is missing, or there is no index', () => {
    rmSync(join(dir, 'documents', 'CHANGELOG.html'));
    rmSync(join(dir, 'index.html'));
    fails(/no index\.html/, /no documents\/CHANGELOG\.html/);
  });

  it('exits 2 for a directory that does not exist', () => {
    const r = spawnSync(process.execPath, [SCRIPT, join(dir, 'nowhere')], { encoding: 'utf8' });
    assert.strictEqual(r.status, 2);
  });
});
