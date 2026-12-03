import * as assert from 'assert';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import * as root from '../src/index';
import * as internal from '../src/internal';
import * as node from '../src/node';
import * as portable from '../src/portable';
import * as portableInternal from '../src/portableInternal';
import * as surface from '../src/surface';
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

  it('the root exports the stable names and nothing else', () => {
    assert.deepStrictEqual(keys(root), [...STABLE_RUNTIME]);
  });

  it('no run-time name is in both tiers, and the surface the engine reads is the two of them', () => {
    const both = keys(internal).filter((n) => stable.has(n));
    assert.deepStrictEqual(both, [], 'stable and also exported by internal.ts');
    assert.deepStrictEqual(keys(surface), [...STABLE_RUNTIME, ...keys(internal)].sort(), '`export *` drops a name that both export');
  });

  it('every stable run-time name is exported by the root', () => {
    for (const n of STABLE_RUNTIME) assert.ok(n in root, `${n} is stable but the root does not export it`);
  });

  it('the portable entry exports stable names only, and shares none with its internal twin', () => {
    const subpath = new Set<string>(STABLE_SUBPATH['./portable']);
    assert.deepStrictEqual(keys(portable).filter((n) => !stable.has(n) && !subpath.has(n)), []);
    assert.deepStrictEqual(keys(portableInternal).filter((n) => stable.has(n) || subpath.has(n)), []);
    for (const n of subpath) assert.ok(n in portable, `${n} is stable on /portable but not exported`);
    // asInternal(engine) is the portable internal entry's own; every other name there is the one /internal has.
    for (const n of keys(portableInternal).filter((name) => name !== 'asInternal')) {
      assert.strictEqual((portableInternal as Record<string, unknown>)[n], (internal as Record<string, unknown>)[n], n);
    }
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
