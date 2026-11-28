import * as assert from 'assert';
import * as nodePath from 'path';
import { resolveStoredPath, toStoredPath } from '../../src/analysis/checks/storedPaths';
import { nodePlatform } from '../../src/node/nodePlatform';
import { posixPath } from '../../src/posixPath';
import type { PathOps } from '../../src/platform';

// How a DITAVAL path is kept in the completeness settings: relative to the map's folder
// when inside it, else absolute. One rule, shared by the check that reads the files and
// the UI that writes the setting; both pass the path operations of their own host.
const win32: PathOps = { ...nodePath.win32, caseSensitive: false } as unknown as PathOps;

describe('stored DITAVAL paths', () => {
  for (const [name, path, root] of [['posix', posixPath, '/proj'], ['node', nodePlatform.path, nodePath.resolve('/proj')]] as const) {
    describe(name, () => {
      const P = (p: string): string => path.resolve(root, p);

      it('stores a path inside the map folder relative to it, with forward slashes', () => {
        assert.strictEqual(toStoredPath(path, P('docs'), P('docs/filters/a.ditaval')), 'filters/a.ditaval');
      });

      it('stores a path outside the map folder, or the folder itself, absolute', () => {
        assert.strictEqual(toStoredPath(path, P('docs'), P('other/a.ditaval')), P('other/a.ditaval'));
        assert.strictEqual(toStoredPath(path, P('docs'), P('docs')), P('docs'));
      });

      it('resolves a relative stored path against the map folder and leaves an absolute one alone', () => {
        assert.strictEqual(resolveStoredPath(path, P('docs'), 'filters/a.ditaval'), P('docs/filters/a.ditaval'));
        assert.strictEqual(resolveStoredPath(path, P('docs'), P('other/a.ditaval')), P('other/a.ditaval'));
      });
    });
  }

  it('stores a Windows path with backslashes as forward slashes', () => {
    assert.strictEqual(toStoredPath(win32, 'C:\\proj\\docs', 'C:\\proj\\docs\\filters\\a.ditaval'), 'filters/a.ditaval');
    assert.strictEqual(resolveStoredPath(win32, 'C:\\proj\\docs', 'filters/a.ditaval'), 'C:\\proj\\docs\\filters\\a.ditaval');
  });
});
