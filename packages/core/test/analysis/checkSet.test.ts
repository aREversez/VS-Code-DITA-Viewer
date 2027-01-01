import assert from 'node:assert/strict';
import { analysisHostFromFileSystem, type AnalysisHost } from '../../src/analysis/host';
import { runCheckSet, assertDitaMaps } from '../../src/analysis/checkSet';
import { parseCheckDitaval } from '../../src/analysis/ditaval';
import { exactCase, notingReader, utf16Reader } from '../../src/analysis/hostWrappers';
import { publicationDuplicateFilter } from '../../src/analysis/checks/publicationDuplicates';
import { crawlMaps } from '../../src/analysis/mapCrawl';
import {
  CHECK_PRESETS,
  DEFAULT_COMPLETENESS_OPTIONS,
  optionsFromSettings,
  resolveCheckOptions,
  type CheckConfig,
} from '../../src/analysis/checks/checkTypes';
import { createMemoryFileSystem } from '../../src/memoryFileSystem';
import { createEngine } from '../../src/engine';
import { posixPath } from '../../src/posixPath';

const map = (refs: string): string =>
  `<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd"><map id="m"><title>Guide</title>${refs}</map>`;
const topic = (id: string, body = ''): string =>
  `<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic id="${id}"><title>${id}</title><body>${body}</body></topic>`;
const VAL = '<val><prop action="exclude" att="audience" val="internal"/></val>';

function hostOver(files: Record<string, string | Uint8Array>): AnalysisHost {
  return analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
}

describe('resolveCheckOptions and CHECK_PRESETS', () => {
  it('the oxygen preset is the core defaults, and build adds the duplicate checks', () => {
    const oxygen = resolveCheckOptions({ preset: 'oxygen' }, []);
    for (const [flag, on] of Object.entries(DEFAULT_COMPLETENESS_OPTIONS)) {
      if (flag === 'ditavalFiles') continue;
      assert.strictEqual(oxygen[flag as keyof typeof DEFAULT_COMPLETENESS_OPTIONS], on, flag);
    }
    const build = resolveCheckOptions({ preset: 'build' }, []);
    assert.strictEqual(build.checkDuplicateTopicIds, true);
    assert.strictEqual(build.reportDuplicateKeys, true);
    assert.strictEqual(CHECK_PRESETS.oxygen.checkDuplicateTopicIds, false);
  });

  it('explicit switches win over the preset, and the DITAVAL list is the run\'s own', () => {
    const o = resolveCheckOptions({ preset: 'build', checks: { reportDuplicateKeys: false, reportUnreferencedLinks: false } }, ['a.ditaval']);
    assert.strictEqual(o.reportDuplicateKeys, false);
    assert.strictEqual(o.checkDuplicateTopicIds, true);
    assert.strictEqual(o.reportUnreferencedLinks, false);
    assert.deepStrictEqual(o.ditavalFiles, ['a.ditaval']);
  });

  it('an unknown preset, an unknown switch or a non-boolean is an error, not a silent default', () => {
    assert.throws(() => resolveCheckOptions({ preset: 'nope' as never }, []), /unknown check preset/);
    assert.throws(() => resolveCheckOptions({ checks: { reportDuplicateKeyz: true } as never }, []), /unknown check "reportDuplicateKeyz"/);
    assert.throws(() => resolveCheckOptions({ checks: { reportDuplicateKeys: 'yes' } as never }, []), /must be true or false/);
  });

  it('includeRemote only counts together with checkNonDita', () => {
    const o = resolveCheckOptions({ checks: { includeRemote: true, checkNonDita: false } }, []);
    assert.strictEqual(o.includeRemote, false);
  });

  it('optionsFromSettings keeps the settings semantics: unknown ids ignored, useDitaval gates the files', () => {
    const o = optionsFromSettings(['batchValidate', 'noSuchCheck', 'useDitaval'], ['a.ditaval']);
    assert.strictEqual(o.batchValidate, true);
    assert.strictEqual(o.checkNonDita, false);
    assert.deepStrictEqual(o.ditavalFiles, ['a.ditaval']);
    assert.deepStrictEqual(optionsFromSettings(['batchValidate'], ['a.ditaval']).ditavalFiles, []);
  });
});

