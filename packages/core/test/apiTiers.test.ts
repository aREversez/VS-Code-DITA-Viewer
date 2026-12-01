import * as assert from 'assert';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import * as root from '../src/index';
import * as internal from '../src/internal';
import * as node from '../src/node';
import * as portable from '../src/portable';
import * as portableInternal from '../src/portableInternal';
import { STABLE_RUNTIME, STABLE_SUBPATH, STABLE_TYPES } from '../src/apiTiers';
import { getDefaultRuntime } from '../src/runtime';

// The run-time half of the API tiers (DESIGN.md 5.4, 5.5). The types are checked by scripts/check-core-tiers.mjs,
// which reads the declarations.
const stable = new Set<string>(STABLE_RUNTIME);
const keys = (o: object): string[] => Object.keys(o).sort();
const FIXTURE = resolve(__dirname, '..', '..', 'test', 'fixtures', 'obsidian-dita-imports.json');

describe('API tiers', () => {
  it('the lists are ASCII-sorted and have no duplicates', () => {
    for (const [name, list] of Object.entries({ STABLE_RUNTIME, STABLE_TYPES, node: STABLE_SUBPATH['./node'], portable: STABLE_SUBPATH['./portable'] })) {
      const copy = [...list];
      assert.deepStrictEqual(copy, [...copy].sort(), `${name} is not sorted`);
      assert.strictEqual(new Set(copy).size, copy.length, `${name} has a duplicate`);
    }
  });

  it('every run-time export of the root is in exactly one tier', () => {
    const inInternal = new Set(keys(internal));
    const neither = keys(root).filter((n) => !stable.has(n) && !inInternal.has(n));
    const both = keys(root).filter((n) => stable.has(n) && inInternal.has(n));
    assert.deepStrictEqual(neither, [], 'in neither STABLE_RUNTIME nor internal.ts');
    assert.deepStrictEqual(both, [], 'stable and also exported by internal.ts');
  });

  it('the internal entry is the root minus the stable names, and every name is the same function', () => {
    const expected = keys(root).filter((n) => !stable.has(n));
    assert.deepStrictEqual(keys(internal), expected);
    for (const n of expected) assert.strictEqual((internal as Record<string, unknown>)[n], (root as Record<string, unknown>)[n], n);
  });

  it('every stable run-time name is exported by the root', () => {
    for (const n of STABLE_RUNTIME) assert.ok(n in root, `${n} is stable but the root does not export it`);
  });

  it('the portable entry is its stable names plus the portable internal entry, and no name is in both', () => {
    const subpath = new Set<string>(STABLE_SUBPATH['./portable']);
    // asInternal(engine) is the internal tier's own: there is no engine on the portable entry to name it.
    const internalOnly = new Set(['asInternal']);
    const internalNames = new Set(keys(portableInternal).filter((n) => !internalOnly.has(n)));
    const placed = new Set([...internalNames, ...keys(portable).filter((n) => stable.has(n) || subpath.has(n))]);
    assert.deepStrictEqual(keys(portable), [...placed].sort(), 'a portable export is in neither tier');
    for (const n of internalOnly) assert.ok(n in portableInternal && !(n in portable), `${n} is on the internal entry only`);
    for (const n of keys(portable)) assert.ok(!(stable.has(n) || subpath.has(n)) || !internalNames.has(n), `${n} is in both tiers`);
    for (const n of subpath) assert.ok(n in portable, `${n} is stable on /portable but not exported`);
    for (const n of internalNames) assert.strictEqual((portableInternal as Record<string, unknown>)[n], (portable as Record<string, unknown>)[n], n);
  });

  it('the node entry exports its stable names and nothing else', () => {
    assert.deepStrictEqual(keys(node), [...STABLE_SUBPATH['./node']].sort());
  });

  it('every run-time name obsidian-dita imports is stable', () => {
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { runtime: string[] };
    assert.strictEqual(fixture.runtime.length, 30, 'the list was measured as 30 names (DESIGN.md 5.2)');
    assert.deepStrictEqual(fixture.runtime.filter((n) => !stable.has(n)), []);
  });

  it('importing the internal entry after the root does not replace the default runtime', () => {
    // A second install would drop the source overlays, caches and read roots that the first one's state holds.
    const before = getDefaultRuntime();
    assert.ok(before, 'the root entry installs a default runtime');
    const file = require.resolve('../src/internal');
    delete require.cache[file];
    require('../src/internal');
    assert.strictEqual(getDefaultRuntime(), before);
  });
});
