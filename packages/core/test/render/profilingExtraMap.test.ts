import * as assert from 'assert';
import { mergeProfilingAttrs, profilingChipsHtml, profilingKeysAttr } from '../../src/render/renderer';
import { renderMapXml } from '../../src/mapRender';

// Step 8b-3. The map outline stamps its rows the way topics are stamped (8b-2):
// a topicref that writes a props specialization as its own attribute carries it
// in data-profile-keys when the render is told the name, and it cascades to the
// rows below like the ten known attributes do.

const MAP =
  '<map><title>M</title><topicref href="a.dita" region="emea"><topicref href="b.dita"/></topicref>' +
  '<topicref href="c.dita" audience="x" region="apac"/><topicref href="d.dita" region="emea"><topicref href="e.dita" region="apac"/></topicref></map>';
const keysOf = (html: string): string[] => [...html.matchAll(/data-profile-keys="([^"]*)"/g)].map((m) => m[1]);
const render = (extra?: readonly string[]): string => renderMapXml({ xml: MAP, docDir: __dirname, extraProfilingAttrs: extra });

describe('profiling stamps on map rows for a directly-written specialization', () => {
  it('stamps the row that writes it and the rows below, which inherit it', () => {
    assert.deepStrictEqual(keysOf(render(['region'])), ['region:emea', 'region:emea', 'audience:x,region:apac', 'region:emea', 'region:apac']);
  });

  it('draws the box and chip on the row that writes it, not on the rows that inherit it', () => {
    const html = render(['region']);
    assert.strictEqual((html.match(/profiling-chip">Region/g) ?? []).length, 4, 'a, c, d and e write it; b only inherits');
  });

  it('leaves the rows as they were without the name', () => {
    assert.deepStrictEqual(keysOf(render()), ['audience:x']);
    assert.deepStrictEqual(keysOf(render([])), ['audience:x']);
  });

  it('an own value replaces the inherited one wholesale, as for the ten', () => {
    const html = render(['region']);
    const e = [...html.matchAll(/data-profile-keys="([^"]*)"/g)].map((m) => m[1]).pop();
    assert.strictEqual(e, 'region:apac');
  });
});

describe('the shared profiling helpers take the names', () => {
  it('mergeProfilingAttrs cascades a named attribute', () => {
    assert.deepStrictEqual(mergeProfilingAttrs({ region: 'emea' }, { audience: 'a' }, ['region']), { audience: 'a', region: 'emea' });
    assert.deepStrictEqual(mergeProfilingAttrs({ region: 'emea' }, { audience: 'a' }), { audience: 'a' });
    assert.deepStrictEqual(mergeProfilingAttrs({ region: ' ' }, { region: 'x' }, ['region']), { region: 'x' });
  });
  it('profilingKeysAttr and profilingChipsHtml list it after the ten', () => {
    assert.strictEqual(profilingKeysAttr({ region: 'emea', audience: 'a' }, ['region']), 'audience:a,region:emea');
    assert.strictEqual(profilingKeysAttr({ region: 'emea' }), '');
    assert.match(profilingChipsHtml({ region: 'emea' }, ['region']), /Region/);
  });
});
