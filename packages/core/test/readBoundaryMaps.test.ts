import { strict as assert } from 'assert';
import { createEngine } from '../src/engine';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';

const topic = (title: string) => `<topic id="t"><title>${title}</title><body><p>body of ${title}</p></body></topic>`;
const keydef = (name: string) => `<keydef keys="${name}"><topicmeta><keywords><keyword>${name} text</keyword></keywords></topicmeta></keydef>`;
const map =
  '<map><topicref href="in.dita"/><topicref href="../outside/secret.dita"/>' +
  '<mapref href="../outside/shared.ditamap" format="ditamap"/></map>';
const files = {
  '/ws/root.ditamap': `<map>${keydef('own')}<mapref href="../outside/shared.ditamap" format="ditamap"/></map>`,
  '/ws/in.dita': topic('Inside'),
  '/outside/secret.dita': topic('SECRET'),
  '/outside/shared.ditamap': `<map>${keydef('shared')}<topicref href="other.dita" navtitle="SHARED ENTRY"/></map>`,
  '/outside/other.dita': topic('OTHER'),
};

const engineWith = (roots?: string[]) => {
  const engine = createEngine({ fs: createMemoryFileSystem(files), path: posixPath });
  engine.setReadRoots(roots);
  return engine;
};
const input = { xml: map, docDir: '/ws' };

describe('read boundary on what a map points at', () => {
  it('unset: topics and submaps outside the folder are still read', () => {
    const engine = engineWith();
    assert.match(engine.renderBookXml(input).html, /body of SECRET[\s\S]*body of OTHER/);
    assert.match(engine.renderMapXml(input), /SHARED ENTRY/);
    assert.equal(engine.buildKeyMapFromMap('/ws/root.ditamap').get('shared'), 'shared text');
  });

  it('renderBookXml reads neither, and says why the topic is not there', () => {
    const { html } = engineWith(['/ws']).renderBookXml(input);
    assert.match(html, /body of Inside/);
    assert.doesNotMatch(html, /SECRET|OTHER|SHARED ENTRY/);
    assert.match(html, /target file is outside the workspace: <code>\.\.\/outside\/secret\.dita<\/code>/);
  });

  it('renderBookXml does not call a readFile of the host for a path outside', () => {
    const asked: string[] = [];
    engineWith(['/ws']).renderBookXml({
      ...input,
      readFile: (path) => {
        asked.push(path);
        return topic('x');
      },
    });
    assert.deepEqual(asked, ['/ws/in.dita']);
  });

  it('renderSiteXml takes neither a nav title nor a page from outside, a cached title included', () => {
    const engine = engineWith();
    const titleCache = new Map<string, { stamp: string; title: string | null }>();
    const page = { ...input, current: '/outside/secret.dita', titleCache };
    assert.match(engine.renderSiteXml(page).html, /body of SECRET/);

    engine.setReadRoots(['/ws']);
    const result = engine.renderSiteXml(page);
    assert.doesNotMatch(result.html + JSON.stringify(result.entries), /body of|SHARED ENTRY|"SECRET"/);
    assert.match(result.html, /target file is outside the workspace/);
  });

  it('renderMapXml does not expand a submap outside', () => {
    assert.doesNotMatch(engineWith(['/ws']).renderMapXml(input), /SHARED ENTRY/);
  });

  it('key lookups skip a submap outside, from a chosen map and from the folder search', () => {
    const engine = engineWith(['/ws']);
    assert.deepEqual([...engine.buildKeyMapFromMap('/ws/root.ditamap').keys()], ['own']);
    assert.deepEqual([...engine.buildKeyMapForDocument('/ws/in.dita', { root: '/ws' }).keys()], ['own']);
  });

  it('a map the host names itself is read wherever it is', () => {
    const keys = engineWith(['/ws']).buildKeyMapFromMap('/outside/shared.ditamap');
    assert.equal(keys.get('shared'), 'shared text');
  });
});
