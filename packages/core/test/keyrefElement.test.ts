import * as assert from 'assert';
import { analysisHostFromFileSystem } from '../src/analysis/host';
import { runChecks } from '../src/analysis/checks/mapChecks';
import { DEFAULT_COMPLETENESS_OPTIONS } from '../src/analysis/checks/checkTypes';
import { crawlMaps } from '../src/analysis/mapCrawl';
import { extractText } from '../src/index';
import { buildKeyMapFromMap } from '../src/keyMapForDocument';
import { resolveTopicXml } from '../src/resolveTopic';
import type { ResolvedNode } from '../src/resolveTopic';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';
import { renderTopicXml } from '../src/editor/topicRender';

// keyref="key/elementid" (DITA 1.3, "using keys for addressing"): the key names the topic and the part after
// the slash an element in it. Text still comes from the key definition; a link gets the element as its target.
const files = {
  '/p/m.ditamap':
    '<map><keydef keys="lib" href="lib.dita"/><keydef keys="named" href="lib.dita#l"><topicmeta><linktext>Library</linktext>' +
    '</topicmeta></keydef><topicref href="lib.dita"/><topicref href="use.dita"/></map>',
  '/p/lib.dita': '<topic id="l"><title>L</title><body><p id="x">Shared words</p></body></topic>',
  '/p/use.dita': '<topic id="u"><title>U</title><body>\n<p><ph keyref="named/x"/></p>\n<p><xref keyref="lib/x"/></p>\n<p><xref keyref="named/x">t</xref></p>\n<p><xref keyref="lib/nope">bad</xref></p>\n</body></topic>',
};

const platform = { fs: createMemoryFileSystem(files), path: posixPath };

describe('keyref="key/elementid"', () => {
  const resolved = () =>
    withRuntime(createRuntime(platform), () => {
      const keyMap = buildKeyMapFromMap('/p/m.ditamap');
      return resolveTopicXml({ xml: files['/p/use.dita'], docFile: '/p/use.dita', keyMap });
    });
  const all = (n: ResolvedNode): ResolvedNode[] => [n, ...n.children.flatMap(all)];
  const tagged = (tag: string) => all(resolved().root!).filter((n) => n.tagName === tag);

  it("takes its text from the key's definition and is not an undefined key", () => {
    assert.strictEqual(extractText(tagged('ph')[0]), 'Library');
    assert.deepStrictEqual(resolved().unresolved, []);
    assert.strictEqual(tagged('ph')[0].children[0].fromKey, 'named');
  });

  it("points a link at the element in the key's topic, with or without a topic id on the key", () => {
    // resolveTopicXml leaves an empty link to take its title when rendered, as with a bare key.
    assert.deepStrictEqual(
      tagged('xref').map((x) => x.attributes?.href),
      [undefined, 'lib.dita#l/x', 'lib.dita#l/nope'],
    );
    const { html } = withRuntime(createRuntime(platform), () =>
      renderTopicXml({ xml: files['/p/use.dita'], docDir: '/p', keyMap: buildKeyMapFromMap('/p/m.ditamap'), headingLevel: 1, clickableExternalXrefs: true }),
    );
    assert.strictEqual(html.match(/data-dita-href="lib\.dita#l\/x"/g)?.length, 2, html);
  });

  it('reports an element the topic does not have when the key names no topic id', async () => {
    const host = analysisHostFromFileSystem(platform);
    const crawl = await crawlMaps(['/p/m.ditamap'], host);
    const issues = await runChecks(crawl, DEFAULT_COMPLETENESS_OPTIONS, { host });
    assert.deepStrictEqual(
      issues.filter((i) => i.category === 'invalid-id-reference').map((i) => `${i.line} ${i.message}`),
      ['5 Referenced ID path "l/nope" not found'],
    );
  });
});
