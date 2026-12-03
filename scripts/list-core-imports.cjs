// Lists the names a consumer imports from @dita-viewer/core (packages/core/DESIGN.md 5.2, Appendix A).
//
// The one-line grep in Appendix A reads single-line imports only. This reads what a consumer really writes:
// single- and multi-line `import { a, b } from`, `import type { ... }`, `type` specifiers inside a
// brace list, `export { ... } from` re-exports, `import * as ns` and `require()` / `import()` of the package
// (recorded as the name `*`), and side-effect imports of a subpath such as the stylesheet. Names are grouped
// by the specifier they come from (`@dita-viewer/core`, `@dita-viewer/core/node`, ...) and by where they are
// used (source or tests).
//
// A name is "type-only by syntax" when every use of it is written as a type import. With `--dist <dir>`
// (core's built `dist/`) the script also loads the root entry and splits the names into runtime exports and
// the rest, which is the exact count: an interface imported without the `type` keyword is a type, but not
// by syntax.
//
// Usage:
//   node scripts/list-core-imports.cjs <dir>... [--dist packages/core/dist] [--exclude <path-suffix>]... [--json]
//
// Files it does not read: this script's own test file, src/test/editor/listCoreImports.test.ts, is skipped
// wherever it appears in the scanned tree (matched by path suffix). Its fixtures write import statements
// inside string literals, which the parser would count, so without the skip the numbers recorded in
// DESIGN.md 5.11 would not reproduce at HEAD (measured: 118/45 instead of 117/36). `--exclude` adds more
// path-suffix exclusions for the same situation in another tree.
//
// What it cannot see: an import assembled at run time, an import written after a ` // ` inside a string on the
// same line (read as a trailing comment), and a specifier inside a template string that is not
// an import (it would be read as one). A name that is not an identifier (a quoted import name, or a match
// that crossed a string boundary, such as `\n  parseDita` from a multi-line fixture written inside a string)
// is dropped rather than counted.
const fs = require('fs');
const path = require('path');

const PKG = '@dita-viewer/core';
const SKIP_DIR = new Set(['node_modules', 'dist', 'dist-test', 'dist-esm', 'out', '.git', '.vscode-test']);
const SOURCE_EXT = /\.(ts|tsx|js|cjs|mjs)$/;
const TEST_PATH = /(^|[\\/])(test|tests|test-e2e|test-visual|e2e)([\\/])|\.(test|spec)\.[cm]?[jt]sx?$/;
// An import name is an identifier; anything else is a quoted name or a match that crossed a string boundary.
const IDENT = /^[A-Za-z_$][\w$]*$/;
// Not consumers: this script's own test file writes import statements inside string literals as fixtures.
const SELF_FIXTURES = ['src/test/editor/listCoreImports.test.ts'];

const isCore = (spec) => spec === PKG || spec.startsWith(PKG + '/');

/**
 * Removes comments so an import written in prose is not counted: block comments, full-line `//` comments and
 * trailing `//` comments. A trailing comment is recognised only when the `//` follows whitespace, so the `//`
 * of a URL in a string (`'https://...'`) is not mistaken for one. Strings are otherwise left alone, so a
 * string that contains ` // ` loses the rest of its line.
 */
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/.*$/gm, '$1');
}

/**
 * Reads one file's text and returns the uses of the package in it:
 * [{ spec, name, typeOnly }]. `name` is '*' for a namespace import, a require or a dynamic import, and
 * null for a side-effect import (it names nothing; the specifier is the fact).
 */
