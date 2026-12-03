// check:docs — compiles and runs the code blocks of the documentation against the BUILT @dita-viewer/core
// (packages/core/DESIGN.md 5.6, "Consumer README"). A snippet that stops working fails CI.
//
//   npm run check:docs                          the blocks of packages/core/README.md (builds core first)
//   node scripts/check-docs.mjs --file a.md     other Markdown files (repeatable)
//   --root <dir>                                repository root (default: this repository); the snippets are
//                                               compiled below it so `@dita-viewer/core` resolves through
//                                               node_modules to the workspace link, as an installed copy would
//   --keep                                      keep the scratch directory (for debugging a failing snippet)
//
// What a block is. A fenced block whose language is ts, typescript, js or javascript MUST carry one tag after
// the language, so that nothing in the documentation is silently unchecked:
//
//   ```ts run     compiled with tsc (strict) and executed with node; a non-zero exit fails
//   ```ts check   compiled only (a snippet that needs a browser, a folder the reader has, or a network)
//   ```ts skip    neither; counted and printed, for a fragment that is not a program (a signature, a diff)
//
// Blocks of any other language (sh, json, text, ...) are not read. Every block is a program of its own: it
// carries its own imports and creates its own fixtures (in a temporary directory), because a reader copies one
// block, not the page. `js` blocks are compiled as TypeScript with allowJs semantics off, so a snippet in either
// language is written as the ES module it would be.
//
// What it does not check: that the prose around a block is true, links (check:docs-site), and any browser.

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const files = [];
let root = resolve(here, '..');
let keep = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--file') files.push(resolve(args[++i]));
  else if (args[i] === '--root') root = resolve(args[++i]);
  else if (args[i] === '--keep') keep = true;
  else fail(`unknown argument ${args[i]}`);
}
if (files.length === 0) files.push(join(root, 'packages', 'core', 'README.md'));

function fail(message) {
  console.error(`check:docs: ${message}`);
  process.exit(1);
}

const CODE_LANGS = new Set(['ts', 'typescript', 'js', 'javascript']);
const TAGS = new Set(['run', 'check', 'skip']);

/** The blocks of one Markdown text: { lang, tag, line (1-based, of the opening fence), code }. */
function extractBlocks(text) {
  const blocks = [];
  const lines = text.split(/\r?\n/);
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (open === null) {
      const m = /^(\s*)(`{3,}|~{3,})\s*([^\s`]*)\s*([^\s`]*)/.exec(line);
      if (m) open = { fence: m[2], lang: m[3].toLowerCase(), tag: m[4].toLowerCase(), line: i + 1, indent: m[1].length, body: [] };
    } else if (new RegExp(`^\\s*${open.fence[0]}{${open.fence.length},}\\s*$`).test(line)) {
      blocks.push({ lang: open.lang, tag: open.tag, line: open.line, code: open.body.join('\n') + '\n' });
      open = null;
    } else {
      open.body.push(line.slice(Math.min(open.indent, line.length - line.trimStart().length)));
    }
  }
  if (open !== null) blocks.push({ lang: open.lang, tag: open.tag, line: open.line, code: open.body.join('\n') + '\n', unterminated: true });
  return blocks;
}

const problems = [];
const jobs = []; // { name, md, line, tag, file }
let skipped = 0;
const scratchBase = join(root, '.docs-check');
mkdirSync(scratchBase, { recursive: true });
const work = mkdtempSync(join(scratchBase, 'run-'));
writeFileSync(join(work, 'package.json'), '{"type":"module"}\n');

for (const md of files) {
  if (!existsSync(md)) fail(`${md} does not exist`);
  const where = relative(root, md).split('\\').join('/');
  const tagBase = basename(md).replace(/\.md$/i, '').replace(/[^A-Za-z0-9]/g, '_');
  for (const b of extractBlocks(readFileSync(md, 'utf8'))) {
    if (!CODE_LANGS.has(b.lang)) continue;
    if (b.unterminated) {
      problems.push(`${where}:${b.line}: the code block is never closed`);
      continue;
    }
    if (!TAGS.has(b.tag)) {
      problems.push(`${where}:${b.line}: a ${b.lang} block needs a tag after the language: run, check or skip (found ${b.tag ? `"${b.tag}"` : 'none'})`);
      continue;
    }
    if (b.tag === 'skip') {
      skipped++;
      continue;
    }
    const name = `snippet-${tagBase}-L${b.line}`;
    writeFileSync(join(work, `${name}.ts`), b.code);
    jobs.push({ name, md: where, line: b.line, tag: b.tag });
  }
}

let compiled = 0;
let ran = 0;
if (jobs.length > 0) {
  writeFileSync(
    join(work, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'es2022',
        lib: ['es2022', 'dom'],
        module: 'node16',
        moduleResolution: 'node16',
        strict: true,
        skipLibCheck: true,
        noEmitOnError: true,
        types: ['node'],
        outDir: 'out',
      },
      include: ['*.ts'],
    }),
  );
  const tsc = createRequire(join(root, 'package.json')).resolve('typescript/bin/tsc');
  const r = spawnSync(process.execPath, [tsc, '-p', join(work, 'tsconfig.json'), '--pretty', 'false'], { encoding: 'utf8', cwd: work });
  if (r.status !== 0) {
    const byName = new Map(jobs.map((j) => [j.name, j]));
    const lines = `${r.stdout}${r.stderr}`.split(/\r?\n/).filter((l) => l.trim());
    let listed = 0;
    for (const l of lines) {
      const m = /^(snippet-[^(]+)\.ts\((\d+),(\d+)\): (.*)$/.exec(l);
      if (m && byName.has(m[1])) {
        const j = byName.get(m[1]);
        problems.push(`${j.md}:${j.line + Number(m[2])}: ${m[4]}  (compile, block opened at line ${j.line})`);
        listed++;
      } else if (!/^\s/.test(l)) {
        problems.push(l);
        listed++;
      }
    }
    if (listed === 0) problems.push(`tsc failed:\n${r.stdout}${r.stderr}`);
  } else {
    compiled = jobs.length;
    for (const j of jobs.filter((x) => x.tag === 'run')) {
      const out = spawnSync(process.execPath, [join(work, 'out', `${j.name}.js`)], { encoding: 'utf8', cwd: work, timeout: 60000 });
      ran++;
      if (out.status !== 0) {
        const detail = (out.error ? String(out.error.message) : `${out.stderr}`.trim().split('\n').slice(0, 12).join('\n')) || `exit ${out.status}`;
        problems.push(`${j.md}:${j.line}: the snippet failed when run (exit ${out.status})\n${detail}`);
      }
    }
  }
}

if (!keep) rmSync(work, { recursive: true, force: true });
try {
  // remove the parent only when it is empty (a parallel run may be using it)
  rmdirSync(scratchBase);
} catch {
  /* not empty or already gone */
}

if (problems.length > 0) {
  console.error(`check:docs: ${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`check:docs: ${compiled} snippet${compiled === 1 ? '' : 's'} compiled, ${ran} run, ${skipped} skipped, in ${files.length} file${files.length === 1 ? '' : 's'}`);
