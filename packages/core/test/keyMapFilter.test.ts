import { strict as assert } from 'assert';
import { parseDitavalFilter } from '../src/analysis/ditaval';
import { getKeyDefs } from '../src/editor/keySpace';
import { buildKeyMapForDocument, buildKeyMapFromMap, buildKeySpaceForDocument } from '../src/keyMapForDocument';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';

const keydef = (keys: string, text: string, attrs = '') =>
  `<keydef keys="${keys}" href="${text}.dita" ${attrs}><topicmeta><keywords><keyword>${text}</keyword></keywords></topicmeta></keydef>`;
const files = {
  '/ws/root.ditamap': '<map>'
    + keydef('product', 'XProduct', 'product="x"')
    + keydef('product', 'YProduct', 'product="y"')
    + `<topicgroup product="x">${keydef('grouped', 'InGroup')}</topicgroup>`
    + '<mapref href="x.ditamap" format="ditamap" product="x"/>'
    + '<mapref href="all.ditamap" format="ditamap"/>'
    + '</map>',
  '/ws/x.ditamap': `<map>${keydef('fromXMap', 'XMap')}</map>`,
  '/ws/all.ditamap': `<map>${keydef('inner', 'XInner', 'product="x"')}${keydef('inner', 'YInner', 'product="y"')}</map>`,
};
const runtime = createRuntime({ fs: createMemoryFileSystem(files), path: posixPath });
const inWorkspace = <T>(fn: () => T): T => withRuntime(runtime, fn);
const filter = parseDitavalFilter('<val><prop att="product" val="x" action="exclude"/></val>');

const unfiltered = [['product', 'XProduct'], ['grouped', 'InGroup'], ['fromXMap', 'XMap'], ['inner', 'XInner']];
const filtered = [['product', 'YProduct'], ['inner', 'YInner']];

describe('key maps under a DITAVAL filter', () => {
  it('buildKeyMapFromMap skips excluded definitions, groups and map references', () => {
    assert.deepEqual([...inWorkspace(() => buildKeyMapFromMap('/ws/root.ditamap'))], unfiltered);
    const keys = inWorkspace(() => buildKeyMapFromMap('/ws/root.ditamap', { filter }));
    assert.deepEqual([...keys], filtered);
    // The resource target follows the definition that was kept.
    assert.equal(getKeyDefs(keys)?.get('product')?.href, 'YProduct.dita');
  });

  it('the folder search takes the same filter', () => {
    const only = { root: '/ws', filter };
    const space = inWorkspace(() => buildKeySpaceForDocument('/ws/topic.dita', only));
    assert.equal(space.keys.get('product'), 'YProduct');
    assert.equal(space.defs.get('product')?.href, 'YProduct.dita');
    assert.equal(inWorkspace(() => buildKeyMapForDocument('/ws/topic.dita', only)).get('product'), 'YProduct');
  });
});
