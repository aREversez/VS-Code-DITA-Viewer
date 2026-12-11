import { strict as assert } from 'assert';
import { renderBookXml } from '../../src/bookRender';
import { renderSiteXml } from '../../src/siteRender';
import { renderTopicXml } from '../../src/editor/topicRender';
import { createRuntime, withRuntime } from '../../src/runtime';
import { createMemoryFileSystem } from '../../src/memoryFileSystem';
import { posixPath } from '../../src/posixPath';

const urls = ['https://example.com/a.png', 'HTTP://example.com/b.png', '//cdn.example.com/c.png', 'data:image/png;base64,AAAA'];
const topic = `<topic id="a"><title>A</title><body>${urls.map((u) => `<image href="${u}" scope="external"/>`).join('')}</body></topic>`;
const map = '<map><topicref href="a.dita"/></map>';
const runtime = createRuntime({ fs: createMemoryFileSystem({ '/ws/a.dita': topic }), path: posixPath });
const srcsOf = (html: string): string[] => [...html.matchAll(/ src="([^"]*)"/g)].map((m) => m[1]);
const never = (p: string): string => assert.fail(`toResourceUrl was asked for ${p}`);

describe('external image URLs', () => {
  const renders: Record<string, (toResourceUrl?: (p: string) => string) => string> = {
    renderTopicXml: (toResourceUrl) =>
      renderTopicXml({ xml: topic, docDir: '/ws', keyMap: new Map(), headingLevel: 1, toResourceUrl }).html,
    renderBookXml: (toResourceUrl) => renderBookXml({ xml: map, docDir: '/ws', toResourceUrl }).html,
    renderSiteXml: (toResourceUrl) => renderSiteXml({ xml: map, docDir: '/ws', toResourceUrl }).html,
  };

  for (const [name, render] of Object.entries(renders)) {
    it(`${name} keeps them as written and does not hand them to toResourceUrl`, () => {
      assert.deepEqual(withRuntime(runtime, () => srcsOf(render(never))), urls);
      assert.deepEqual(withRuntime(runtime, () => srcsOf(render())), urls);
    });
  }

  it('still hands any other scheme to toResourceUrl rather than putting it in the page', () => {
    const asked: string[] = [];
    const r = withRuntime(runtime, () =>
      renderTopicXml({
        xml: '<topic id="a"><title>A</title><body><image href="javascript:alert(1)"/></body></topic>',
        docDir: '/ws',
        keyMap: new Map(),
        headingLevel: 1,
        toResourceUrl: (p) => {
          asked.push(p);
          return '';
        },
      }),
    );
    assert.deepEqual(srcsOf(r.html), ['']);
    assert.equal(asked.length, 1);
  });
});
