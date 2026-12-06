import * as assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { keySpaceDocument } from '../../editor/mapKeyScope';
import { collectDitamapFilesUpward } from '../../editor/ditaRenderUtils';

describe('map membership key space', () => {
  it('uses the key context map when one is set, regardless of the folder', () => {
    assert.strictEqual(
      keySpaceDocument('H:/ws/maps/a.ditamap', 'H:/keys/context.ditamap', 'H:/ws'),
      'H:/keys/context.ditamap',
    );
  });

  it('uses the workspace folder for maps inside it, so all maps share one key map', () => {
    assert.strictEqual(
      keySpaceDocument('H:/ws/maps/a.ditamap', undefined, 'H:/ws'),
      keySpaceDocument('H:/ws/maps/sub/b.ditamap', undefined, 'H:/ws'),
    );
    // A document directly inside the folder, spelled the way this platform
    // spells paths: path.join normalizes separators, a literal '/ws' does not.
    assert.strictEqual(
      keySpaceDocument('/ws/maps/a.ditamap', undefined, '/ws'),
      join('/ws', '.key-space'),
      'a document directly in the folder',
    );
  });

  it('falls back to the map itself when it is outside any workspace folder', () => {
    assert.strictEqual(keySpaceDocument('H:/other/a.ditamap', undefined, undefined), 'H:/other/a.ditamap');
  });

  it('walks the whole workspace folder: the maps below it are found (a folder path as the document finds none)', () => {
    const root = mkdtempSync(join(tmpdir(), 'dita-keyscope-'));
    try {
      mkdirSync(join(root, 'maps'));
      mkdirSync(join(root, 'sub', 'deep'), { recursive: true });
      for (const f of ['maps/a.ditamap', 'sub/deep/b.ditamap']) writeFileSync(join(root, f), '<map/>');
      const doc = keySpaceDocument(join(root, 'sub', 'deep', 'b.ditamap'), undefined, root);
      const found = collectDitamapFilesUpward(dirname(doc), root, false).sort();
      assert.deepStrictEqual(found, [join(root, 'maps', 'a.ditamap'), join(root, 'sub', 'deep', 'b.ditamap')]);
      assert.deepStrictEqual(collectDitamapFilesUpward(dirname(root), root, false), [], 'the folder itself as the document: nothing');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
