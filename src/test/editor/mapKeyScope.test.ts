import * as assert from 'assert';
import { keySpaceDocument } from '../../editor/mapKeyScope';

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
      'H:/ws',
    );
    assert.strictEqual(
      keySpaceDocument('H:/ws/maps/sub/b.ditamap', undefined, 'H:/ws'),
      'H:/ws',
    );
  });

  it('falls back to the map itself when it is outside any workspace folder', () => {
    assert.strictEqual(keySpaceDocument('H:/other/a.ditamap', undefined, undefined), 'H:/other/a.ditamap');
  });
});
