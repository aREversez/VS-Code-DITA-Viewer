#!/usr/bin/env node
// Typecheck every package under examples/ and check that each has the shape DESIGN.md 5.7 asks of it.
//
// An example is a directory under examples/ with a package.json. `sample` is the exception: it is the
// DITA project the examples read, not a package. For each example this script asserts
//   - package.json is "private": true (the examples are not published) and depends on
//     "@dita-viewer/core": "*", the same range the extension uses, so the workspace link is what runs;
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
