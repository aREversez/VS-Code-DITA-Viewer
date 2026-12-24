import { strict as assert } from 'assert';
import { renderTopicXml } from '../../src/editor/topicRender';
import { createEngine } from '../../src/engine';
import { createMemoryFileSystem } from '../../src/memoryFileSystem';
import { posixPath } from '../../src/posixPath';

const xml = '<topic id="a"><title>A</title><body><image href="img/my%20pic.png"/></body></topic>';
const base = { xml, docDir: '/ws/topics', keyMap: new Map<string, string>(), headingLevel: 1 };
const engine = createEngine({ fs: createMemoryFileSystem({}), path: posixPath });
const srcOf = (html: string): string | undefined => / src="([^"]*)"/.exec(html)?.[1];

describe('renderTopicXml image URLs', () => {
  it('hands toResourceUrl the absolute, decoded path of the image', () => {
    const r = engine.renderTopicXml({ ...base, toResourceUrl: (p) => `res:${p}` });
    assert.equal(r.error, undefined);
    assert.equal(srcOf(r.html), 'res:/ws/topics/img/my pic.png');
  });

  it('renders without either callback, leaving a local image without a URL', () => {
    const r = engine.renderTopicXml(base);
    assert.equal(r.error, undefined);
    assert.equal(srcOf(r.html), '');
  });

  it('keeps asWebviewUri, which gets the href as written and wins over toResourceUrl', () => {
    const r = renderTopicXml({
      ...base,
      asWebviewUri: (href) => `web:${href}`,
      toResourceUrl: () => assert.fail('toResourceUrl must not be called'),
    });
    assert.equal(r.error, undefined);
    assert.equal(srcOf(r.html), 'web:img/my%20pic.png');
  });
});
