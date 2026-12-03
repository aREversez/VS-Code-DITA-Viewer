import { linux, win32 } from '../helpers/pathFlavours';
import type { PathOps } from '../../src/platform';
import * as assert from 'assert';
import {
  resolveLocalHrefPath,
  hrefMatchesTarget,
  computeUnreferencedFiles,
} from '../../src/analysis/mapReferenceTools';

describe('resolveLocalHrefPath', () => {
  it('resolves a relative href against the map directory', () => {
    const abs = resolveLocalHrefPath(linux, '/repo/maps', 'topics/intro.dita');
    assert.strictEqual(abs, linux.resolve('/repo/maps', 'topics/intro.dita'));
  });

  it('strips a fragment before resolving', () => {
    const abs = resolveLocalHrefPath(linux, '/repo/maps', 'topics/intro.dita#section2');
    assert.strictEqual(abs, linux.resolve('/repo/maps', 'topics/intro.dita'));
  });

  it('returns undefined for an absolute URL', () => {
    assert.strictEqual(resolveLocalHrefPath(linux, '/repo/maps', 'https://example.com/x.dita'), undefined);
  });

  it('returns undefined for a mailto: href', () => {
    assert.strictEqual(resolveLocalHrefPath(linux, '/repo/maps', 'mailto:a@b.com'), undefined);
  });

  it('returns undefined for a bare fragment (internal cross-reference)', () => {
    assert.strictEqual(resolveLocalHrefPath(linux, '/repo/maps', '#section2'), undefined);
  });

  it('returns undefined for an empty/missing href', () => {
    assert.strictEqual(resolveLocalHrefPath(linux, '/repo/maps', undefined), undefined);
    assert.strictEqual(resolveLocalHrefPath(linux, '/repo/maps', ''), undefined);
  });

  it('decodes percent-escaped characters in the href', () => {
    const abs = resolveLocalHrefPath(linux, '/repo/maps', 'topics/intro%20page.dita');
    assert.strictEqual(abs, linux.resolve('/repo/maps', 'topics/intro page.dita'));
  });
});

describe('hrefMatchesTarget', () => {
  const target = linux.resolve('/repo/maps', 'topics/intro.dita');

  it('matches when the href resolves to the target path', () => {
    assert.ok(hrefMatchesTarget(linux, '/repo/maps', 'topics/intro.dita', target));
  });

  it('matches case-insensitively on win32 but not on linux', () => {
    // The target must come from the same flavour's own resolve: path.win32.resolve
    // prefixes the current drive to a drive-less path (H:\repo\... on this
    // machine), so a posix-resolved target would differ by more than case on
    // any Windows box, and the win32 half never matched.
    const winTarget = win32.resolve('/repo/maps', 'topics/intro.dita');
    assert.ok(hrefMatchesTarget(win32, '/repo/maps', 'Topics/Intro.dita', winTarget));
    assert.ok(!hrefMatchesTarget(linux, '/repo/maps', 'Topics/Intro.dita', target));
  });

  it('does not match an unrelated file', () => {
    assert.ok(!hrefMatchesTarget(linux, '/repo/maps', 'topics/other.dita', target));
  });

  it('does not match an external href', () => {
    assert.ok(!hrefMatchesTarget(linux, '/repo/maps', 'https://example.com/intro.dita', target));
  });
});

describe('computeUnreferencedFiles', () => {
  it('keeps only the candidates absent from the referenced set', () => {
    const result = computeUnreferencedFiles(
      ['/repo/topics/a.dita', '/repo/topics/b.dita', '/repo/topics/c.dita'],
      ['/repo/topics/b.dita'],
      true,
    );
    assert.deepStrictEqual(result, ['/repo/topics/a.dita', '/repo/topics/c.dita']);
  });

  it('is case-insensitive on win32', () => {
    const result = computeUnreferencedFiles(
      ['C:\\repo\\topics\\A.dita'],
      ['c:\\repo\\topics\\a.dita'],
      false,
    );
    assert.deepStrictEqual(result, []);
  });

  it('is case-sensitive on linux', () => {
    const result = computeUnreferencedFiles(
      ['/repo/topics/A.dita'],
      ['/repo/topics/a.dita'],
      true,
    );
    assert.deepStrictEqual(result, ['/repo/topics/A.dita']);
  });

  it('returns everything when nothing is referenced', () => {
    const result = computeUnreferencedFiles(['/a.dita', '/b.dita'], [], true);
    assert.deepStrictEqual(result, ['/a.dita', '/b.dita']);
  });

  it('returns nothing when every candidate is referenced', () => {
    const result = computeUnreferencedFiles(['/a.dita'], ['/a.dita'], true);
    assert.deepStrictEqual(result, []);
  });
});
