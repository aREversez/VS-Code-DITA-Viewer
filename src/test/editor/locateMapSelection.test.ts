import * as assert from 'assert';
import { MapSelectionInput, selectMap } from '../../editor/locateMapSelection';

const input = (over: Partial<MapSelectionInput> & { containing?: string[]; enclosing?: [string, string][] } = {}): MapSelectionInput => {
  const containing = new Set(over.containing ?? ['one', 'two', 'sub']);
  const enclosing = over.enclosing ?? [];
  return {
    roots: [{ root: 'one', via: ['one'] }, { root: 'two', via: ['two'] }],
    contains: (m) => containing.has(m),
    encloses: (o, i) => o === i || enclosing.some(([a, b]) => a === o && b === i),
    key: (p) => p.toLowerCase(),
    ...over,
  };
};

describe('selectMap', () => {
  it('selects nothing when no map shows the topic, whatever is remembered', () => {
    assert.deepStrictEqual(selectMap(input({ roots: [], contextMap: 'one', remembered: 'one' })), { kind: 'none' });
  });

  it('prefers the key context map over the remembered one', () => {
    assert.deepStrictEqual(selectMap(input({ contextMap: 'two', remembered: 'one' })), { kind: 'selected', map: 'two', reason: 'context', others: 1 });
  });

  it('skips a context map that does not show the topic', () => {
    assert.deepStrictEqual(selectMap(input({ contextMap: 'else', remembered: 'one' })), { kind: 'selected', map: 'one', reason: 'remembered', others: 1 });
  });

  it('skips a remembered map that no longer shows the topic and asks', () => {
    assert.deepStrictEqual(selectMap(input({ remembered: 'gone' })), { kind: 'ask' });
  });

  it('takes the only candidate without counting others', () => {
    assert.deepStrictEqual(selectMap(input({ roots: [{ root: 'one', via: ['one'] }] })), { kind: 'selected', map: 'one', reason: 'only', others: 0 });
  });

  it('asks when several candidates and nothing to prefer', () => {
    assert.deepStrictEqual(selectMap(input()), { kind: 'ask' });
  });

  it('opens a context submap as it is, and does not count the root that pulls it in', () => {
    const selection = selectMap(input({ contextMap: 'sub', enclosing: [['one', 'sub']] }));
    assert.deepStrictEqual(selection, { kind: 'selected', map: 'sub', reason: 'context', others: 1 });
  });

  it('does not count the chosen map as another one when its case differs', () => {
    const selection = selectMap(input({ remembered: 'ONE', containing: ['ONE'] }));
    assert.strictEqual(selection.kind === 'selected' && selection.others, 1);
  });
});