function parseCoreImports(source) {
  const text = stripComments(source);
  const uses = [];
  // import|export [type] { ... } from '<spec>'   and   import|export [type] * [as x] from '<spec>'
  const braced = /\b(import|export)\s+(type\s+)?(?:([A-Za-z_$][\w$]*)\s*,\s*)?\{([^}]*)\}\s*from\s*(['"])([^'"]+)\5/g;
  let m;
  while ((m = braced.exec(text))) {
    const spec = m[6];
    if (!isCore(spec)) continue;
    const wholeType = Boolean(m[2]);
    if (m[3]) uses.push({ spec, name: 'default', typeOnly: false });
    for (let part of m[4].split(',')) {
      part = part.trim();
      if (!part) continue;
      let typeOnly = wholeType;
      if (/^type\s+/.test(part)) {
        typeOnly = true;
        part = part.replace(/^type\s+/, '');
      }
      const name = part.split(/\s+as\s+/)[0].trim();
      if (!IDENT.test(name)) continue;
      uses.push({ spec, name, typeOnly });
    }
  }
  const star = /\b(?:import|export)\s+(type\s+)?\*\s*(?:as\s+[A-Za-z_$][\w$]*\s*)?from\s*(['"])([^'"]+)\2/g;
  while ((m = star.exec(text))) if (isCore(m[3])) uses.push({ spec: m[3], name: '*', typeOnly: Boolean(m[1]) });
  const defaultOrNs = /\bimport\s+(type\s+)?[A-Za-z_$][\w$]*\s*(?:,\s*\*\s*as\s+[A-Za-z_$][\w$]*\s*)?from\s*(['"])([^'"]+)\2/g;
  while ((m = defaultOrNs.exec(text))) if (isCore(m[3])) uses.push({ spec: m[3], name: 'default', typeOnly: Boolean(m[1]) });
  const sideEffect = /\bimport\s*(['"])([^'"]+)\1/g;
  while ((m = sideEffect.exec(text))) if (isCore(m[2])) uses.push({ spec: m[2], name: null, typeOnly: false });
  const call = /\b(?:require|import)\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  while ((m = call.exec(text))) if (isCore(m[2])) uses.push({ spec: m[2], name: '*', typeOnly: false });
  return uses;
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIR.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (SOURCE_EXT.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

/** True for a file the scanner must not read as a consumer (a path suffix match, forward slashes). */
function skipped(file, excludes) {
  const normalized = file.replace(/\\/g, '/');
  return SELF_FIXTURES.concat(excludes.map((e) => e.replace(/\\/g, '/'))).some((s) => normalized.endsWith(s));
}

/** Collects every use under `dirs`. Returns { files, uses: [{ file, test, spec, name, typeOnly }] }. */
function collect(dirs, excludes = []) {
  const uses = [];
  let files = 0;
  for (const dir of dirs) {
    for (const file of walk(path.resolve(dir), [])) {
      if (skipped(file, excludes)) continue;
      files++;
      const test = TEST_PATH.test(path.relative(path.resolve(dir), file)) || TEST_PATH.test(file);
      for (const u of parseCoreImports(fs.readFileSync(file, 'utf8'))) uses.push({ file, test, ...u });
    }
  }
  return { files, uses };
}

/** Groups uses by specifier, then by name: { spec: { name: { files, source, tests, typeOnly } } }. */
function summarize(uses) {
  const bySpec = {};
  const seen = new Set();
  for (const u of uses) {
    const names = (bySpec[u.spec] ??= {});
    const key = u.name === null ? '(side effect)' : u.name;
    const e = (names[key] ??= { files: 0, source: 0, tests: 0, typeOnly: true });
    const once = u.spec + '\0' + key + '\0' + u.file;
    if (!seen.has(once)) {
      seen.add(once);
      e.files++;
      if (u.test) e.tests++;
      else e.source++;
    }
    if (!u.typeOnly) e.typeOnly = false;
  }
  return bySpec;
}

/** Splits the root names into runtime exports and the rest, using core's built dist/. `only` filters the names. */
function splitByRuntime(bySpec, distDir, only) {
  const root = bySpec[PKG] || {};
  const runtime = new Set(Object.keys(require(path.resolve(distDir, 'index.js'))));
  const result = { runtime: [], other: [] };
  for (const name of Object.keys(root).sort()) {
    if (name === '*' || name === 'default' || !only(root[name])) continue;
    (runtime.has(name) ? result.runtime : result.other).push(name);
  }
  return result;
}

function main(argv) {
  const dirs = [];
  const excludes = [];
  let dist = null;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dist') dist = argv[++i];
    else if (argv[i] === '--exclude') excludes.push(argv[++i]);
    else if (argv[i] === '--json') json = true;
    else dirs.push(argv[i]);
  }
  if (dirs.length === 0) {
    console.error('Usage: node scripts/list-core-imports.cjs <dir>... [--dist packages/core/dist] [--exclude <path-suffix>]... [--json]');
    return 2;
  }
  const { files, uses } = collect(dirs, excludes);
  const bySpec = summarize(uses);
  const report = { files, specifiers: {} };
  for (const [spec, names] of Object.entries(bySpec)) {
    const list = Object.keys(names).sort();
    report.specifiers[spec] = {
      names: list.length,
      typeOnlyBySyntax: list.filter((n) => names[n].typeOnly).length,
      list: names,
    };
  }
  if (dist) {
    report.runtime = {
      all: splitByRuntime(bySpec, dist, () => true),
      source: splitByRuntime(bySpec, dist, (e) => e.source > 0),
    };
  }
  if (json) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  console.log(`${files} files read`);
  for (const [spec, s] of Object.entries(report.specifiers)) {
    console.log(`${spec}: ${s.names} names (${s.typeOnlyBySyntax} type-only by syntax)`);
    console.log('  ' + Object.keys(s.list).sort().join(' '));
  }
  if (report.runtime) {
    const r = report.runtime;
    console.log(`root names by the built entry, in source and tests: ${r.all.runtime.length} runtime, ${r.all.other.length} not a runtime export (types)`);
    console.log(`root names by the built entry, in source only:      ${r.source.runtime.length} runtime, ${r.source.other.length} not a runtime export (types)`);
  }
  return 0;
}

module.exports = { parseCoreImports, collect, summarize, stripComments };
if (require.main === module) process.exit(main(process.argv.slice(2)));
