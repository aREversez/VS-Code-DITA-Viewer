import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectExtensionFindings } from './completenessHarness';

const MAP = '<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd"><map id="m"><title>Guide</title><topicref href="topics/a.dita"/><topicref href="topics/b.dita"/></map>';
const TOPIC = (id: string, body: string): string =>
  `<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic id="${id}"><title>${id}</title><body>${body}</body></topic>`;

describe('Validate and Check for Completeness: content reference cycles', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-conref-cycle-'));
    mkdirSync(join(dir, 'topics'));
    writeFileSync(join(dir, 'root.ditamap'), MAP, 'utf8');
    writeFileSync(join(dir, 'topics', 'a.dita'), TOPIC('a', '\n<p id="pa" audience="internal" conref="b.dita#b/pb"/>'), 'utf8');
    writeFileSync(join(dir, 'topics', 'b.dita'), TOPIC('b', '\n<p id="pb" audience="internal" conref="a.dita#a/pa"/>'), 'utf8');
    writeFileSync(join(dir, 'hide.ditaval'), '<val><prop action="exclude" att="audience" val="internal"/></val>', 'utf8');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports both closing references as conref-cycle, not recursive-reference', async () => {
    const findings = await collectExtensionFindings(dir, {
      rootMap: 'root.ditamap',
      settings: {},
    });
    const cycles = findings.filter((f) => f.category === 'conref-cycle');
    assert.deepStrictEqual(
      cycles.map((f) => `${f.file}:${f.line}`),
      ['topics/a.dita:2', 'topics/b.dita:2'],
    );
    assert.ok(cycles.every((f) => f.message.startsWith('Content reference closes a cycle: ')));
    assert.deepStrictEqual(findings.filter((f) => f.category === 'recursive-reference'), []);
  });

  it('leaves out cycles in content the DITAVAL excludes', async () => {
    const findings = await collectExtensionFindings(dir, {
      rootMap: 'root.ditamap',
      settings: { ditavalFiles: ['hide.ditaval'] },
    });
    assert.deepStrictEqual(findings.filter((f) => f.category === 'conref-cycle'), []);
  });
});
