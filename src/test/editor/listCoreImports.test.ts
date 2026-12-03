import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';

// scripts/list-core-imports.cjs measures which names a consumer imports from @dita-viewer/core (DESIGN.md 5.2).
// The one-line grep it replaces (Appendix A) read single-line imports only and printed 76 for the extension
// where the real count is 138 root names; these cases are the shapes that grep missed.
const SCRIPT = resolve(__dirname, '..', '..', '..', 'scripts', 'list-core-imports.cjs');

interface Entry {
  files: number;
  source: number;
  tests: number;
  typeOnly: boolean;
}
interface Report {
  files: number;
  specifiers: Record<string, { names: number; typeOnlyBySyntax: number; list: Record<string, Entry> }>;
}

describe('scripts/list-core-imports.cjs', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'core-imports-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const write = (rel: string, text: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  };
  const run = (): Report => {
    const r = spawnSync(process.execPath, [SCRIPT, root, '--json'], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    return JSON.parse(r.stdout) as Report;
  };
  const names = (report: Report, spec = '@dita-viewer/core'): string[] => Object.keys(report.specifiers[spec]?.list ?? {}).sort();

  it('reads a single-line import', () => {
    write('a.ts', "import { parseDita, complete } from '@dita-viewer/core';\n");
    assert.deepStrictEqual(names(run()), ['complete', 'parseDita']);
  });

  it('reads a multi-line import, which the Appendix A grep did not', () => {
    write('a.ts', "import {\n  parseDita,\n  complete as doComplete,\n  type Ditaval,\n} from '@dita-viewer/core';\n");
    assert.deepStrictEqual(names(run()), ['Ditaval', 'complete', 'parseDita']);
  });

  it('marks `import type` and `type` specifiers as type-only, and a name used both ways as not', () => {
    write('a.ts', "import type { Ditaval, KeySpace } from '@dita-viewer/core';\nimport { type Issue, parseDita } from '@dita-viewer/core';\n");
    write('b.ts', "import { KeySpace } from '@dita-viewer/core';\n");
    const list = run().specifiers['@dita-viewer/core'].list;
    assert.strictEqual(list.Ditaval.typeOnly, true);
    assert.strictEqual(list.Issue.typeOnly, true);
    assert.strictEqual(list.parseDita.typeOnly, false);
    assert.strictEqual(list.KeySpace.typeOnly, false, 'one value-syntax use makes it not type-only by syntax');
    assert.strictEqual(list.KeySpace.files, 2);
  });

  it('groups by specifier and reads re-exports, namespace imports, require, import() and a side-effect import', () => {
    write('a.ts', "import { nodePlatform } from '@dita-viewer/core/node';\n");
    write('b.ts', "export { parseDita } from '@dita-viewer/core';\nexport type { Ditaval } from '@dita-viewer/core';\n");
    write('c.ts', "import * as core from '@dita-viewer/core/portable';\n");
    write('d.cjs', "const core = require('@dita-viewer/core');\nconst later = () => import('@dita-viewer/core/node');\n");
    write('e.ts', "import '@dita-viewer/core/styles/dita-content.css';\n");
    const r = run();
    assert.deepStrictEqual(names(r, '@dita-viewer/core/node'), ['*', 'nodePlatform']);
    assert.deepStrictEqual(names(r), ['*', 'Ditaval', 'parseDita']);
    assert.deepStrictEqual(names(r, '@dita-viewer/core/portable'), ['*']);
    assert.deepStrictEqual(names(r, '@dita-viewer/core/styles/dita-content.css'), ['(side effect)']);
  });

  it('does not read an import written in a comment, or from another package', () => {
    write('a.ts', "// import { fake } from '@dita-viewer/core';\n/* import { alsoFake } from '@dita-viewer/core'; */\nimport { x } from '@dita-viewer/other';\nimport { y } from './core';\n");
    assert.deepStrictEqual(run().specifiers, {});
  });

  it('does not read an import mentioned in a trailing comment, and keeps a URL in a string intact', () => {
    write('a.ts', "const a = 1; // import { fake } from '@dita-viewer/core';\nconst u = 'https://example.com'; import { real } from '@dita-viewer/core';\n");
    assert.deepStrictEqual(names(run()), ['real']);
  });

  it('counts a file once per name, and tells source from tests', () => {
    write('src/a.ts', "import { parseDita } from '@dita-viewer/core';\nconst again = parseDita;\nimport { parseDita as p2 } from '@dita-viewer/core';\n");
    write('src/test/a.test.ts', "import { parseDita, complete } from '@dita-viewer/core';\n");
    const list = run().specifiers['@dita-viewer/core'].list;
    assert.deepStrictEqual({ files: list.parseDita.files, source: list.parseDita.source, tests: list.parseDita.tests }, { files: 2, source: 1, tests: 1 });
    assert.deepStrictEqual({ source: list.complete.source, tests: list.complete.tests }, { source: 0, tests: 1 });
  });

  it('finds more than the Appendix A one-liner on the same files', () => {
    write('a.ts', "import { one } from '@dita-viewer/core';\n");
    write('b.ts', "import {\n  two,\n  three,\n} from '@dita-viewer/core';\nimport type { Four } from '@dita-viewer/core';\n");
    // What the old command did: single-line `import { ... } from '@dita-viewer/core'` only, no `import type`.
    const old = /import \{[^}\n]*\} from '@dita-viewer\/core'/g;
    const oldNames = new Set<string>();
    for (const f of ['a.ts', 'b.ts']) {
      const text = require('fs').readFileSync(join(root, f), 'utf8') as string;
      for (const m of text.match(old) ?? []) for (const n of m.replace(/^import \{|\} from.*$/g, '').split(',')) if (n.trim()) oldNames.add(n.trim());
    }
    assert.strictEqual(oldNames.size, 1);
    assert.strictEqual(names(run()).length, 4);
  });

  it('drops a name that is not an identifier, such as a multi-line import written inside a string literal', () => {
    // The raw text below is what the script would read if it scanned a file whose fixtures write import
    // statements into strings: the match crosses the string boundary and the names come out as `\n  parseDita`,
    // which is not an identifier. Such a name must not be counted (DESIGN.md 5.11).
    write('a.ts', `const fixture = "import {\\n  parseDita,\\n  complete,\\n} from '@dita-viewer/core';";\n`);
    assert.deepStrictEqual(names(run()), []);
  });

  it('skips its own test file wherever the tree is scanned, and a suffix given with --exclude', () => {
    // The script's own test file writes import statements inside string literals as fixtures, so it is
    // skipped by path suffix wherever it appears in the scanned tree; without that the numbers recorded in
    // DESIGN.md 5.11 would not reproduce at HEAD (118/45 instead of 117/36).
    write('src/test/editor/listCoreImports.test.ts', `const fixtures = "import { parseDita, complete } from '@dita-viewer/core';";\n`);
    write('vendor/generated.ts', "import { parseDita } from '@dita-viewer/core';\n");
    assert.deepStrictEqual(names(run()), ['parseDita']); // the vendor file is read, the fixture file is not
    const excluded = spawnSync(process.execPath, [SCRIPT, root, '--exclude', 'vendor/generated.ts', '--json'], { encoding: 'utf8' });
    assert.strictEqual(excluded.status, 0, excluded.stderr);
    assert.deepStrictEqual(Object.keys((JSON.parse(excluded.stdout as string) as Report).specifiers), []);
  });
});