describe('parseCheckDitaval', () => {
  it('reads a well-formed <val> file into the crawl filter', () => {
    assert.strictEqual(parseCheckDitaval(VAL, 'hide.ditaval').excludes({ audience: 'internal' }), true);
    assert.strictEqual(parseCheckDitaval(VAL, 'hide.ditaval').excludes({ audience: 'novice' }), false);
  });

  it('throws, naming the file, for broken XML and for a root that is not <val>', () => {
    assert.throws(() => parseCheckDitaval('<val><prop></val>', 'bad.ditaval'), /bad\.ditaval: /);
    assert.throws(() => parseCheckDitaval('<map id="m"/>', 'guide.ditamap'), /guide\.ditamap: not a DITAVAL file \(its root element is <map>\)/);
  });
});

describe('runCheckSet', () => {
  it('groups maps by DITAVAL: one crawl per group, findings de-duplicated across runs', async () => {
    const files = {
      '/ws/a.ditamap': map('<topicref href="shared.dita"/>'),
      '/ws/b.ditamap': map('<topicref href="shared.dita"/>'),
      '/ws/shared.dita': topic('shared', '<p><xref href="gone.dita"/></p>'),
      '/ws/one.ditaval': VAL,
      '/ws/two.ditaval': VAL,
    };
    const result = await runCheckSet(
      {
        maps: [
          { map: '/ws/a.ditamap', ditaval: '/ws/one.ditaval' },
          { map: '/ws/b.ditamap', ditaval: '/ws/one.ditaval' },
          { map: '/ws/a.ditamap', ditaval: '/ws/two.ditaval' },
        ],
        config: { preset: 'build' },
        root: '/ws',
      },
      hostOver(files),
    );
    assert.strictEqual(result.runs.length, 2);
    assert.deepStrictEqual(result.runs[0].maps, ['/ws/a.ditamap', '/ws/b.ditamap']);
    // Both runs report the same broken xref; it is returned once.
    assert.strictEqual(result.findings.filter((f) => f.category === 'missing-reference').length, 1);
    // Each run keeps its own copy, so a caller can attribute the finding to the run that first reported it.
    for (const run of result.runs) {
      assert.strictEqual(run.findings.filter((f) => f.category === 'missing-reference').length, 1);
    }
  });

  it('a DITAVAL that is broken XML or not a <val> file throws; no unfiltered run happens', async () => {
    const files = {
      '/ws/g.ditamap': map('<topicref href="a.dita"/>'),
      '/ws/a.dita': topic('a'),
      '/ws/bad.ditaval': '<val><prop></val>',
      '/ws/map.ditaval': '<map id="m"/>',
    };
    await assert.rejects(
      runCheckSet({ maps: [{ map: '/ws/g.ditamap', ditaval: '/ws/bad.ditaval' }], config: {} }, hostOver(files)),
      /bad\.ditaval/,
    );
    await assert.rejects(
      runCheckSet({ maps: [{ map: '/ws/g.ditamap', ditaval: '/ws/map.ditaval' }], config: {} }, hostOver(files)),
      /not a DITAVAL file/,
    );
    await assert.rejects(
      runCheckSet({ maps: [{ map: '/ws/g.ditamap', ditaval: '/ws/gone.ditaval' }], config: {} }, hostOver(files)),
      /gone\.ditaval/,
    );
  });

  it('a file that is there and cannot be read is a validation error; reportUnreadable false leaves it to the caller', async () => {
    // A file the system refuses to read (a locked file, a folder standing in for one): it exists, reading fails.
    const base = hostOver({ '/ws/g.ditamap': map('<topicref href="blocked.dita"/>'), '/ws/blocked.dita': topic('blocked') });
    const host: AnalysisHost = {
      ...base,
      exists: async (p) => (p === '/ws/blocked.dita' ? true : base.exists(p)),
      readFile: async (p) => {
        if (p === '/ws/blocked.dita') throw Object.assign(new Error('EISDIR: illegal operation on a directory'), { code: 'EISDIR' });
        return base.readFile(p);
      },
    };
    const request = { maps: [{ map: '/ws/g.ditamap' }], config: { preset: 'build' as const }, root: '/ws' };
    const loud = await runCheckSet(request, host);
    assert.ok(loud.unreadable.includes('/ws/blocked.dita'));
    assert.ok(
      loud.findings.some((f) => f.file === '/ws/blocked.dita' && f.category === 'validation' && f.severity === 'error' && f.message === 'File could not be read'),
      JSON.stringify(loud.findings),
    );
    const quiet = await runCheckSet({ ...request, reportUnreadable: false }, host);
    assert.ok(quiet.unreadable.includes('/ws/blocked.dita'));
    assert.ok(!quiet.findings.some((f) => f.file === '/ws/blocked.dita' && f.category === 'validation'));
  });

  it('a UTF-16 file with a byte order mark is decoded and checked, and named as not UTF-8', async () => {
    const text = topic('utf16', '<p><xref href="gone.dita"/></p>');
    const le: number[] = [0xff, 0xfe];
    for (const b of new TextEncoder().encode(text)) le.push(b, 0); // the fixture text is ASCII
    const files = { '/ws/g.ditamap': map('<topicref href="u.dita"/>'), '/ws/u.dita': new Uint8Array(le) };
    const result = await runCheckSet({ maps: [{ map: '/ws/g.ditamap' }], config: { preset: 'build' }, root: '/ws' }, hostOver(files));
    assert.deepStrictEqual(result.notUtf8, ['/ws/u.dita']);
    // The content was checked: the broken xref is reported, and there is no XML parse error.
    assert.ok(result.findings.some((f) => f.category === 'missing-reference' && f.file === '/ws/u.dita'));
    assert.ok(!result.findings.some((f) => f.category === 'validation' && f.file === '/ws/u.dita'));
    assert.ok(result.findings.some((f) => f.category === 'non-utf8-file' && f.file === '/ws/u.dita' && f.severity === 'warning'));
    // The warning belongs to the set as a whole, not to one run's kept findings.
    assert.ok(!result.runs[0].findings.some((f) => f.category === 'non-utf8-file'));
  });

  it('compares file names as on disk below the root, even on a case-insensitive host', async () => {
    const files = { '/ws/g.ditamap': map('<topicref href="A.dita"/>'), '/ws/a.dita': topic('a') };
    const base = hostOver(files);
    // A Windows-like host: the file system opens a.dita for A.dita.
    const loose: AnalysisHost = {
      ...base,
      path: { ...posixPath, caseSensitive: false },
      readFile: (p) => base.readFile(p.toLowerCase()),
      exists: (p) => base.exists(p.toLowerCase()),
    };
    const withoutRoot = await runCheckSet({ maps: [{ map: '/ws/g.ditamap' }], config: { preset: 'build' } }, loose);
    assert.ok(!withoutRoot.findings.some((f) => f.category === 'missing-reference'));
    const withRoot = await runCheckSet({ maps: [{ map: '/ws/g.ditamap' }], config: { preset: 'build' }, root: '/ws' }, loose);
    assert.ok(withRoot.findings.some((f) => f.category === 'missing-reference' && f.message.includes('A.dita')));
  });

  it('compares names as on disk below the root when a case-insensitive file system reports case-sensitive path keys', async () => {
    const files = { '/ws/g.ditamap': map('<topicref href="A.dita"/>'), '/ws/a.dita': topic('a') };
    const base = hostOver(files);
    // macOS: nodePlatform.path.caseSensitive is true for path keys, while the default file system opens a.dita for A.dita.
    const mac: AnalysisHost = {
      ...base,
      exists: (p) => base.exists(p.toLowerCase()),
      readFile: (p) => base.readFile(p.toLowerCase()),
    };
    const result = await runCheckSet({ maps: [{ map: '/ws/g.ditamap' }], config: { preset: 'build' }, root: '/ws' }, mac);
    assert.ok(result.findings.some((f) => f.category === 'missing-reference' && f.message.includes('A.dita')));
  });

  it('keeps a duplicate id only within one publication', async () => {
    const files = {
      '/ws/en.ditamap': map('<topicref href="one.dita"/>'),
      '/ws/zh.ditamap': map('<topicref href="two.dita"/>'),
      '/ws/one.dita': topic('same'),
      '/ws/two.dita': topic('same'),
      '/ws/both.ditamap': map('<topicref href="one.dita"/><topicref href="two.dita"/>'),
    };
    const config: CheckConfig = { preset: 'build' };
    const separate = await runCheckSet(
      { maps: [{ map: '/ws/en.ditamap' }, { map: '/ws/zh.ditamap' }], config, root: '/ws' },
      hostOver(files),
    );
    assert.ok(!separate.findings.some((f) => f.category === 'duplicate-id'), JSON.stringify(separate.findings));
    const together = await runCheckSet({ maps: [{ map: '/ws/both.ditamap' }], config, root: '/ws' }, hostOver(files));
    assert.ok(together.findings.some((f) => f.category === 'duplicate-id'));
  });

  it('profiling preferences reach the crawl and the preference checks', async () => {
    const files = {
      '/ws/g.ditamap': map('<topicref href="a.dita"/>'),
      '/ws/a.dita': topic('a', '<p region="emea">ok</p><p region="latam">bad</p>'),
    };
    const config: CheckConfig = {
      preset: 'build',
      checks: { reportProfilingPreferences: true },
      profiling: { attributes: { region: ['emea'] }, singleValue: [] },
    };
    const result = await runCheckSet({ maps: [{ map: '/ws/g.ditamap' }], config, root: '/ws' }, hostOver(files));
    // region is not a built-in profiling attribute: only the preferences add it to the crawl's list, and the
    // preference check then names the value they do not allow.
    assert.ok(
      result.findings.some((f) => f.category === 'profiling-preference' && f.message.includes('latam')),
      JSON.stringify(result.findings),
    );
  });

  it('a topic given as a map is refused, and an empty map list is an error', async () => {
    const files = { '/ws/a.dita': topic('a') };
    await assert.rejects(
      runCheckSet({ maps: [{ map: '/ws/a.dita', given: 'a.dita' }], config: {} }, hostOver(files)),
      /a\.dita: not a DITA map/,
    );
    await assert.rejects(runCheckSet({ maps: [], config: {} }, hostOver(files)), /no map given/);
  });

  it('the conref-cycle services run the loop check; without them it reports nothing', async () => {
    const files = {
      '/ws/g.ditamap': map('<topicref href="a.dita"/>'),
      '/ws/a.dita': topic('a', '<p id="p" conref="b.dita#b/q"/>'),
      '/ws/b.dita': topic('b', '<p id="q" conref="a.dita#a/p"/>'),
    };
    const platform = { fs: createMemoryFileSystem(files), path: posixPath };
    const engine = createEngine(platform);
    const request = { maps: [{ map: '/ws/g.ditamap' }], config: { preset: 'build' as const }, root: '/ws' };
    const withServices = await runCheckSet(request, analysisHostFromFileSystem(platform), {
      conrefCycles: {
        buildKeyMap: (m, f) => engine.buildKeyMapFromMap(m, { filter: f }),
        resolveTopic: (input) => engine.resolveTopicXml(input),
      },
    });
    assert.ok(withServices.findings.some((f) => f.category === 'conref-cycle'), JSON.stringify(withServices.findings));
    const without = await runCheckSet(request, analysisHostFromFileSystem(platform));
    assert.ok(!without.findings.some((f) => f.category === 'conref-cycle'));
  });
});

