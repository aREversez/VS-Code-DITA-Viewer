import * as assert from 'assert';
import * as nodeFs from 'fs';
import * as path from 'path';
import { analysisHostFromFileSystem } from '../../src/analysis/host';
import { crawlMaps } from '../../src/analysis/mapCrawl';
import { buildReferenceGraph } from '../../src/analysis/referenceGraph';
import { findUnreferencedResources, normalizeFilters, referencedPaths } from '../../src/analysis/unreferencedResources';
import { nodePlatform } from '../../src/node/nodePlatform';
import { posixPath } from '../../src/posixPath';
import { loadDirIntoMemory } from '../helpers/loadDirIntoMemory';
import { stable } from '../helpers/stable';

// DESIGN.md 4.8 item 2, for the reference graph (step 7) and the unreferenced-resource
// search (step 6b): the same map gives the same graph and the same unreferenced files
// through the Node disk and through an in-memory copy. POSIX only, and skipped on a
// case-insensitive disk, as the crawl's conformance test is.
const fixtureRoot = path.resolve(__dirname, '..', '..', '..', '..', '..', 'test-dita-file');
const caseInsensitiveDisk = nodeFs.existsSync(path.join(fixtureRoot, 'completeness-corpus-2', 'topics', 'Ok.dita'));
const describeIfComparable = process.platform === 'win32' || caseInsensitiveDisk ? describe.skip : describe;

describeIfComparable('Node and memory platforms agree on the graph and the unreferenced files of test-dita-file', function () {
  this.timeout(240000);
  const { fs, files } = loadDirIntoMemory(fixtureRoot);
  const onNode = analysisHostFromFileSystem(nodePlatform);
  const onMemory = analysisHostFromFileSystem({ fs, path: posixPath });
  const maps = files.filter((f) => /\.ditamap$/i.test(f));
  const filters = normalizeFilters(undefined);

  it('every map gives the same graph', async () => {
    let edges = 0;
    for (const map of maps) {
      const a = buildReferenceGraph(await crawlMaps([map], onMemory), true);
      const b = buildReferenceGraph(await crawlMaps([map], onNode), true);
      const view = (g: typeof a): string => stable({ files: g.files, edges: g.edges, keys: g.keys, reach: [...g.reachableFrom([map])].sort() });
      assert.strictEqual(view(a), view(b), map);
      edges += b.edges.length;
    }
    assert.ok(edges > 100, `the comparison should have walked real edges, found ${edges}`);
  });

  it('the graph is consistent with itself: each edge is found from its target, every reached file is reachable', async () => {
    for (const map of maps) {
      const crawl = await crawlMaps([map], onNode);
      const g = buildReferenceGraph(crawl, true);
      for (const e of g.edges) if (e.to) assert.ok(g.referencedBy(e.to).includes(e), `${map}: ${e.from}:${e.line} -> ${e.to}`);
      const reach = g.reachableFrom(crawl.rootMaps);
      for (const f of [...crawl.maps, ...crawl.topics]) assert.ok(reach.has(f), `${map}: ${f} was crawled but is not reachable`);
    }
  });

  it('every map gives the same unreferenced files', async () => {
    let unreferenced = 0;
    let scanned = 0;
    for (const map of maps) {
      const query = { maps: [map], folders: [path.dirname(map)], filters };
      const a = await findUnreferencedResources(query, onMemory);
      const b = await findUnreferencedResources(query, onNode);
      assert.strictEqual(stable(a), stable(b), map);
      unreferenced += b.unreferenced.length;
      scanned += b.scanned;
    }
    assert.ok(scanned > 100, `the search should have scanned real files, found ${scanned}`);
    assert.ok(unreferenced > 0, 'the corpus has files no map references; the search found none');
  });

  it('referencedPaths is covered by the graph, apart from keydef targets the crawl keeps as keys', async () => {
    for (const map of maps) {
      const crawl = await crawlMaps([map], onNode);
      const reach = new Set([...buildReferenceGraph(crawl, true).reachableFrom(crawl.rootMaps)]);
      for (const p of referencedPaths(crawl)) assert.ok(reach.has(p), `${map}: ${p}`);
    }
  });
});
