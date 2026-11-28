import * as assert from 'assert';
import { comparablePath } from '../../src/analysis/pathKey';
import { fileNameOf } from '../../src/analysis/brokenRefs';
import * as nodePath from 'path';
import { linux, win32 } from '../helpers/pathFlavours';

// Moved from mapReferenceTools.test.ts when normalizePathForCompare became comparablePath.
describe('comparablePath', () => {
  it('lowercases when the host is not case-sensitive only', () => {
    assert.strictEqual(comparablePath('C:\\Repo\\Topic.dita', false), 'c:/repo/topic.dita');
    assert.strictEqual(comparablePath('/Repo/Topic.dita', true), '/Repo/Topic.dita');
  });

  it('turns backslashes into forward slashes either way', () => {
    assert.strictEqual(comparablePath('a\\b\\c', true), 'a/b/c');
    assert.strictEqual(comparablePath('a\\b\\c', false), 'a/b/c');
  });
});

describe('fileNameOf', () => {
  // PathOps has no basename; the name the broken-reference tools index must be the one Node's
  // basename gives, for each flavour, on the shapes of path they see (always files).
  const posix = ['/ws/a/intro.dita', '/ws/a/Intro.DITA', 'a/b.dita', 'b.dita', '/ws/a b/c d.dita', '/ws/dir//x.dita', '/ws/a\\b.dita'];
  const windows = ['C:\\ws\\a\\intro.dita', 'C:/ws/a/Intro.dita', 'C:\\ws/a\\b.dita', 'b.dita', '\\\\srv\\share\\x.dita', 'C:\\ws\\a b\\c d.dita'];
  for (const p of posix) it(`posix: ${p}`, () => assert.strictEqual(fileNameOf(linux, p), nodePath.posix.basename(p)));
  for (const p of windows) it(`win32: ${p}`, () => assert.strictEqual(fileNameOf(win32, p), nodePath.win32.basename(p)));
});
