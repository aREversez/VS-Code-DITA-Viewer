#!/usr/bin/env node
// Build every package under examples/ and run its `verify` script (DESIGN.md 5.7).
//
// An example is a directory under examples/ with a package.json; `sample` is the DITA project they read.
// For each one this runs `npm run build` and then `npm run verify` in that package, in name order, and
// reports every failure before it exits, so one broken example does not hide another. typecheck-examples.cjs
// has already checked the shape of each package; an example with no `verify` script fails here, because an
// example nothing runs is the doc rot this gate exists to stop.
//
// Usage: node scripts/run-examples.cjs   (EXAMPLES_ROOT=<dir> runs another tree; the test uses it)
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = process.env.EXAMPLES_ROOT ? path.resolve(process.env.EXAMPLES_ROOT) : path.resolve(__dirname, '..', 'examples');
const NOT_PACKAGES = new Set(['sample', 'node_modules']);
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function npmRun(dir, script) {
  return spawnSync(NPM, ['run', script], { cwd: dir, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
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
  const failed = [];
  for (const name of names) {
    const dir = path.join(ROOT, name);
    // The same two conditions typecheck-examples.cjs reports: name the directory, and go on to the next.
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    } catch (e) {
      failed.push(e.code === 'ENOENT' ? `${name}: no package.json (only "sample" may be a directory without one)` : `${name}: package.json is not valid JSON (${e.message})`);
      continue;
    }
    if (!pkg.scripts || !pkg.scripts.verify) {
      failed.push(`${name}: package.json has no "verify" script`);
      continue;
    }
    console.log(`\n== examples/${name}`);
    if (!npmRun(dir, 'build')) failed.push(`${name}: build failed`);
    else if (!npmRun(dir, 'verify')) failed.push(`${name}: verify failed`);
  }
  if (failed.length) {
    console.error('\nexamples: ' + failed.length + ' problem(s)');
    for (const f of failed) console.error('  - ' + f);
    return 1;
  }
  console.log(`\nexamples: ${names.length} package(s) built and verified: ${names.join(', ')}`);
  return 0;
}

process.exit(main());
