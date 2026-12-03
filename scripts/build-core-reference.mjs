// Builds the API reference of @dita-viewer/core into site with TypeDoc (DESIGN.md D6, 5.6).
//
//   npm run docs:api        (builds core first; output in site, which is not committed)
//
// The reference is of the STABLE API only. TypeDoc is given three generated entry modules, one per public entry
// (`@dita-viewer/core`, `/portable`, `/node`), that re-export exactly the names dist/apiTiers.js lists as stable
// and the built entry declares. So the 149 deprecated root aliases and everything under /internal are not in it,
// and a name that is stable but not exported by an entry fails the build instead of being left out.
// The comments it is made from are checked by check:core-jsdoc.
//
// The generated modules live in packages/core/.typedoc/ (not committed). Warnings fail the build: a broken
// {@link} or a type that is used but not exported is a hole in the reference.

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'packages', 'core');
const outDir = join(root, 'site');
const genDir = join(pkgDir, '.typedoc');

const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const tiersFile = join(pkgDir, 'dist', 'apiTiers.js');
if (!existsSync(tiersFile)) fail('packages/core is not built. Run npm run build:core first.');
const tiers = require(tiersFile);
const stable = new Set([...tiers.STABLE_RUNTIME, ...tiers.STABLE_TYPES, ...Object.values(tiers.STABLE_SUBPATH ?? {}).flat()]);

const entries = [
  { key: '.', title: '@dita-viewer/core', file: 'core', src: '../src/index', blurb: 'The root entry: parsing, resolving, rendering and project analysis.' },
  { key: './portable', title: '@dita-viewer/core/portable', file: 'portable', src: '../src/portable', blurb: 'The entry that reaches no Node built-in: the engine, the memory file system and path operations.' },
  { key: './node', title: '@dita-viewer/core/node', file: 'node', src: '../src/node/index', blurb: 'The Node platform: `fs` and `path` behind the `Platform` interface.' },
];
const dts = entries.map((e) => join(pkgDir, pkg.exports[e.key].types));
const program = ts.createProgram(dts, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, moduleResolution: ts.ModuleResolutionKind.Node10, skipLibCheck: true, noEmit: true, types: [] });
const checker = program.getTypeChecker();

rmSync(genDir, { recursive: true, force: true });
mkdirSync(genDir, { recursive: true });
const claimed = new Set();
const modules = [];
entries.forEach((e, i) => {
  const sf = program.getSourceFile(dts[i]);
  const names = checker.getExportsOfModule(checker.getSymbolAtLocation(sf)).filter((s) => stable.has(s.name) && !claimed.has(s.name));
  const lines = [`/**\n * ${e.blurb}\n *\n * @module ${e.title}\n */`];
  for (const s of names) {
    claimed.add(s.name);
    const target = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
    const isType = !(target.flags & ts.SymbolFlags.Value);
    lines.push(`export ${isType ? 'type ' : ''}{ ${s.name} } from '${e.src}';`);
  }
  writeFileSync(join(genDir, `${e.file}.ts`), lines.join('\n') + '\n');
  modules.push({ e, count: names.length });
});
const missing = [...stable].filter((n) => !claimed.has(n));
if (missing.length) fail(`stable names that no entry exports: ${missing.join(', ')}`);

writeFileSync(
  join(genDir, 'tsconfig.json'),
  JSON.stringify({ extends: '../tsconfig.json', compilerOptions: { rootDir: '..' }, include: ['*.ts', '../src/**/*'] }),
);
rmSync(outDir, { recursive: true, force: true });
const typedoc = join(root, 'node_modules', 'typedoc', 'bin', 'typedoc');
// TypeDoc treats --entryPoints as globs; on Windows globs must use forward-slash
// separators (path.join emits backslashes). Convert entry-point paths to POSIX.
const toPosix = (p) => p.replace(/\\/g, '/');
// Every type that a stable signature mentions is in the stable tier, so the reference has a page for it, and TypeDoc
// fails the build for one that is not (validation.notExported). These are the exceptions, and all of them are reached
// only through the `Engine` members that are tagged @deprecated and leave the type in 0.7.0 (DESIGN.md 5.5), or are the
// two helper interfaces `EngineFunctions` is built from. Delete the list when those members go.
const INTENTIONALLY_NOT_EXPORTED = [
  'BuildRenderContextInput',
  'BuiltRenderContext',
  'ConrefMark',
  'DeprecatedEngineFunctions',
  'FileReader',
  'MapEntry',
  'NodeOrigin',
  'RenderContext',
  'StableEngineFunctions',
  'TopicRenderInput',
  'TopicRenderResult',
];

const r = spawnSync(
  process.execPath,
  [
    typedoc,
    '--tsconfig', toPosix(join(genDir, 'tsconfig.json')),
    ...entries.flatMap((e) => ['--entryPoints', toPosix(join(genDir, `${e.file}.ts`))]),
    '--out', toPosix(outDir),
    '--name', '@dita-viewer/core',
    '--readme', toPosix(join(pkgDir, 'README.md')),
    ...['COVERAGE.md', 'CHANGELOG.md', 'ARCHITECTURE.md', 'DESIGN.md', 'styles/TOKENS.md'].flatMap((f) => ['--projectDocuments', toPosix(join(pkgDir, f))]),
    '--hideGenerator',
    '--treatWarningsAsErrors',
    '--validation.notExported', 'true',
    ...INTENTIONALLY_NOT_EXPORTED.flatMap((n) => ['--intentionallyNotExported', n]),
    '--sourceLinkTemplate', `https://github.com/aREversez/VS-Code-DITA-Viewer/blob/${process.env.DOCS_REF ?? 'dev'}/{path}#L{line}`,
  ],
  { encoding: 'utf8', cwd: root },
);
rmSync(genDir, { recursive: true, force: true });
process.stdout.write(r.stdout);
process.stderr.write(r.stderr);
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`docs:api: ${modules.map((m) => `${m.count} names from ${m.e.title}`).join(', ')} -> ${relative(root, outDir)}`);

function fail(message) {
  console.error(`docs:api: ${message}`);
  process.exit(1);
}
