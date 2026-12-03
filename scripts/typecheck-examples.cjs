#!/usr/bin/env node
// Typecheck every package under examples/ and check that each has the shape DESIGN.md 5.7 asks of it.
//
// An example is a directory under examples/ with a package.json. `sample` is the exception: it is the
// DITA project the examples read, not a package. For each example this script asserts
//   - package.json is "private": true (the examples are not published) and depends on
//     "@dita-viewer/core": "*", the same range the extension uses, so the workspace link is what runs;
//   - no file imports @dita-viewer/core/internal or /portable/internal (the stable names are the point);
//   - a tsconfig.json exists, and `tsc --noEmit -p` on it is clean.
// Zero examples is a valid state (the directory is created before the first example); a directory that
// is neither `sample` nor a package fails, so an example cannot sit outside the gate by a missing file.
//
// Usage: node scripts/typecheck-examples.cjs   (EXAMPLES_ROOT=<dir> checks another tree; the test uses it)
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = process.env.EXAMPLES_ROOT ? path.resolve(process.env.EXAMPLES_ROOT) : path.resolve(__dirname, '..', 'examples');
const NOT_PACKAGES = new Set(['sample', 'node_modules']);

// The examples show that the stable API is enough, so none of them may import the internal entries. The
// deprecation gate (check:no-deprecated) cannot see this: a name imported from /internal is not deprecated there.
const INTERNAL_IMPORT = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)['"]@dita-viewer\/core\/(?:portable\/)?internal['"]/;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'expected']);

function internalImports(dir, name, base = dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) found.push(...internalImports(full, name, base));
    } else if (/\.(?:ts|mts|cts|js|mjs|cjs)$/.test(entry.name) && INTERNAL_IMPORT.test(fs.readFileSync(full, 'utf8'))) {
      found.push(`${name}: ${path.relative(base, full).split(path.sep).join('/')} imports an internal entry of @dita-viewer/core (an example uses the stable names only)`);
    }
  }
  return found;
}

function problemsOf(dir, name) {
  const found = [];
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return [`${name}: no package.json (only "sample" may be a directory without one)`];
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch (e) {
    return [`${name}: package.json is not valid JSON (${e.message})`];
  }
  if (pkg.private !== true) found.push(`${name}: package.json must have "private": true`);
  if ((pkg.dependencies || {})['@dita-viewer/core'] !== '*') found.push(`${name}: dependencies must have "@dita-viewer/core": "*"`);
  if (!fs.existsSync(path.join(dir, 'tsconfig.json'))) found.push(`${name}: no tsconfig.json`);
  found.push(...internalImports(dir, name));
  return found;
}

function main() {
  if (!fs.existsSync(ROOT)) {
    console.log('no examples/ directory');
    return 0;
  }
  const names = fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !NOT_PACKAGES.has(d.name))
    .map((d) => d.name)
    .sort();
  const problems = [];
  const tsc = require.resolve('typescript/bin/tsc');
  for (const name of names) {
    const dir = path.join(ROOT, name);
    const shape = problemsOf(dir, name);
    problems.push(...shape);
    if (shape.length) continue;
    const r = spawnSync(process.execPath, [tsc, '--noEmit', '-p', dir], { encoding: 'utf8' });
    if (r.status !== 0) problems.push(`${name}: typecheck failed\n${(r.stdout + r.stderr).trim()}`);
  }
  if (problems.length) {
    console.error('examples: ' + problems.length + ' problem(s)');
    for (const p of problems) console.error('  - ' + p);
    return 1;
  }
  console.log(`examples: ${names.length} package(s) typecheck` + (names.length ? ': ' + names.join(', ') : ''));
  return 0;
}

process.exit(main());
