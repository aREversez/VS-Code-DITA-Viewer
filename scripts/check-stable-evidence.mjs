// Every stable run-time name of @dita-viewer/core has a consumer (packages/core/DESIGN.md 5.4 criterion 2, 5.7).
//
// A name is stable only if something outside its own tests uses it. This fails when a stable name appears in none of
//   1. an example under examples/ (an import from the package in a source file, or `engine.<name>` on an engine);
//   2. a snippet of packages/core/README.md that is compiled (a `ts` or `js` block tagged `run` or `check`; `skip`
//      blocks are not programs and do not count);
//   3. the list of names obsidian-dita imports (packages/core/test/fixtures/obsidian-dita-imports.json, measured
//      with scripts/list-core-imports.cjs).
// Comments never count: a name that is only mentioned in a README sentence or a code comment has no consumer.
// The extension's own use is not evidence here; it imports most names from the root, and it is what the tiers are
// being separated from.
//
// The stable names come from the built packages/core/dist/apiTiers.js (STABLE_RUNTIME and STABLE_SUBPATH), so run
// `npm run build:core` first; `npm run check:stable-evidence` does.
//
//   node scripts/check-stable-evidence.mjs                 check this repository
//   node scripts/check-stable-evidence.mjs --list          also print each name with where it is used
//   node scripts/check-stable-evidence.mjs --root <dir>    another tree with the same layout (the tests use this)

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { collect, parseCoreImports, stripComments } = require('./list-core-imports.cjs');

const args = process.argv.slice(2);
const list = args.includes('--list');
const rootArg = args.indexOf('--root');
if (rootArg >= 0 && (args[rootArg + 1] === undefined || args[rootArg + 1].startsWith('--'))) {
  console.error('check-stable-evidence: --root needs a directory');
  process.exit(1);
}
const root = resolve(rootArg >= 0 ? args[rootArg + 1] : join(dirname(fileURLToPath(import.meta.url)), '..'));
const rel = (p) => relative(root, p).split('\\').join('/');

const tiersFile = join(root, 'packages', 'core', 'dist', 'apiTiers.js');
if (!existsSync(tiersFile)) {
  console.error(`check-stable-evidence: ${rel(tiersFile)} is missing (run npm run build:core)`);
  process.exit(1);
}
const tiers = require(tiersFile);
const stable = [...tiers.STABLE_RUNTIME, ...Object.values(tiers.STABLE_SUBPATH).flat()].sort();

/** name -> Set of places. */
const evidence = new Map(stable.map((n) => [n, new Set()]));
const add = (name, place) => evidence.get(name)?.add(place);

// 1. Examples. Not their tests or expected output: collect() already marks test paths, verify.mjs is the example's
// own test and is excluded by name, and a name an example only writes in a comment is removed by the comment stripper.
const examples = join(root, 'examples');
if (existsSync(examples)) {
  const { uses } = collect([examples], ['verify.mjs']);
  for (const u of uses) {
    if (u.test || u.name === null || u.name === '*') continue;
    add(u.name, 'example ' + rel(u.file).split('/').slice(0, 2).join('/'));
  }
  for (const dir of readdirSync(examples, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const file of sourceFiles(join(examples, dir.name))) {
      // An engine's stable methods are the same names as the root functions: `engine.renderBookXml(...)`.
      for (const m of stripComments(readFileSync(file, 'utf8')).matchAll(/\bengine\.([A-Za-z_$][\w$]*)/g)) add(m[1], 'example examples/' + dir.name);
    }
  }
}

function sourceFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!['node_modules', 'dist', 'out', 'expected'].includes(e.name)) out.push(...sourceFiles(join(dir, e.name)));
    } else if (/\.(ts|mjs|cjs|js)$/.test(e.name) && e.name !== 'verify.mjs') out.push(join(dir, e.name));
  }
  return out;
}

// 2. The README's compiled snippets.
const readme = join(root, 'packages', 'core', 'README.md');
if (existsSync(readme)) {
  const fence = /^```(ts|typescript|js|javascript)[ \t]+(run|check|skip)[ \t]*\n([\s\S]*?)^```/gm;
  for (const m of readFileSync(readme, 'utf8').matchAll(fence)) {
    if (m[2] === 'skip') continue;
    for (const u of parseCoreImports(m[3])) if (u.name && u.name !== '*' && u.name !== 'default') add(u.name, 'README snippet');
  }
}

// 3. What obsidian-dita imports, measured and committed.
const fixture = join(root, 'packages', 'core', 'test', 'fixtures', 'obsidian-dita-imports.json');
if (existsSync(fixture)) {
  let imports;
  try {
    imports = JSON.parse(readFileSync(fixture, 'utf8'));
  } catch (e) {
    console.error(`check-stable-evidence: ${rel(fixture)} is not valid JSON (${e.message})`);
    process.exit(1);
  }
  for (const name of imports.runtime ?? []) add(name, 'obsidian-dita');
}

const missing = stable.filter((n) => evidence.get(n).size === 0);
if (list) {
  for (const n of stable) console.log(`${n.padEnd(30)} ${[...evidence.get(n)].sort().join(', ') || '-'}`);
}
if (missing.length) {
  console.error(`check-stable-evidence: ${missing.length} stable name(s) with no consumer:`);
  for (const n of missing) console.error(`  - ${n}`);
  console.error('Use each in an example or a compiled README snippet, or take it out of STABLE_RUNTIME / STABLE_SUBPATH in packages/core/src/apiTiers.ts.');
  process.exit(1);
}
console.log(`check-stable-evidence: ok (${stable.length} stable names, each used by an example, a README snippet or obsidian-dita).`);
