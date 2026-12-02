// Every stable name of @dita-viewer/core has a JSDoc summary (packages/core/DESIGN.md 5.4 criterion 4, 5.6).
//
// Reads the BUILT declaration files of the entries in packages/core/package.json "exports" (`.`, `./portable`,
// `./node`; the internal twins are not read) through the TypeScript compiler API, takes the stable names from
// dist/apiTiers.js, and fails for a stable name whose declaration has no documentation comment text. The
// reference that is generated from these comments (docs/api, DESIGN.md D6) is only as good as they are, which is
// why a missing one is a failure here and not a gap in the output.
//
//   npm run check:core-jsdoc                      part of `verify` (builds core first)
//   node scripts/check-core-jsdoc.mjs --package <dir>   check another package directory (the tests use this)
//
// What counts: for a function or a const, the comment on the declaration the name resolves to (an alias such as
// `export { f } from './x'` is followed); for an interface or a type alias, the comment on the type itself, not on
// its members. A comment that holds only tags (`@deprecated`) has no summary. Whether the summary is TRUE is not
// something a script can check; the reviewer of a change to a stable name reads it.
//
// The members of `Engine` that carry no @deprecated tag are checked as well, each on its own declaration.

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Returns { problems: string[], checked: number }. */
export function checkJsdoc(pkgDir) {
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  const tiersFile = join(pkgDir, 'dist', 'apiTiers.js');
  if (!existsSync(tiersFile)) throw new Error(`${relative(root, tiersFile)} is not built. Run npm run build:core first.`);
  const tiers = require(tiersFile);
  const names = [...new Set([...tiers.STABLE_RUNTIME, ...tiers.STABLE_TYPES, ...Object.values(tiers.STABLE_SUBPATH ?? {}).flat()])].sort();

  const files = [];
  for (const key of ['.', './portable', './node']) {
    const t = pkg.exports?.[key]?.types;
    if (!t) continue;
    const file = join(pkgDir, t);
    if (!existsSync(file)) throw new Error(`${relative(root, file)} is not built. Run npm run build:core first.`);
    files.push(file);
  }
  if (files.length === 0) throw new Error('the package has no entry with types');
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  });
  const checker = program.getTypeChecker();
  const exported = new Map();
  for (const file of files) {
    const sf = program.getSourceFile(file);
    const moduleSymbol = sf && checker.getSymbolAtLocation(sf);
    if (!moduleSymbol) throw new Error(`${file} is not a module`);
    for (const s of checker.getExportsOfModule(moduleSymbol)) {
      const target = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
      const prev = exported.get(s.name);
      // keep the first entry that gives the name a summary, else the first that exports it
      if (!prev || (!summaryOf(checker, prev) && summaryOf(checker, target))) exported.set(s.name, target);
    }
  }

  const problems = [];
  for (const name of names) {
    const sym = exported.get(name);
    if (!sym) {
      problems.push(`${name}: a stable name that no entry exports`);
      continue;
    }
    if (!summaryOf(checker, sym)) {
      const d = sym.declarations?.[0];
      const where = d ? `${relative(pkgDir, d.getSourceFile().fileName).split('\\').join('/')}:${d.getSourceFile().getLineAndCharacterOfPosition(d.getStart()).line + 1}` : 'no declaration';
      problems.push(`${name}: no JSDoc summary (${where})`);
    }
  }

  // The methods of `Engine` that are not tagged @deprecated are the stable ones. A mapped type would not carry the JSDoc
  // of the function it maps, so each member needs its own summary (packages/core/src/engine.ts).
  const engine = exported.get('Engine');
  let members = 0;
  if (engine) {
    for (const prop of checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(engine))) {
      if (prop.getJsDocTags(checker).some((t) => t.name === 'deprecated')) continue;
      members++;
      if (!summaryOf(checker, prop)) {
        const d = prop.declarations?.[0];
        const where = d ? `${relative(pkgDir, d.getSourceFile().fileName).split('\\').join('/')}:${d.getSourceFile().getLineAndCharacterOfPosition(d.getStart()).line + 1}` : 'no declaration';
        problems.push(`Engine.${prop.name}: no JSDoc summary (${where})`);
      }
    }
  }
  return { problems, checked: names.length, members };
}

function summaryOf(checker, symbol) {
  return ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
}

function main(argv) {
  const at = argv.indexOf('--package');
  const pkgDir = at >= 0 ? resolve(argv[at + 1]) : join(root, 'packages', 'core');
  let result;
  try {
    result = checkJsdoc(pkgDir);
  } catch (e) {
    console.error(`check-core-jsdoc: ${e.message}`);
    return 2;
  }
  if (result.problems.length) {
    console.error(`check-core-jsdoc: ${result.problems.length} stable name${result.problems.length === 1 ? '' : 's'} without a summary:`);
    for (const p of result.problems) console.error(`  ${p}`);
    return 1;
  }
  console.log(`check-core-jsdoc: ok (${result.checked} stable names and ${result.members} stable Engine members, each with a JSDoc summary).`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
