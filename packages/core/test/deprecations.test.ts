import * as assert from 'assert';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import * as ts from 'typescript';
import { STABLE_RUNTIME, STABLE_SUBPATH, STABLE_TYPES } from '../src/apiTiers';
import { RUNTIME_DEPENDENT } from '../src/exportKinds';

// The removal half of the tiering (DESIGN.md 5.5, 0.7.0): what 0.6.0 deprecated on the root, on /portable and on the
// Engine type is gone, nothing else was dropped with it, and the CHANGELOG says where each name went. Read from the
// sources with the TypeScript checker, because types and members are not run-time facts.
const coreRoot = resolve(__dirname, '..', '..');
const stable = new Set<string>([...STABLE_RUNTIME, ...STABLE_TYPES]);

describe('the 0.7.0 removal', function () {
  this.timeout(120000);
  const cfg = ts.readConfigFile(join(coreRoot, 'tsconfig.json'), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, coreRoot);
  const entry = (name: string): string => join(coreRoot, 'src', name).replace(/\\/g, '/');
  const program = ts.createProgram({
    rootNames: [entry('api.ts'), entry('portable.ts'), entry('engine.ts'), entry('internal.ts'), entry('portableInternal.ts')],
    options: { ...parsed.options, noEmit: true },
  });
  const checker = program.getTypeChecker();

  const exportsOf = (file: string): Set<string> => {
    const sf = program.getSourceFile(entry(file));
    const mod = sf && checker.getSymbolAtLocation(sf);
    assert.ok(mod, `${file} is not a module`);
    return new Set(checker.getExportsOfModule(mod).map((e) => e.name));
  };

  const membersOf = (typeName: string): string[] => {
    const sf = program.getSourceFile(entry('engine.ts'));
    const mod = sf && checker.getSymbolAtLocation(sf);
    assert.ok(mod);
    const sym = checker.getExportsOfModule(mod).find((e) => e.name === typeName);
    assert.ok(sym, `engine.ts does not export ${typeName}`);
    return checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(sym)).map((p) => p.name).sort();
  };

  /** The backticked names under one `###` heading of one release (or of "Unreleased"). */
  const listed = (release: RegExp, heading: string): Set<string> => {
    const text = readFileSync(join(coreRoot, 'CHANGELOG.md'), 'utf8');
    const block = text.split(/^## /m).find((part) => release.test(part));
    assert.ok(block, `CHANGELOG.md has no release matching ${release}`);
    const section = block.split(/^### /m).find((part) => part.startsWith(heading));
    assert.ok(section, `CHANGELOG.md: no "### ${heading}" under ${release}`);
    return new Set([...section.matchAll(/`([A-Za-z_$][\w$]*)`/g)].map((m) => m[1]));
  };

  const engineMethods = (): string[] => RUNTIME_DEPENDENT.filter((n) => !stable.has(n));

  it('the root and /portable export no type that is not stable', () => {
    const portableStable = new Set<string>([...stable, ...STABLE_SUBPATH['./portable']]);
    // /portable re-exports the root's types with `export type *`, which names the root's functions as types too.
    assert.deepStrictEqual([...exportsOf('api.ts')].filter((n) => !stable.has(n)), []);
    assert.deepStrictEqual([...exportsOf('portable.ts')].filter((n) => !portableStable.has(n)), []);
  });

  it('Engine has the stable methods and the platform; InternalEngine has all 51', () => {
    const stableMethods = RUNTIME_DEPENDENT.filter((n) => stable.has(n));
    assert.strictEqual(stableMethods.length, 12);
    assert.deepStrictEqual(membersOf('Engine'), ['platform', ...stableMethods].sort());
    assert.deepStrictEqual(membersOf('InternalEngine'), ['platform', ...RUNTIME_DEPENDENT].sort());
  });

  it('every name 0.6.0 deprecated is exported by the internal entry and not by the root', () => {
    const deprecated = [...listed(/^0\.6\.0 /, 'Deprecated')].filter((n) => !['asInternal'].includes(n) && exportsOf('internal.ts').has(n));
    const internal = exportsOf('internal.ts');
    const root = exportsOf('api.ts');
    assert.strictEqual(deprecated.length, 147, '137 run-time names and 10 types');
    assert.deepStrictEqual(deprecated.filter((n) => !internal.has(n) || root.has(n)), []);
  });

  it('the CHANGELOG lists, under Breaking, exactly what was removed', () => {
    // 0.7.0 is "Unreleased" until its release commit.
    const text = readFileSync(join(coreRoot, 'CHANGELOG.md'), 'utf8');
    const release = /^## 0\.7\.0 /m.test(text) ? /^0\.7\.0 / : /^Unreleased/;
    const breaking = listed(release, 'Breaking');
    const internal = exportsOf('internal.ts');
    const removed = [...listed(/^0\.6\.0 /, 'Deprecated')].filter((n) => internal.has(n) && n !== 'asInternal');
    const expected = new Set([...removed, ...engineMethods()]);
    assert.deepStrictEqual([...expected].filter((n) => !breaking.has(n)).sort(), [], 'removed but not listed');
    // The prose of the section also names these.
    const prose = new Set(['asInternal', 'Engine', 'EngineFunctions']);
    assert.deepStrictEqual([...breaking].filter((n) => !expected.has(n) && !prose.has(n)).sort(), [], 'listed but not removed');
  });
});
