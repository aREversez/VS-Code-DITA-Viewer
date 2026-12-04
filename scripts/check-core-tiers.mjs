// The API tiers of @dita-viewer/core, checked against the built declarations (packages/core/DESIGN.md 5.4, 5.5).
//
// packages/core/src/apiTiers.ts lists the STABLE names. Everything else an entry exports must be exported by that
// entry's internal twin (`.` -> `./internal`, `./portable` -> `./portable/internal`). This fails when
//   1. an export of an entry is in neither tier, or in both (a new name has to be placed on purpose);
//   2. a name in the stable lists is exported nowhere, or `./node` exports something that is not stable;
//   3. a stable signature mentions a name that is internal: the root entry's stable run-time names are followed
//      through the declarations they reference (interfaces, aliases, `typeof` queries, heritage), and every
//      declaration on the way that the root or the internal entry exports must be stable. A type reached this way that is not in
//      STABLE_TYPES is the usual failure: list it, or change the signature;
//   3b. a name that obsidian-dita imports (test/fixtures/obsidian-dita-imports.json, measured with
//      scripts/list-core-imports.cjs) is not stable;
//   4. a type in STABLE_TYPES that the root exports is not reached from any stable run-time name, so the list
//      has a name that nothing justifies.
// The run-time half (every run-time export classified, the internal entry the same function as the root alias)
// is packages/core/test/apiTiers.test.ts. The types do not exist at run time, so they are read here.
//
// Not followed: the members of `Engine` and `EngineFunctions`. Both are on the subpaths only; test/deprecations.test.ts
// holds them to the stable methods (DESIGN.md 5.5).
//
//   node scripts/check-core-tiers.mjs                 (after npm run build:core; `npm run check:core-tiers` builds first)
//   node scripts/check-core-tiers.mjs --package <dir> another package directory with the same layout (the tests use this)
//   node scripts/check-core-tiers.mjs --list          print the stable types computed from the signatures

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { kindOf, referencedDeclarations, valuePaths } from './check-core-api.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const TWINS = [
  ['.', './internal'],
  ['./portable', './portable/internal'],
];
const EXEMPT_FROM_CLOSURE = new Set(['Engine', 'EngineFunctions']);

function programFor(dtsPaths) {
  return ts.createProgram(dtsPaths, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    skipLibCheck: true,
    noEmit: true,
    types: [],
  });
}

const VALUE_KINDS = new Set(['function', 'const', 'let', 'var', 'class', 'enum', 'namespace']);

/**
 * name -> declarations, for the exports of one declaration file. A value that the entry exports only as a type
 * (`export type * from './api'` on /portable re-exports every function of api.ts as a type) is left out: it is not
 * something a host can call there, and the entry that really exports it classifies it.
 */
function exportsOf(program, checker, dts) {
  const sf = program.getSourceFile(dts);
  const moduleSymbol = sf && checker.getSymbolAtLocation(sf);
  if (!moduleSymbol) throw new Error(`${dts} is not a module`);
  const paths = valuePaths(checker, sf);
  const out = new Map();
  for (const exp of checker.getExportsOfModule(moduleSymbol)) {
    const target = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
    const decls = target.declarations ?? [];
    const isValue = decls.some((d) => VALUE_KINDS.has(kindOf(d)));
    if (isValue && !paths.has(exp.name)) continue;
    out.set(exp.name, decls);
  }
  return out;
}

