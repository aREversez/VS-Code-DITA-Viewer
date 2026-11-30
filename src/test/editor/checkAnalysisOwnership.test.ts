import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// The script is what keeps the analysis in @dita-viewer/core (DESIGN.md 4.8, item 1): it has to catch each way a
// second copy comes back, and must not object to the thin host halves that call core.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'check-analysis-ownership.cjs');

describe('scripts/check-analysis-ownership.cjs', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'ownership-'));
    mkdirSync(join(root, 'src'), { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const run = (): { code: number | null; err: string } => {
    const r = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, CHECK_OWNERSHIP_ROOT: root }, encoding: 'utf8' });
    return { code: r.status, err: r.stderr };
  };
  const fails = (rel: string, text: string, why: RegExp): void => {
    write(rel, text);
    const r = run();
    assert.strictEqual(r.code, 1, r.err);
    assert.ok(r.err.includes(rel) && why.test(r.err), r.err);
  };

  it('passes on a host half that calls core', () => {
    write('src/editor/ditavalPayload.ts', "import { parseDitaval, PROFILE_ATTRS } from '@dita-viewer/core';\nexport const read = (t: string) => parseDitaval(t);\n");
    assert.strictEqual(run().code, 0);
  });

  it('does not read a comment that says what a DITAVAL looks like', () => {
    write('src/editor/a.ts', '// A <prop att="region"> names a specialization.\n/**\n * <prop att="x"> too\n */\nexport const a = 1;\n');
    assert.strictEqual(run().code, 0);
  });

  it('ignores tests, which read reports and fixtures with sax', () => {
    write('src/test/editor/x.test.ts', "import sax from 'sax';\nexport const t = sax;\n");
    assert.strictEqual(run().code, 0);
  });

  it('reports an import of sax', () => fails('src/editor/x.ts', "import sax from 'sax';\nexport const x = sax;\n", /sax/));
  it('reports a require of sax', () => fails('src/x.ts', "const sax = require('sax');\nexport const x = sax;\n", /sax/));
  it('reports a module of the 4.2 table that came back', () => fails('src/editor/mapCrawl.ts', 'export const crawl = 1;\n', /moved to core/));
  it('reports a folder of one', () => {
    write('src/editor/mapChecks/a.ts', 'export const a = 1;\n');
    const r = run();
    assert.strictEqual(r.code, 1, r.err);
    assert.ok(r.err.includes('src/editor/mapChecks:') && /folder/.test(r.err), r.err);
  });
  it('reports a second copy of the profiling attribute list', () =>
    fails('src/editor/x.ts', "const PROFILING_ATTRS = ['props', 'audience'];\nexport { PROFILING_ATTRS };\n", /attribute list/));
  it('reports a DITAVAL reader', () => fails('src/editor/x.ts', 'export function parseDitaval(text: string) { return text; }\n', /DITAVAL reader/));
  it('reports a file that reads <prop> elements by hand', () =>
    fails('src/editor/x.ts', 'export const re = /<prop /;\nexport const s = \'<prop att="a" action="exclude"/>\';\n', /<prop>/));

  it('lets the webview filter script keep its own copy of the lookup', () => {
    write('src/editor/webview/profilingFilterScript.ts', "export const s = `function pfDitavalAction() { return 'passthrough'; }`;\nexport const t = ['exclude', 'passthrough'];\n");
    assert.strictEqual(run().code, 0);
  });

  it('still reports sax in the webview filter script: only the lookup is its own', () =>
    fails('src/editor/webview/profilingFilterScript.ts', "import sax from 'sax';\nexport const x = sax;\n", /sax/));
});