describe('the shared host wrappers', () => {
  it('exactCase refuses a name spelled in another case below the root, and leaves names above it alone', async () => {
    const base = hostOver({ '/ws/a.dita': 'x' });
    const strict = exactCase(base, '/ws');
    assert.strictEqual(strict.path.caseSensitive, true);
    assert.strictEqual(await strict.exists('/ws/A.dita'), false);
    await assert.rejects(strict.readFile('/ws/A.dita'), /no such file/);
    assert.strictEqual(await strict.readFile('/ws/a.dita'), 'x');
  });

  it('notingReader notes a read failure that is not a missing file', async () => {
    const base = hostOver({ '/ws/a.dita': 'x' });
    const unreadable = new Set<string>();
    const reader = notingReader(base, { unreadable });
    await assert.rejects(reader.readFile('/ws/gone.dita'));
    assert.strictEqual(unreadable.size, 0);
    const denied: AnalysisHost = { ...base, readFile: async () => { throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }); } };
    await assert.rejects(notingReader(denied, { unreadable }).readFile('/ws/a.dita'));
    assert.deepStrictEqual([...unreadable], ['/ws/a.dita']);
  });

  it('utf16Reader decodes only a file with a byte order mark, and passes other text through', async () => {
    const notUtf8 = new Set<string>();
    const base = hostOver({ '/ws/plain.dita': 'plain', '/ws/u.dita': '\uFFFDx' });
    const withBytes: AnalysisHost = {
      ...base,
      readBytes: async (p) => (p === '/ws/u.dita' ? new Uint8Array([0xff, 0xfe, 0x61, 0x00]) : undefined),
    };
    const reader = utf16Reader(withBytes, notUtf8);
    assert.strictEqual(await reader.readFile('/ws/plain.dita'), 'plain');
    assert.strictEqual(await reader.readFile('/ws/u.dita'), 'a');
    assert.deepStrictEqual([...notUtf8], ['/ws/u.dita']);
    // Without readBytes the wrapper is the host itself.
    const { readBytes: _drop, ...noBytes } = base;
    assert.strictEqual(utf16Reader(noBytes, notUtf8), noBytes);
  });

  it('publicationDuplicateFilter keeps non-duplicate findings as they are', async () => {
    const files = { '/ws/g.ditamap': map('<topicref href="a.dita"/>'), '/ws/a.dita': topic('a', '<p><xref href="gone.dita"/></p>') };
    const host = hostOver(files);
    const crawl = await crawlMaps(['/ws/g.ditamap'], host);
    const keep = publicationDuplicateFilter(crawl, true);
    const issue = { category: 'missing-reference' as const, severity: 'error' as const, file: '/ws/a.dita', line: 1, msg: { code: 'ref.missingTopic' as const, args: ['gone.dita'] }, message: 'Referenced topic not found: gone.dita' };
    assert.deepStrictEqual(keep([issue]), [issue]);
  });

  it('assertDitaMaps accepts the OASIS map shells without a @class', async () => {
    const files = { '/ws/s.ditamap': '<!DOCTYPE subjectScheme PUBLIC "-//OASIS//DTD DITA Subject Scheme Map//EN" "subjectScheme.dtd"><subjectScheme id="s"><title>S</title></subjectScheme>' };
    const host = hostOver(files);
    const crawl = await crawlMaps(['/ws/s.ditamap'], host);
    assertDitaMaps(crawl, [{ map: '/ws/s.ditamap', given: 's.ditamap' }]);
  });
});
