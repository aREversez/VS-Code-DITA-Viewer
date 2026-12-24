import { strict as assert } from 'assert';
import { buildKeyMapForDocument, buildKeyMapFromMap } from '../src/keyMapForDocument';
import { renderTopicXml } from '../src/editor/topicRender';
import { getKeyDefs } from '../src/editor/keySpace';
import { createEngine } from '../src/engine';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';

const keydef = (name: string, text: string) =>
  `<keydef keys="${name}" href="lib/${text}.dita"><topicmeta><keywords><keyword>${text}</keyword></keywords></topicmeta></keydef>`;
const topic = '<topic id="a"><title>A</title><body><p><ph keyref="product"/></p><p conkeyref="product/p1"/></body></topic>';
const lib = (text: string) => `<topic id="l"><title>L</title><body><p id="p1">from ${text}</p></body></topic>`;
const files = {
  '/ws/topics/a.dita': topic,
  '/ws/maps/alpha.ditamap': `<map>${keydef('product', 'Alpha')}<mapref href="common.ditamap" format="ditamap"/></map>`,
  '/ws/maps/beta.ditamap': `<map>${keydef('product', 'Beta')}</map>`,
  '/ws/maps/common.ditamap': '<map><keydef keys="vendor"><topicmeta><keywords><keyword>Acme</keyword></keywords></topicmeta></keydef></map>',
  '/ws/maps/mapref-keys.ditamap': '<map><mapref href="common.ditamap" format="ditamap" keys="commonmap"><topicmeta><navtitle>Common map</navtitle></topicmeta></mapref></map>',
  '/ws/maps/lib/Alpha.dita': lib('Alpha'),
  '/ws/maps/lib/Beta.dita': lib('Beta'),
  '/ws/maps/broken.ditamap': '<map><topicref></map>',
};
const runtime = createRuntime({ fs: createMemoryFileSystem(files), path: posixPath });
const inWorkspace = <T>(fn: () => T): T => withRuntime(runtime, fn);

describe('buildKeyMapFromMap', () => {
  it('reads the keys of the chosen map and its submaps, whatever other maps sit beside it', () => {
    const alpha = inWorkspace(() => buildKeyMapFromMap('/ws/maps/alpha.ditamap'));
    const beta = inWorkspace(() => buildKeyMapFromMap('/ws/maps/beta.ditamap'));
    assert.deepEqual([...alpha], [['product', 'Alpha'], ['vendor', 'Acme']]);
    assert.deepEqual([...beta], [['product', 'Beta']]);
    // The folder search merges both products' maps, and the first one found wins: a host cannot ask it for Beta.
    assert.equal(inWorkspace(() => buildKeyMapForDocument('/ws/topics/a.dita', { root: '/ws' })).get('product'), 'Alpha');
  });

  it('returns the instance the renderers need for conkeyref', () => {
    for (const name of ['Alpha', 'Beta']) {
      const html = inWorkspace(() => {
        const keyMap = buildKeyMapFromMap(`/ws/maps/${name.toLowerCase()}.ditamap`);
        assert.ok(getKeyDefs(keyMap));
        return renderTopicXml({ xml: topic, docDir: '/ws/topics', keyMap, headingLevel: 1 }).html;
      });
      assert.ok(html.includes(`from ${name}`), html);
      assert.ok(html.includes(`>${name}<`), html);
    }
  });

  it('resolves a key written on a mapref, which the completeness check already counts', () => {
    const html = inWorkspace(() => {
      const keyMap = buildKeyMapFromMap('/ws/maps/mapref-keys.ditamap');
      assert.equal(keyMap.get('commonmap'), 'Common map');
      return renderTopicXml({
        xml: '<topic id="t"><title>T</title><body><p><ph keyref="commonmap"/></p></body></topic>',
        docDir: '/ws/topics',
        keyMap,
        headingLevel: 1,
      }).html;
    });
    assert.ok(html.includes('Common map'), html);
  });

  it('is a method of an engine', () => {
    const engine = createEngine({ fs: createMemoryFileSystem(files), path: posixPath });
    assert.equal(engine.buildKeyMapFromMap('/ws/maps/beta.ditamap').get('product'), 'Beta');
  });

  it('throws for a root map it cannot read or parse instead of returning no keys', () => {
    assert.throws(() => inWorkspace(() => buildKeyMapFromMap('/ws/maps/gone.ditamap')), /gone\.ditamap/);
    assert.throws(() => inWorkspace(() => buildKeyMapFromMap('/ws/maps/broken.ditamap')));
  });
});
