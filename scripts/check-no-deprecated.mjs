// Fails when the extension uses a name that @dita-viewer/core has deprecated (packages/core/DESIGN.md 5.5, step 5).
//
// Since 0.6.0 every name of the root entry and of /portable that is not stable carries `@deprecated` and leaves
// the entry in 0.7.0; the extension imports them from the /internal entries. This script is what keeps it so: a
// new `import { somethingInternal } from '@dita-viewer/core'` is a deprecated use and fails here, not at 0.7.0.
//
// The guard is the TypeScript compiler's own deprecation diagnostic (code 6385, a suggestion diagnostic that
// `tsc` does not print, so it is read through the language service) on every file of tsconfig.json (src/, tests
// included). Only a name whose declaration is in @dita-viewer/core counts: a deprecated API of `vscode` or of a
// library is a different question, reported as a number and not failed on.
//
// Three projects hold code that imports core: tsconfig.json (src/, without src/test-visual), tsconfig.visual.json
// (src/test-visual and the template files it bundles) and tsconfig.e2e.json (src/test-e2e), and so does the
// tsconfig.json of every example under examples/. All of them are read by default; a file that is in more than one is reported once.
//
//   npm run check:no-deprecated          builds core first, then checks
//   node scripts/check-no-deprecated.mjs [--tsconfig <file>]... [--core <fragment>]   (the tests use both; --tsconfig repeats)

import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The projects of this repository that import @dita-viewer/core, relative to the repository root. */
export const DEFAULT_TSCONFIGS = ['tsconfig.json', 'tsconfig.visual.json', 'tsconfig.e2e.json'];

/**
 * The tsconfig.json of every example under examples/ (DESIGN.md 5.7): they exist to show that the stable API is
 * enough, so a deprecated name in one of them is a failure like one in the extension.
 */
export function exampleTsconfigs(examplesRoot = resolve(root, 'examples')) {
  if (!existsSync(examplesRoot)) return [];
  return readdirSync(examplesRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(examplesRoot, d.name, 'tsconfig.json')))
    .map((d) => resolve(examplesRoot, d.name, 'tsconfig.json'))
    .sort();
}

/** Is this declaration file part of @dita-viewer/core, whether reached by the workspace link or by its real path? */
const isCoreFile = (file, fragment) => file.replace(/\\/g, '/').includes(fragment);

/** The deprecated uses of core names under one tsconfig: [{ file, line, column, text }], and how many other deprecations were ignored. */
export function findDeprecatedUses(tsconfigPath, coreFragment = '/packages/core/') {
  const cfg = ts.getParsedCommandLineOfConfigFile(tsconfigPath, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    },
  });
  if (!cfg) throw new Error(`cannot read ${tsconfigPath}`);
  const host = {
    getScriptFileNames: () => cfg.fileNames,
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => (ts.sys.fileExists(f) ? ts.ScriptSnapshot.fromString(ts.sys.readFile(f)) : undefined),
    getCurrentDirectory: () => dirname(tsconfigPath),
    getCompilationSettings: () => cfg.options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  };
  const ls = ts.createLanguageService(host);
  const uses = [];
  let others = 0;
  for (const file of cfg.fileNames) {
    if (file.endsWith('.d.ts')) continue;
    const sf = ls.getProgram().getSourceFile(file);
    for (const d of ls.getSuggestionDiagnostics(file)) {
      if (!d.reportsDeprecated || d.start === undefined) continue;
      const defs = ls.getDefinitionAtPosition(file, d.start) ?? [];
      const real = (f) => ts.sys.realpath?.(f) ?? f;
      if (!defs.some((def) => isCoreFile(def.fileName, coreFragment) || isCoreFile(real(def.fileName), coreFragment))) {
        others++;
        continue;
      }
      const { line, character } = sf.getLineAndCharacterOfPosition(d.start);
      uses.push({ file, line: line + 1, column: character + 1, text: ts.flattenDiagnosticMessageText(d.messageText, ' ') });
    }
  }
  return { uses, others };
}

function main(argv) {
  const all = (flag) => argv.flatMap((a, i) => (a === flag && argv[i + 1] !== undefined ? [argv[i + 1]] : []));
  const core = all('--core')[0] ?? '/packages/core/';
  const given = all('--tsconfig');
  const projects = given.length ? given.map((f) => resolve(f)) : [...DEFAULT_TSCONFIGS.map((f) => resolve(root, f)), ...exampleTsconfigs()];
  const seen = new Set();
  const uses = [];
  let others = 0;
  for (const tsconfig of projects) {
    const found = findDeprecatedUses(tsconfig, core);
    others += found.others;
    for (const u of found.uses) {
      const key = `${u.file}:${u.line}:${u.column}:${u.text}`;
      if (!seen.has(key)) {
        seen.add(key);
        uses.push(u);
      }
    }
  }
  const read = projects.map((f) => relative(root, f) || f).join(', ');
  if (uses.length) {
    const byName = new Map();
    for (const u of uses) byName.set(u.text, (byName.get(u.text) ?? 0) + 1);
    console.error(`check-no-deprecated: ${uses.length} use(s) of a deprecated @dita-viewer/core name:`);
    for (const u of uses.slice(0, 30)) console.error(`  ${relative(root, u.file)}:${u.line}:${u.column}  ${u.text}`);
    if (uses.length > 30) console.error(`  ... and ${uses.length - 30} more`);
    console.error(`Names: ${[...byName.keys()].map((t) => t.replace(/ is deprecated\.$/, '')).join(' ')}`);
    console.error("Import them from '@dita-viewer/core/internal' (or '@dita-viewer/core/portable/internal'), or promote the name to the stable tier (packages/core/src/apiTiers.ts).");
    return 1;
  }
  console.log(`check-no-deprecated: no use of a deprecated @dita-viewer/core name in ${read} (${others} other deprecation(s) ignored).`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
