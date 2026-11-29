// collectDitamapRefs: the record of submap references an UNexpanded map tree
// still holds. collectMapEntries treats a ditamap ref as a transparent wrapper
// that expandDitamapRefs has already spliced children into, so on a map read
// straight off disk the reference vanishes from its entries -- the gap that
// left "Find Maps Referencing This File" unable to report a submap as
// referenced by its parent's <mapref> (DESIGN.md 4.4, "Step 7 as built", the
// 151-of-208 measurement).

import { strict as assert } from 'assert';
import { parseDitamap, preprocessEntities } from '../src/parser/ditaParser';
import { collectDitamapRefs, collectMapEntries } from '../src/render/mapTypeMap';

const refsOf = (xml: string): (string | undefined)[] =>
  collectDitamapRefs(parseDitamap(preprocessEntities(xml)).root).map((n) => n.attributes?.href);

describe('collectDitamapRefs', () => {
  it('lists a mapref an unexpanded tree would otherwise lose track of', () => {
    assert.deepStrictEqual(refsOf('<map><mapref href="sub.ditamap"/><topicref href="a.dita"/></map>'), ['sub.ditamap']);
  });

  it('counts every way of pointing at another map, in document order, nested included', () => {
    const xml =
      '<map><mapref href="one.ditamap"/>' +
      '<topichead><topicref href="two.ditamap" format="ditamap"/></topichead>' +
      '<keydef keys="m" href="three.ditamap"/></map>';
    assert.deepStrictEqual(refsOf(xml), ['one.ditamap', 'two.ditamap', 'three.ditamap']);
  });

  it('keeps a keyscope or fragment, and skips external-scope and URL maprefs', () => {
    const xml =
      '<map><mapref href="sub.ditamap" keyscope="s1"/>' +
      '<mapref href="peer.ditamap" scope="peer"/>' +
      '<mapref href="https://example.com/m.ditamap" scope="external"/>' +
      '<mapref href="f.ditamap#frag"/></map>';
    assert.deepStrictEqual(refsOf(xml), ['sub.ditamap', 'f.ditamap#frag']);
    const nodes = collectDitamapRefs(parseDitamap(preprocessEntities(xml)).root);
    assert.strictEqual(nodes[0].attributes?.keyscope, 's1');
  });

  it('is the half collectMapEntries cannot give: the same raw tree lists no such entry', () => {
    // collectMapEntries' contract: a ditamap ref is a wrapper for children that
    // expandDitamapRefs spliced in. On this unexpanded tree there are no
    // children, so the wrapper records nothing -- which is exactly why this
    // helper exists and why findMapsReferencingFile lists both.
    const root = parseDitamap(preprocessEntities('<map><mapref href="sub.ditamap"/><topicref href="a.dita"/></map>')).root;
    assert.deepStrictEqual(collectMapEntries(root).map((e) => e.href), ['a.dita']);
    assert.deepStrictEqual(collectDitamapRefs(root).map((n) => n.attributes?.href), ['sub.ditamap']);
  });

  it('still finds maprefs inside a tree that expandDitamapRefs already spliced', () => {
    // The wrapper keeps its own href after expansion, and the spliced children
    // may pull in further submaps of their own; document order holds.
    const xml =
      '<map><mapref href="outer.ditamap"><topicref href="deep.dita"/><mapref href="inner.ditamap"/></mapref></map>';
    assert.deepStrictEqual(refsOf(xml), ['outer.ditamap', 'inner.ditamap']);
  });
});
