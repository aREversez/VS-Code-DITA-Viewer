import * as assert from 'assert';
import { buildKeyMapFromMap } from '../src/keyMapForDocument';
import { resolveTopicXml } from '../src/resolveTopic';
import type { ResolvedNode } from '../src/resolveTopic';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';
import { files, topic } from './helpers/refFixture';

const platform = { fs: createMemoryFileSystem(files), path: posixPath };
const inRuntime = <T>(run: () => T): T => withRuntime(createRuntime(platform), run);
const doc = (body: string) => topic('u', body);
const text = (n: ResolvedNode): string => (n.type === 'text' ? n.text ?? '' : n.children.map(text).join(''));
const all = (n: ResolvedNode): ResolvedNode[] => [n, ...n.children.flatMap(all)];

function resolve(xml: string, docFile = '/p/u.dita') {
  return inRuntime(() => resolveTopicXml({ xml, docFile, keyMap: buildKeyMapFromMap('/p/m.ditamap') }));
}
describe('glossterm that reuses content', () => {
  it('follows a conref inside the glossterm', () => {
    const r = resolve(doc('<p><term keyref="inner"/></p>'));
    assert.strictEqual(text(all(r.root!).find((n) => n.tagName === 'term')!), 'Reused Acme');
  });

  it('follows a conref on the glossterm', () => {
    const r = resolve(doc('<p><term keyref="reused"/></p>'));
    assert.strictEqual(text(all(r.root!).find((n) => n.tagName === 'term')!), 'Shared Name');
  });

  it('follows a conref chain whose target itself carries a conref', () => {
    const r = resolve(doc('<p><term keyref="chain"/></p>'));
    assert.strictEqual(text(all(r.root!).find((n) => n.tagName === 'term')!), 'Chained Term');
  });

  it('stops at a conref chain that loops back on itself', () => {
    const r = resolve(doc('<p><term keyref="cyc"/></p>'));
    assert.strictEqual(text(all(r.root!).find((n) => n.tagName === 'term')!), 'A-fallback');
  });
});
