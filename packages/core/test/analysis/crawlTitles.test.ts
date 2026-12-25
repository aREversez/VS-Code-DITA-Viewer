import * as assert from 'assert';
import { analysisHostFromFileSystem } from '../../src/analysis/host';
import { parseDitavalFilter } from '../../src/analysis/ditaval';
import { crawlMaps } from '../../src/analysis/mapCrawl';
import { asInternal, createEngine } from '../../src/engine';
import { createMemoryFileSystem, MemoryFileContent } from '../../src/memoryFileSystem';
import { posixPath } from '../../src/posixPath';

const KEYS = (brand: string): string =>
  `<map><keydef keys="product"><topicmeta><keywords><keyword>${brand}</keyword></keywords></topicmeta></keydef></map>`;
const BOOK = (title: string, body: string): string => `<bookmap><booktitle><mainbooktitle>${title}</mainbooktitle></booktitle>${body}</bookmap>`;
const TOPIC = (title: string): string => `<topic id="t"><title>${title}</title><body/></topic>`;

const FILES: Record<string, MemoryFileContent> = {
  '/p/yb.ditamap': BOOK('<ph keyref="product"/> V2026R1\n   User Guide', '<mapref href="yb-keys.ditamap"/><chapter href="shared.dita"/><chapter href="pure.dita"/>'),
  '/p/yb-keys.ditamap': KEYS('YB Mech'),
  '/p/bs.ditamap': BOOK('<ph keyref="product"/> Guide', '<mapref href="bs-keys.ditamap"/><chapter href="shared.dita"/><chapter href="bs-only.dita"/>'),
  '/p/bs-keys.ditamap': KEYS('BS Mech'),
  '/p/shared.dita': TOPIC('Install <ph keyref="product"/>'),
  '/p/bs-only.dita': TOPIC('<ph keyref="product"/> only'),
  '/p/pure.dita': TOPIC('<ph keyref="product"/>'),
  '/p/target.ditaval': '<val><prop att="deliveryTarget" val="webhelp" action="exclude"/></val>',
  '/p/dt.ditamap': BOOK('<ph deliveryTarget="pdf">Manual</ph><ph deliveryTarget="webhelp">Online help</ph>', '<chapter href="reuse.dita"/><chapter href="bad.dita"/><chapter href="gbk.dita"/><chapter href="hidden.dita"/><chapter href="untitled.dita"/>'),
  '/p/reuse.dita': TOPIC('<ph conref="parts.dita#parts/name"/> reference'),
  '/p/parts.dita': '<topic id="parts"><title>Parts</title><body><p><ph id="name">Solver</ph></p></body></topic>',
  '/p/bad.dita': '<topic id="t"><title>Broken</title>',
  // "<title>" followed by two GBK bytes.
  '/p/gbk.dita': new Uint8Array([...Buffer.from('<topic id="t"><title>'), 0xd6, 0xd0, ...Buffer.from('</title></topic>')]),
  '/p/hidden.dita': '<topic id="t" deliveryTarget="webhelp"><title>Hidden</title></topic>',
  '/p/untitled.dita': '<topic id="t"><body/></topic>',
  '/p/unreached.dita': TOPIC('Unreached'),
};

const platform = { fs: createMemoryFileSystem(FILES), path: posixPath };
const engine = () => asInternal(createEngine(platform));
const host = analysisHostFromFileSystem(platform);
const pdf = parseDitavalFilter('<val><prop att="deliveryTarget" val="webhelp" action="exclude"/></val>');
const webhelp = parseDitavalFilter('<val><prop att="deliveryTarget" val="pdf" action="exclude"/></val>');

async function titlesOf(roots: string[], filter = pdf) {
  return engine().makeCrawlTitleResolver(await crawlMaps(roots, host, { filter }));
}

describe('makeCrawlTitleResolver', () => {
  it('fills the keys of a bookmap title and collapses its white space', async () => {
    const title = await titlesOf(['/p/yb.ditamap']);
    assert.strictEqual(title('/p/yb.ditamap'), 'YB Mech V2026R1 User Guide');
    assert.strictEqual(title('/p/pure.dita'), 'YB Mech', 'a title that is nothing but a keyref');
  });

  it('gives the same file the title of each publication, with no cross-contamination', async () => {
    const yb = await titlesOf(['/p/yb.ditamap']);
    const bs = await titlesOf(['/p/bs.ditamap']);
    assert.deepStrictEqual([yb('/p/shared.dita'), bs('/p/shared.dita'), yb('/p/shared.dita')], ['Install YB Mech', 'Install BS Mech', 'Install YB Mech']);
  });

  it('keeps the key spaces of the root maps of one crawl apart; the first that reaches a shared file names it', async () => {
    const title = await titlesOf(['/p/yb.ditamap', '/p/bs.ditamap']);
    assert.strictEqual(title('/p/bs.ditamap'), 'BS Mech Guide');
    assert.strictEqual(title('/p/bs-only.dita'), 'BS Mech only');
    assert.strictEqual(title('/p/shared.dita'), 'Install YB Mech');
  });

  it('applies the DITAVAL of its crawl', async () => {
    assert.strictEqual((await titlesOf(['/p/dt.ditamap'], pdf))('/p/dt.ditamap'), 'Manual');
    assert.strictEqual((await titlesOf(['/p/dt.ditamap'], webhelp))('/p/dt.ditamap'), 'Online help');
  });

  it('resolves a content reference in a title', async () => {
    assert.strictEqual((await titlesOf(['/p/dt.ditamap']))('/p/reuse.dita'), 'Solver reference');
  });

  it('has no title for what is malformed, not UTF-8, filtered out, untitled or not reached', async () => {
    const title = await titlesOf(['/p/dt.ditamap']);
    for (const name of ['bad', 'gbk', 'hidden', 'untitled', 'unreached', 'missing']) {
      assert.strictEqual(title(`/p/${name}.dita`), undefined, name);
    }
  });

  it('says for a map what the map renderer publishes', async () => {
    const e = engine();
    const keyMap = e.buildKeyMapFromMap('/p/yb.ditamap');
    const html = e.renderMapXml({ xml: FILES['/p/yb.ditamap'] as string, docDir: '/p', keyMap });
    const published = /<h1 class="map-title">([\s\S]*?)<\/h1>/.exec(html)![1].replace(/\s+/g, ' ').trim();
    assert.strictEqual((await titlesOf(['/p/yb.ditamap']))('/p/yb.ditamap'), published);
  });

  it('reads nothing outside the read roots in force when it is asked', async () => {
    const e = engine();
    const title = e.makeCrawlTitleResolver(await crawlMaps(['/p/yb.ditamap'], host));
    e.setReadRoots(['/elsewhere']);
    assert.strictEqual(title('/p/pure.dita'), undefined);
  });

  it('refuses a copy of a crawl result, whose DITAVAL it could not know', async () => {
    const crawl = await crawlMaps(['/p/yb.ditamap'], host);
    assert.throws(() => engine().makeCrawlTitleResolver({ ...crawl }), /result of crawlMaps/);
  });
});
