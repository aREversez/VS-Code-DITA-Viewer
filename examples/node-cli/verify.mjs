// Run the built CLI on ../sample and compare what it prints and writes with the files in expected/.
//
//   npm run verify              compare; exit 1 on any difference
//   npm run verify -- --update  rewrite expected/ from this run (then read the diff before committing it)
//
// The expected files are the contract of the example: the sample has one deliberate broken reference and one
// file no map reaches, and these files say exactly what the engine reports about them. A change to a stable
// name of @dita-viewer/core that alters the report shows up here as a diff.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const sample = resolve(here, '..', 'sample');
const cli = join(here, 'dist', 'cli.js');
const outDir = join(here, 'out');
const expectedDir = join(here, 'expected');
const update = process.argv.includes('--update');

if (!existsSync(cli)) {
  console.error('dist/cli.js is missing: run `npm run build` in examples/node-cli first');
  process.exit(1);
}

// Absolute paths differ per machine. The report paths are already relative and use "/"; the rendered page
// (data-dita-book-file) and the "wrote ..." line are the two places that still hold an absolute path, in the
// platform's own form. The prefix is replaced first, while it still matches, and then what follows it is
// written with "/", so Windows gives the text Linux does. (Neither the sample nor the page holds a literal
// backslash, so nothing else is touched.)
const normalize = (text) => text.replaceAll(sample, '<sample>').replaceAll(here, '<node-cli>').replaceAll('\\', '/').replace(/\r\n/g, '\n');

function run(args) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: here, encoding: 'utf8' });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const map = '../sample/guide.ditamap';
const ditaval = '../sample/sample.ditaval';
// A DITAVAL that excludes by default. The fixture has one broken link in plain content, which must still be
// reported (href and format are not profiling values), and one in an audience="admin" paragraph, which must not.
const defaultExclude = 'fixtures/default-exclude';

// expect: the exit code the command must end with; file: where its stdout, or the page it writes, is compared.
const cases = [
  { name: 'check', args: ['check', map, '--json'], expect: 1, stdout: 'check.json' },
  { name: 'check --ditaval', args: ['check', map, '--ditaval', ditaval, '--json'], expect: 1, stdout: 'check-ditaval.json' },
  {
    name: 'check --ditaval that excludes by default',
    args: ['check', `${defaultExclude}/guide.ditamap`, '--ditaval', `${defaultExclude}/user.ditaval`, '--json'],
    expect: 1,
    stdout: 'check-default-exclude.json',
  },
  { name: 'unreferenced', args: ['unreferenced', '../sample', '--json'], expect: 0, stdout: 'unreferenced.json' },
  { name: 'graph', args: ['graph', map, '--json'], expect: 0, stdout: 'graph.json' },
  { name: 'render', args: ['render', map, '--out', 'out'], expect: 0, page: 'guide.html' },
  { name: 'render --ditaval', args: ['render', map, '--out', 'out', '--ditaval', ditaval], expect: 0, stdout: 'render-ditaval.txt', page: 'guide.html' },
];

rmSync(outDir, { recursive: true, force: true });
const failures = [];

function compare(label, file, actual) {
  const path = join(expectedDir, file);
  if (update) {
    mkdirSync(expectedDir, { recursive: true });
    writeFileSync(path, actual);
    return;
  }
  if (!existsSync(path)) {
    failures.push(`${label}: expected/${file} does not exist (run with --update)`);
    return;
  }
  const want = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  if (want === actual) return;
  const a = actual.split('\n');
  const w = want.split('\n');
  let i = 0;
  while (i < a.length && i < w.length && a[i] === w[i]) i++;
  failures.push(`${label}: differs from expected/${file} at line ${i + 1}\n    expected: ${w[i] ?? '(end of file)'}\n    actual:   ${a[i] ?? '(end of file)'}`);
}

for (const c of cases) {
  const r = run(c.args);
  if (r.code !== c.expect) {
    failures.push(`${c.name}: exit code ${r.code}, expected ${c.expect}\n${r.stderr}`);
    continue;
  }
  if (c.stdout) compare(`${c.name} (output)`, c.stdout, normalize(r.stdout));
  if (c.page) compare(`${c.name} (page)`, c.page, normalize(readFileSync(join(outDir, c.page), 'utf8')));
}

// A path in a report must never be absolute: that is what makes the files above portable.
for (const file of ['check.json', 'check-default-exclude.json', 'graph.json', 'unreferenced.json']) {
  const p = join(expectedDir, file);
  if (existsSync(p) && /"(?:\/|[A-Za-z]:\\)/.test(readFileSync(p, 'utf8'))) failures.push(`expected/${file} holds an absolute path`);
}

if (failures.length) {
  console.error(`node-cli: ${failures.length} problem(s)`);
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log(update ? `node-cli: expected/ rewritten from ${cases.length} run(s)` : `node-cli: ${cases.length} run(s) match expected/`);