/** Returns { problems: string[], summary: string, types: string[] }. */
export function checkTiers(pkgDir) {
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  const tiersFile = join(pkgDir, 'dist', 'apiTiers.js');
  if (!existsSync(tiersFile)) throw new Error(`${relative(root, tiersFile)} is not built. Run npm run build:core first.`);
  const tiers = require(tiersFile);
  const runtime = new Set(tiers.STABLE_RUNTIME);
  const types = new Set(tiers.STABLE_TYPES);
  const subpath = tiers.STABLE_SUBPATH ?? {};
  const dtsOf = (key) => (pkg.exports[key] && typeof pkg.exports[key] === 'object' ? pkg.exports[key].types : undefined);
  const problems = [];
  const entries = new Map();
  const dts = [];
  for (const key of ['.', './internal', './portable', './portable/internal', './node']) {
    const t = dtsOf(key);
    if (!t) continue;
    const file = join(pkgDir, t);
    if (!existsSync(file)) throw new Error(`${relative(root, file)} is not built. Run npm run build:core first.`);
    entries.set(key, file);
    dts.push(file);
  }
  if (!entries.has('.')) throw new Error('the package has no "." entry with types');
  const program = programFor(dts);
  const checker = program.getTypeChecker();
  const exp = new Map([...entries].map(([key, file]) => [key, exportsOf(program, checker, file)]));

  const stableAt = (key, name) => runtime.has(name) || types.has(name) || (subpath[key] ?? []).includes(name);
  const everyStable = new Set([...runtime, ...types, ...Object.values(subpath).flat()]);

  // 1. classification
  for (const [key, twin] of TWINS) {
    if (!exp.has(key)) continue;
    if (!exp.has(twin)) {
      problems.push(`entry ${key} has no internal twin ${twin} in "exports"`);
      continue;
    }
    const internal = exp.get(twin);
    for (const name of exp.get(key).keys()) {
      const s = stableAt(key, name);
      const i = internal.has(name);
      if (s && i) problems.push(`${key}: '${name}' is stable (apiTiers.ts) and also exported by ${twin}; it is in one tier only`);
      if (!s && !i) problems.push(`${key}: '${name}' is in neither tier: list it in src/apiTiers.ts or export it from the internal entry (${twin})`);
    }
    for (const name of internal.keys()) {
      if (stableAt(key, name)) problems.push(`${twin}: '${name}' is stable and must not be exported from the internal entry`);
    }
  }
  if (exp.has('./node')) {
    const stableNode = new Set(subpath['./node'] ?? []);
    for (const name of exp.get('./node').keys()) if (!stableNode.has(name)) problems.push(`./node: '${name}' is not in STABLE_SUBPATH['./node']`);
    for (const name of stableNode) if (!exp.get('./node').has(name)) problems.push(`./node: stable '${name}' is not exported`);
  }
  // 2. every listed name exists somewhere
  const everywhere = new Set([...exp.values()].flatMap((m) => [...m.keys()]));
  for (const name of everyStable) if (!everywhere.has(name)) problems.push(`'${name}' is in a stable list of apiTiers.ts and exported by no entry`);
  for (const name of runtime) if (!exp.get('.').has(name)) problems.push(`.: stable run-time name '${name}' is not exported by the root entry`);

  // Hosts measured in use: every name obsidian-dita imports must be stable (5.4, criterion 2 and the 30 names of 5.2).
  // The fixture is part of the pin: a missing file is a failure, not a reason to skip the check.
  const measured = join(pkgDir, 'test', 'fixtures', 'obsidian-dita-imports.json');
  if (!existsSync(measured)) {
    problems.push(`${relative(root, measured)} is missing: it pins the names obsidian-dita imports (measure them with scripts/list-core-imports.cjs)`);
  } else {
    const fixture = JSON.parse(readFileSync(measured, 'utf8'));
    for (const name of [...fixture.runtime, ...fixture.types]) {
      if (!stableAt('.', name)) problems.push(`obsidian-dita imports '${name}' (${fixture.measuredAt}), which is not stable: a pinned consumer would break at the next tiering release`);
    }
  }

  // 3 and 4. the closure over the root entry's stable run-time names
  const rootExports = exp.get('.');
  const nameOfDecl = new Map();
  // The names of both tiers: the root exports only the stable ones, so a stable signature that mentions an
  // internal type is recognised by the internal entry's name for it.
  for (const m of [rootExports, exp.get('./internal') ?? new Map()]) {
    for (const [name, decls] of m) for (const d of decls) {
      const names = nameOfDecl.get(d) ?? nameOfDecl.set(d, []).get(d);
      if (!names.includes(name)) names.push(name);
    }
  }
  const reached = new Map(); // root export name -> first path that reached it
  const seen = new Set();
  const queue = [];
  for (const name of runtime) for (const d of rootExports.get(name) ?? []) queue.push({ d, path: [name] });
  while (queue.length) {
    const { d, path } = queue.shift();
    if (seen.has(d)) continue;
    seen.add(d);
    for (const ref of referencedDeclarations(checker, program, d)) {
      const names = nameOfDecl.get(ref);
      const refName = names?.[0] ?? ref.name?.getText() ?? '?';
      if (names) {
        for (const n of names) {
          if (!reached.has(n)) reached.set(n, [...path, n]);
          if (!stableAt('.', n) && !EXEMPT_FROM_CLOSURE.has(n)) {
            problems.push(`stable signature reaches internal '${n}': ${[...path, n].join(' -> ')}. Make '${n}' stable (STABLE_TYPES) or change the signature.`);
          }
        }
      }
      if (!seen.has(ref)) queue.push({ d: ref, path: names ? [...path, refName] : [...path, `(${refName})`] });
    }
  }
  for (const name of types) {
    if (rootExports.has(name) && !reached.has(name) && !runtime.has(name) && !EXEMPT_FROM_CLOSURE.has(name)) {
      problems.push(`'${name}' is in STABLE_TYPES but no stable run-time name's signature mentions it: remove it, or add the name that uses it`);
    }
  }
  const computed = [...reached.keys()].filter((n) => !runtime.has(n)).sort();
  const internalCount = exp.has('./internal') ? exp.get('./internal').size : 0;
  return {
    problems: [...new Set(problems)],
    types: computed,
    summary: `${runtime.size} stable run-time names, ${types.size} stable types, ${internalCount} internal names`,
  };
}

function main(argv) {
  const at = argv.indexOf('--package');
  const pkgDir = at >= 0 ? resolve(argv[at + 1]) : join(root, 'packages', 'core');
  let result;
  try {
    result = checkTiers(pkgDir);
  } catch (e) {
    console.error(`check-core-tiers: ${e.message}`);
    return 2;
  }
  if (argv.includes('--list')) {
    console.log(result.types.join('\n'));
    return 0;
  }
  if (result.problems.length) {
    console.error('check-core-tiers: the tiers and the declarations disagree:');
    for (const p of result.problems.slice(0, 60)) console.error(`  ${p}`);
    if (result.problems.length > 60) console.error(`  ... and ${result.problems.length - 60} more`);
    return 1;
  }
  console.log(`check-core-tiers: ok (${result.summary}).`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
