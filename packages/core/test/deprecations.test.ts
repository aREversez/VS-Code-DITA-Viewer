import * as assert from 'assert';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';
import * as ts from 'typescript';
import { STABLE_RUNTIME, STABLE_SUBPATH, STABLE_TYPES } from '../src/apiTiers';
import { RUNTIME_DEPENDENT } from '../src/exportKinds';

// The deprecation half of the tiering (DESIGN.md 5.5): every internal name that stays on the root and on /portable
// carries @deprecated, no stable name does, the Engine type tags its 39 internal methods, and the CHANGELOG names
// exactly what is deprecated. Read from the sources with the TypeScript checker, because a tag is not a run-time fact.
const coreRoot = resolve(__dirname, '..', '..');
const stable = new Set<string>([...STABLE_RUNTIME, ...STABLE_TYPES]);
const portableStable = new Set<string>([...stable, ...STABLE_SUBPATH['./portable']]);

describe('deprecated aliases and the Engine tags', function () {
  this.timeout(120000);
  const cfg = ts.readConfigFile(join(coreRoot, 'tsconfig.json'), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, coreRoot);
  const entry = (name: string): string => join(coreRoot, 'src', name).replace(/\\/g, '/');
  const program = ts.createProgram({
    rootNames: [entry('api.ts'), entry('portable.ts'), entry('engine.ts'), entry('internal.ts'), entry('portableInternal.ts')],
    options: { ...parsed.options, noEmit: true },
  });
  const checker = program.getTypeChecker();

  /** name -> whether every declaration the export resolves to carries @deprecated. */
  const exportsOf = (file: string): Map<string, boolean> => {
    const sf = program.getSourceFile(entry(file));
    const mod = sf && checker.getSymbolAtLocation(sf);
    assert.ok(mod, `${file} is not a module`);
    const out = new Map<string, boolean>();
    for (const exp of checker.getExportsOfModule(mod)) {
      const target = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
      const decls = target.declarations ?? [];
      out.set(exp.name, decls.length > 0 && decls.every((d) => ts.getJSDocDeprecatedTag(d) !== undefined));
    }
    return out;
  };

  it('every export of the root is tagged @deprecated exactly when it is not stable', () => {
    const wrong = [...exportsOf('api.ts')].filter(([name, deprecated]) => deprecated === stable.has(name)).map(([n]) => n);
    assert.deepStrictEqual(wrong, []);
  });

  it('every export of /portable is tagged @deprecated exactly when it is not stable', () => {
    const wrong = [...exportsOf('portable.ts')].filter(([name, deprecated]) => deprecated === portableStable.has(name)).map(([n]) => n);
    assert.deepStrictEqual(wrong, []);
  });

  it('the internal entries tag nothing: a name there is the supported way', () => {
    for (const file of ['internal.ts', 'portableInternal.ts']) {
      const tagged = [...exportsOf(file)].filter(([, deprecated]) => deprecated).map(([n]) => n);
      assert.deepStrictEqual(tagged, [], file);
    }
  });

  const membersOf = (typeName: string): Map<string, boolean> => {
    const sf = program.getSourceFile(entry('engine.ts'));
    const mod = sf && checker.getSymbolAtLocation(sf);
    assert.ok(mod);
    const sym = checker.getExportsOfModule(mod).find((e) => e.name === typeName);
    assert.ok(sym, `engine.ts does not export ${typeName}`);
    const out = new Map<string, boolean>();
    for (const prop of checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(sym))) {
      out.set(prop.name, prop.getJsDocTags().some((t) => t.name === 'deprecated'));
    }
    return out;
  };

  it('Engine has all 50 methods and the platform, and tags the 39 that are not stable', () => {
    const members = membersOf('Engine');
    assert.deepStrictEqual([...members.keys()].sort(), ['platform', ...RUNTIME_DEPENDENT].sort());
    const taggedButStable = [...members].filter(([n, deprecated]) => deprecated && stable.has(n)).map(([n]) => n);
    const untaggedInternal = RUNTIME_DEPENDENT.filter((n) => !stable.has(n) && members.get(n) !== true);
    assert.deepStrictEqual(taggedButStable, []);
    assert.deepStrictEqual(untaggedInternal, []);
    assert.strictEqual([...members.values()].filter(Boolean).length, 39);
  });

  it('InternalEngine has the same members and tags none', () => {
    const members = membersOf('InternalEngine');
    assert.deepStrictEqual([...members.keys()].sort(), ['platform', ...RUNTIME_DEPENDENT].sort());
    assert.deepStrictEqual([...members].filter(([, deprecated]) => deprecated), []);
  });

  it('the CHANGELOG lists, under Deprecated, exactly the names that are tagged', () => {
    const text = readFileSync(join(coreRoot, 'CHANGELOG.md'), 'utf8');
    const section = /^### Deprecated\s*$([\s\S]*?)(?=^#{1,3} |(?![\s\S]))/m.exec(text);
    assert.ok(section, 'CHANGELOG.md has no "### Deprecated" section');
    const listed = new Set([...section[1].matchAll(/`([A-Za-z_$][\w$]*)`/g)].map((m) => m[1]));
    const tagged = new Set([...exportsOf('api.ts')].filter(([, deprecated]) => deprecated).map(([n]) => n));
    assert.deepStrictEqual([...listed].filter((n) => !tagged.has(n)).sort(), [], 'listed but not deprecated');
    assert.deepStrictEqual([...tagged].filter((n) => !listed.has(n)).sort(), [], 'deprecated but not listed');
  });
});
