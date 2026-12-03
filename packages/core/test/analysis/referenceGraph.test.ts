import * as assert from 'assert';
import { analysisHostFromFileSystem } from '../../src/analysis/host';
import { crawlMaps } from '../../src/analysis/mapCrawl';
import { buildReferenceGraph } from '../../src/analysis/referenceGraph';
import { createMemoryFileSystem } from '../../src/memoryFileSystem';
import { posixPath } from '../../src/posixPath';
import { stable } from '../helpers/stable';

const T = (body: string): string => `<topic id="t"><title>T</title><body>${body}</body></topic>`;

async function graphOf(files: Record<string, string>, roots: string[], caseSensitive = true) {
  const host = analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
  const crawl = await crawlMaps(roots, host);
  return { crawl, graph: buildReferenceGraph(crawl, caseSensitive) };
}

const PROJECT: Record<string, string> = {
  '/p/root.ditamap':
    '<map><keydef keys="logo" href="logo.png" format="png"/><keydef keys="side" href="side.dita"/>' +
    '<topicref href="a.dita"/><mapref href="sub.ditamap"/><topicref href="https://example.com/x" scope="external"/></map>',
  '/p/sub.ditamap': '<map><topicref href="b.dita"/></map>',
  '/p/a.dita': T('<xref href="b.dita#t"/><image keyref="logo"/><p conref="c.dita#t/p1"/><p conkeyref="side/p1"/><xref href="#t"/>'),
  '/p/b.dita': T('<image href="img/b.png"/>'),
  '/p/c.dita': '<topic id="t"><title>C</title><body><p id="p1">x</p></body></topic>',
  '/p/side.dita': '<topic id="side"><title>S</title><body><p id="p1">x</p></body></topic>',
  '/p/orphan.dita': T('<p>nobody points here</p>'),
};

describe('buildReferenceGraph', () => {
  it('has one edge per reference the crawl recorded, saying how each was written', async () => {
    const { graph } = await graphOf(PROJECT, ['/p/root.ditamap']);
    const seen = graph.edges.map((e) => `${e.from.slice(3)}:${e.line} ${e.via} ${e.kind} ${e.to?.slice(3) ?? '-'}${e.remote ? ' remote' : ''}`);
    assert.deepStrictEqual(seen.sort(), [
      'a.dita:1 conkeyref conref side.dita',
      'a.dita:1 conref conref c.dita',
      'a.dita:1 href xref -',
      'a.dita:1 href xref b.dita',
      'a.dita:1 keyref image logo.png',
      'b.dita:1 href image img/b.png',
      'root.ditamap:1 href keydef logo.png',
      'root.ditamap:1 href keydef side.dita',
      'root.ditamap:1 href mapref sub.ditamap',
      'root.ditamap:1 href topicref - remote',
      'root.ditamap:1 href topicref a.dita',
      'sub.ditamap:1 href topicref b.dita',
    ]);
  });

  it('lists the files the crawl opened with their kind, and marks the roots', async () => {
    const { graph } = await graphOf(PROJECT, ['/p/root.ditamap']);
    const kinds = Object.fromEntries([...graph.files.values()].map((f) => [f.path.slice(3), `${f.kind}${f.root ? '+root' : ''}`]));
    assert.strictEqual(kinds['root.ditamap'], 'map+root');
    assert.strictEqual(kinds['sub.ditamap'], 'map');
    assert.strictEqual(kinds['a.dita'], 'topic');
    assert.strictEqual(kinds['img/b.png'], 'other');
    assert.strictEqual(kinds['orphan.dita'], undefined, 'a file nothing reaches is not in the graph');
  });

  it('referencedBy answers "who points at this file", whatever the way', async () => {
    const { graph } = await graphOf(PROJECT, ['/p/root.ditamap']);
    const by = (f: string): string[] => graph.referencedBy(f).map((e) => `${e.from.slice(3)}:${e.via}`);
    assert.deepStrictEqual(by('/p/b.dita'), ['sub.ditamap:href', 'a.dita:href']);
    assert.deepStrictEqual(by('/p/side.dita'), ['root.ditamap:href', 'a.dita:conkeyref']);
    assert.deepStrictEqual(by('/p/c.dita'), ['a.dita:conref']);
    assert.deepStrictEqual(by('/p/logo.png'), ['root.ditamap:href', 'a.dita:keyref']);
    assert.deepStrictEqual(by('/p/orphan.dita'), []);
    assert.deepStrictEqual(by('/p/unknown.dita'), []);
  });

  it('matches paths the way the host does: case-folded on a case-insensitive host', async () => {
    const files = { '/p/root.ditamap': '<map><topicref href="A.dita"/></map>', '/p/A.dita': T('') };
    const folded = (await graphOf(files, ['/p/root.ditamap'], false)).graph;
    assert.strictEqual(folded.referencedBy('/p/a.dita').length, 1);
    const exact = (await graphOf(files, ['/p/root.ditamap'], true)).graph;
    assert.strictEqual(exact.referencedBy('/p/a.dita').length, 0);
    assert.strictEqual(exact.referencedBy('/p/A.dita').length, 1);
  });

  it('reachableFrom follows edges out of topics too, and leaves out what nothing reaches', async () => {
    const { graph } = await graphOf(PROJECT, ['/p/root.ditamap']);
    const all = [...graph.reachableFrom(['/p/root.ditamap'])].map((p) => p.slice(3)).sort();
    assert.deepStrictEqual(all, ['a.dita', 'b.dita', 'c.dita', 'img/b.png', 'logo.png', 'root.ditamap', 'side.dita', 'sub.ditamap']);
    const fromSub = [...graph.reachableFrom(['/p/sub.ditamap'])].map((p) => p.slice(3)).sort();
    assert.deepStrictEqual(fromSub, ['b.dita', 'img/b.png', 'sub.ditamap']);
    assert.deepStrictEqual([...graph.reachableFrom([])], []);
  });

  it('reachableFrom terminates on a cycle', async () => {
    const files = { '/p/a.dita': T('<xref href="b.dita"/>'), '/p/b.dita': T('<xref href="a.dita"/>'), '/p/root.ditamap': '<map><topicref href="a.dita"/></map>' };
    const { graph } = await graphOf(files, ['/p/root.ditamap']);
    assert.deepStrictEqual([...graph.reachableFrom(['/p/a.dita'])].sort(), ['/p/a.dita', '/p/b.dita']);
  });

  it('carries the key definitions of the crawl', async () => {
    const { crawl, graph } = await graphOf(PROJECT, ['/p/root.ditamap']);
    assert.deepStrictEqual(graph.keys.map((k) => k.key).sort(), ['logo', 'side']);
    assert.strictEqual(graph.keys, crawl.keyDefs);
  });

  it('is derived data: the same crawl gives the same graph, and the crawl is left untouched', async () => {
    const { crawl } = await graphOf(PROJECT, ['/p/root.ditamap']);
    const before = stable(crawl);
    const a = buildReferenceGraph(crawl, true);
    const b = buildReferenceGraph(crawl, true);
    assert.strictEqual(stable({ e: a.edges, f: a.files }), stable({ e: b.edges, f: b.files }));
    assert.strictEqual(stable(crawl), before);
  });

  it('a keyref whose fallback href is used is one edge, not two', async () => {
    const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': T('<xref keyref="missing" href="b.dita"/>'), '/p/b.dita': T('') };
    const { graph } = await graphOf(files, ['/p/root.ditamap']);
    assert.deepStrictEqual(graph.referencedBy('/p/b.dita').map((e) => e.via), ['href']);
  });
});
