import * as assert from 'assert';
import { extractText } from '../src/index';
import { buildKeyMapFromMap } from '../src/keyMapForDocument';
import { resolveTopicXml } from '../src/resolveTopic';
import type { ResolvedNode } from '../src/resolveTopic';
import { createMemoryFileSystem } from '../src/memoryFileSystem';
import { posixPath } from '../src/posixPath';
import { createRuntime, withRuntime } from '../src/runtime';
import { renderTopicXml } from '../src/editor/topicRender';

// A key that names a glossary entry and has no text of its own: <term> and <abbreviated-form> take theirs
// from the entry (DITA 1.3, abbreviated-form processing expectations).
const entry = (id: string, term: string, body = '') =>
  `<glossentry id="${id}"><glossterm>${term}</glossterm><glossdef>d</glossdef>${body}</glossentry>`;

const files: Record<string, string> = {
  '/p/m.ditamap':
    '<map><glossref keys="api" href="g/api.dita"/><glossref keys="plain" href="g/plain.dita"/>' +
    '<glossref keys="cjk" href="g/cjk.dita"/><glossref keys="second" href="g/group.dita#two"/>' +
    '<glossref keys="group" href="g/group.dita"/><glossref keys="nested" href="g/nested.dita"/>' +
    '<glossref keys="self" href="g/self.dita"/>' +
    '<glossref keys="named" href="g/api.dita"><topicmeta><keywords><keyword>From the map</keyword></keywords></topicmeta></glossref>' +
    '<keydef keys="topic" href="t.dita"/><keydef keys="prod"><topicmeta><keywords><keyword>Acme</keyword></keywords></topicmeta></keydef></map>',
  '/p/g/api.dita': entry(
    'api',
    'Application <!-- note -->Programming Interface<indexterm>API</indexterm>',
    '<glossBody><glossSurfaceForm>Application Programming Interface (API)</glossSurfaceForm><glossAlt><glossAcronym>API</glossAcronym></glossAlt></glossBody>',
  ),
  '/p/g/plain.dita': entry('plain', '<keyword keyref="prod"/> server'),
  '/p/g/cjk.dita': entry('cjk', '接口'),
  '/p/g/group.dita': `<glossgroup id="g"><title>G</title>${entry('one', 'First')}${entry('two', 'Second')}</glossgroup>`,
  '/p/g/nested.dita': entry('nested', '<term keyref="api"/>'),
  '/p/g/self.dita': entry('self', '<term keyref="self"/>'),
  '/p/g/outer.dita': entry('outer', 'Outer Term'),
  '/p/g/scoped.dita': entry('scoped', 'Scoped Term'),
  '/p/scope.ditamap':
    '<map><glossref keys="api" href="g/outer.dita"/><topicgroup keyscope="s">' +
    '<glossref keys="api" href="g/scoped.dita"/><topicref href="u.dita"/></topicgroup></map>',
  '/p/t.dita': '<topic id="t"><title>Plain topic</title></topic>',
};

const platform = { fs: createMemoryFileSystem(files), path: posixPath };
const inRuntime = <T>(run: () => T): T => withRuntime(createRuntime(platform), run);

function topic(body: string): string {
  return `<topic id="u"><title>U</title><body><p>${body}</p></body></topic>`;
}

function resolved(body: string) {
  return inRuntime(() =>
    resolveTopicXml({ xml: topic(body), docFile: '/p/u.dita', keyMap: buildKeyMapFromMap('/p/m.ditamap') }),
  );
}

function render(body: string): { html: string; deps: string[] } {
  const deps = new Set<string>();
  const { html } = inRuntime(() =>
    renderTopicXml({
      xml: topic(body), docDir: '/p', keyMap: buildKeyMapFromMap('/p/m.ditamap'), headingLevel: 1,
      collectDependencies: deps,
    }),
  );
  return { html, deps: [...deps] };
}

const all = (n: ResolvedNode): ResolvedNode[] => [n, ...n.children.flatMap(all)];
const textOf = (body: string, tag: string) => extractText(all(resolved(body).root!).find((n) => n.tagName === tag)!);

describe('keyref to a glossary entry', () => {
  it('fills a term with the glossterm, without comments or index terms', () => {
    assert.strictEqual(textOf('<term keyref="api"/>', 'term'), 'Application Programming Interface');
    assert.deepStrictEqual(resolved('<term keyref="api"/>').unresolved, []);
    const term = all(resolved('<term keyref="api"/>').root!).find((n) => n.tagName === 'term')!;
    assert.strictEqual(term.children[0].fromKey, 'api');
  });

  it('fills an abbreviated-form with the acronym, else the glossterm', () => {
    assert.strictEqual(textOf('<abbreviated-form keyref="api"/>', 'abbreviated-form'), 'API');
    assert.strictEqual(textOf('<abbreviated-form keyref="cjk"/>', 'abbreviated-form'), '接口');
  });

  it("fills keys inside the glossterm and follows the key's topic id", () => {
    assert.strictEqual(textOf('<term keyref="plain"/>', 'term'), 'Acme server');
    assert.strictEqual(textOf('<term keyref="second"/>', 'term'), 'Second');
  });

  it('follows a glossary key inside the glossterm, and stops one that refers back to itself', () => {
    assert.strictEqual(textOf('<term keyref="nested"/>', 'term'), 'Application Programming Interface');
    assert.strictEqual(textOf('<abbreviated-form keyref="nested"/>', 'abbreviated-form'), 'Application Programming Interface');
    assert.strictEqual(textOf('<term keyref="self"/>', 'term'), 'self');
  });

  it('reads the first entry of a glossgroup named without a fragment', () => {
    assert.strictEqual(textOf('<term keyref="group"/>', 'term'), 'First');
    assert.strictEqual(textOf('<abbreviated-form keyref="group"/>', 'abbreviated-form'), 'First');
  });

  it("reads the entry the key resolves to in the document's key scope", () => {
    const r = inRuntime(() =>
      resolveTopicXml({
        xml: topic('<term keyref="api"/>'), docFile: '/p/u.dita', keyMap: buildKeyMapFromMap('/p/scope.ditamap'),
      }),
    );
    assert.strictEqual(extractText(all(r.root!).find((n) => n.tagName === 'term')!), 'Scoped Term');
  });

  it("keeps the key's own text and the element's own content", () => {
    assert.strictEqual(textOf('<term keyref="named"/>', 'term'), 'From the map');
    assert.strictEqual(textOf('<abbreviated-form keyref="named"/>', 'abbreviated-form'), 'From the map');
    assert.strictEqual(textOf('<term keyref="api">mine</term>', 'term'), 'mine');
  });

  it('still reports noText for other elements and for a target that is not a glossary entry', () => {
    assert.deepStrictEqual(resolved('<ph keyref="api"/>').unresolved.map((u) => u.reason), ['noText']);
    assert.deepStrictEqual(resolved('<term keyref="topic"/>').unresolved.map((u) => u.reason), ['noText']);
  });

  it('renders the same text and records the entry as a dependency', () => {
    const { html, deps } = render('<term keyref="api"/> <abbreviated-form keyref="api"/>');
    assert.match(html, /class="term">Application Programming Interface<\/span>/);
    assert.match(html, /class="abbreviated-form">API<\/abbr>/);
    assert.ok(deps.includes('/p/g/api.dita'), deps.join());
  });

  it('spaces by the text shown, not by the key name', () => {
    assert.match(render('打开<term keyref="cjk"/>。').html, /打开<span [^>]*class="term">接口<\/span>/);
    assert.match(render('打开<term keyref="api"/>。').html, /打开 <span [^>]*class="term">Application/);
  });
});
