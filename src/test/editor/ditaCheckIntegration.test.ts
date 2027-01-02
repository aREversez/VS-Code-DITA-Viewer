// Editor integration with the command-line tools: dita-check.json.

import * as assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { ditavalForMap, findConfigFile, parseConfig } from '../../editor/ditaCheckConfig';

let tmp: string;
const write = (rel: string, text: string): string => {
  const file = join(tmp, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
beforeEach(() => {
  tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-integration-')));
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe('dita-check.json as the editor reads it', () => {
  const text = JSON.stringify({ root: '..', maps: ['a.ditamap', { map: 'b.ditamap', ditaval: 'b.ditaval' }], checks: {}, aKeyOfALaterVersion: 1 });

  it('takes maps, DITAVALs and root relative to the file, ignoring other keys', () => {
    const config = parseConfig(`\uFEFF${text}`, join(tmp, 'docs', 'dita-check.json'));
    assert.strictEqual(config.root, tmp);
    assert.deepStrictEqual(config.maps, [
      { map: join(tmp, 'docs', 'a.ditamap') },
      { map: join(tmp, 'docs', 'b.ditamap'), ditaval: join(tmp, 'docs', 'b.ditaval') },
    ]);
  });

  it('gives a listed map its DITAVAL, matching names as the file system does', () => {
    const config = parseConfig(text, join(tmp, 'dita-check.json'));
    assert.strictEqual(ditavalForMap(config, join(tmp, 'b.ditamap'), true), join(tmp, 'b.ditaval'));
    assert.strictEqual(ditavalForMap(config, join(tmp, 'a.ditamap'), true), undefined);
    assert.strictEqual(ditavalForMap(config, join(tmp, 'B.ditamap'), true), undefined);
    assert.strictEqual(ditavalForMap(config, join(tmp, 'B.ditamap'), false), join(tmp, 'b.ditaval'));
  });

  it('refuses malformed JSON and malformed maps, naming the file', () => {
    const file = join(tmp, 'dita-check.json');
    for (const bad of ['{', '[]', '{"maps":"a"}', '{"maps":[{"ditaval":"x"}]}', '{"root":5}']) {
      assert.throws(() => parseConfig(bad, file), (e: Error) => e.message.startsWith(`${file}: `), bad);
    }
  });

  it('is found from the map upwards, not above the workspace folder', () => {
    const file = write('ws/dita-check.json', '{}');
    write('dita-check.json', '{}');
    assert.strictEqual(findConfigFile(join(tmp, 'ws', 'a', 'b'), join(tmp, 'ws')), file);
    rmSync(file);
    assert.strictEqual(findConfigFile(join(tmp, 'ws', 'a'), join(tmp, 'ws')), undefined);
    // outside any workspace folder: that folder only
    assert.strictEqual(findConfigFile(join(tmp, 'ws'), undefined), undefined);
  });
});

// The UI modules import `vscode`, so the wiring is asserted on source text, as mapCheckWiring.test.ts does.
describe('Validate and dita-check.json wiring', () => {
  const source = (name: string): string => readFileSync(join(__dirname, '..', '..', '..', 'src', 'editor', name), 'utf8');

  it('Validate applies the config\'s DITAVAL when none was chosen, and says so', () => {
    const ui = source('completenessCheckUi.ts');
    assert.ok(ui.includes('if (ditavalFiles.length === 0) fromConfig = configDitaval(map);'));
    assert.ok(ui.includes('announce(map, issues, fromConfig)') && ui.includes('from dita-check.json'));
  });
});
