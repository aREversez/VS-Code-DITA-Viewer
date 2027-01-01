import * as assert from 'assert';
import * as stableEntry from '../../src/portable';
import * as internalEntry from '../../src/portableInternal';
import { asInternal, createEngine } from '../../src/engine';
import { PORTABLE_PURE } from '../../src/exportKinds';
import type { Platform } from '../../src/platform';
import { getDefaultRuntime, setDefaultRuntime } from '../../src/runtime';
import { createMemoryFileSystem } from '../../src/memoryFileSystem';
import { posixPath } from '../../src/posixPath';
import type { Issue } from '../../src/analysis/checks/checkTypes';

// Both tiers of the portable entry: a pure name is pure in either.
const portable = { ...stableEntry, ...internalEntry };

// DESIGN.md 3.7 item 4. With no runtime installed, and with an engine over a
// platform whose every method throws sitting next to them, every name classified
// as pure must still work. The static analysis in exportKinds.test.ts says none
// of them can reach the runtime; this runs each one to show it does not.
describe('tripwire: every pure export works with no platform', () => {
  let saved: ReturnType<typeof getDefaultRuntime>;
  beforeEach(() => {
    saved = getDefaultRuntime();
    setDefaultRuntime(undefined);
  });
  afterEach(() => setDefaultRuntime(saved));

  const boom = () => {
    throw new Error('the platform was touched');
  };
  const throwingPlatform: Platform = {
    fs: { readText: boom, readHead: boom, exists: boom, stat: boom, readDir: boom, realPath: boom },
    path: { sep: '/', caseSensitive: true, resolve: boom, join: boom, dirname: boom, relative: boom, isAbsolute: boom, normalize: boom, extname: boom },
  };

  const topicXml = '<topic id="t"><title>T</title><body><p id="p1" audience="a">one <keyword keyref="k">x</keyword></p><note>n</note><indexterm>term</indexterm></body></topic>';
  const mapXml = '<map xml:lang="en"><title>M</title><topicref href="a.dita" navtitle="A" keys="k"/><keydef keys="kk" href="k.dita"/></map>';
  const topic = portable.parseDita(topicXml).root;
  const map = portable.parseDitamap(mapXml).root;
  const filter = { hidden: new Set(['audience:a']), ditaval: portable.parseDitaval('<val><prop att="product" val="b" action="exclude"/></val>') };
  const keys = new Map([['k', 'a.dita']]);

  const calls: Record<string, () => unknown> = {
    parseDita: () => portable.parseDita(topicXml),
    parseDitamap: () => portable.parseDitamap(mapXml),
    preprocessEntities: () => portable.preprocessEntities('<a>&nbsp;&copy;</a>'),
    lookupNamedEntity: () => portable.lookupNamedEntity('nbsp'),
    complete: () =>
      portable.complete('<topic><', 8, { isMap: false, keys: () => keys, files: () => ['a.dita'], idsIn: () => ['x'] }),
    collectIds: () => portable.collectIds(topicXml),
    collectIndextermChips: () => portable.collectIndextermChips(topic),
    collectMapSymbols: () => portable.collectMapSymbols(map),
    collectRefEntries: () => portable.collectRefEntries('<p><xref href="a.dita#x"/></p>'),
    collectText: () => portable.collectText(topic),
    collectTopicSymbols: () => portable.collectTopicSymbols(topic),
    collectUnknownElements: () => portable.collectUnknownElements(topic),
    computeKeyrefSpacing: () => portable.computeKeyrefSpacing(topic.children ?? [], 'topic/p', (k) => keys.get(k)),
    createBookRoleLabeler: () => portable.createBookRoleLabeler(undefined),
    createKeyScopeIndex: () => portable.createKeyScopeIndex(),
    buildTitleMap: () => portable.buildTitleMap(topic),
    decodeHrefPart: () => portable.decodeHrefPart('a%20b.dita'),
    detectDraftCommentLabel: () => portable.detectDraftCommentLabel(topic, 'en'),
    detectDraftCommentMetaLabels: () => portable.detectDraftCommentMetaLabels(topic, 'zh-CN'),
    detectIndexLabel: () => portable.detectIndexLabel(topic, 'en'),
    detectNoteLabels: () => portable.detectNoteLabels(topic, 'en'),
    ditavalAction: () => portable.ditavalAction(filter.ditaval, 'product', 'b'),
    extractText: () => portable.extractText(topic, (k) => keys.get(k)),
    fillRefErrorTemplate: () => portable.fillRefErrorTemplate('{0} {1}', 'a', 'b'),
    findConrefTargetOffset: () => portable.findConrefTargetOffset(topicXml, 't/p1'),
    findEnclosingKeydefKeys: () => portable.findEnclosingKeydefKeys(mapXml, mapXml.indexOf('keydef') + 3),
    findIdAttrAt: () => portable.findIdAttrAt(topicXml, topicXml.indexOf('p1')),
    findKeyDefinitionOffset: () => portable.findKeyDefinitionOffset(mapXml, 'kk'),
    findKeysAttrAt: () => portable.findKeysAttrAt(mapXml, mapXml.indexOf('keys=') + 8),
    findRefAttrAt: () => portable.findRefAttrAt('<xref href="a.dita"/>', 13),
    findTopLevelIndextermsInSubtree: () => portable.findTopLevelIndextermsInSubtree(topic),
    findUnclosedTag: () => portable.findUnclosedTag('<p><b>'),
    getAttributesForTag: () => portable.getAttributesForTag('xref'),
    getAutoCloseTag: () => portable.getAutoCloseTag('<p>', 3),
    getCloseTagCompletion: () => portable.getCloseTagCompletion('<p></', 5),
    getCompletionContext: () => portable.getCompletionContext('<p><', 4),
    getDisplayNameInfo: () => portable.getDisplayNameInfo(map.children?.[1] ?? map, (k) => keys.get(k)),
    getKeyDefs: () => portable.getKeyDefs(keys),
    getKeyScopes: () => portable.getKeyScopes(keys),
    getMapRefName: () => portable.getMapRefName(map),
    getMapTitleText: () => portable.getMapTitleText(map),
    buildFileIndex: () => assert.deepStrictEqual([...portable.buildFileIndex(['/a/Intro.dita'], posixPath).byName.keys()], ['intro.dita']),
    computeRefEdits: () =>
      assert.strictEqual(
        portable.computeRefEdits({ renames: [{ oldPath: '/p/a.dita', newPath: '/p/b.dita' }], files: [{ path: '/p/m.ditamap', text: '<map><topicref href="a.dita"/></map>' }], pathOps: posixPath }).length,
        1,
      ),
    conrefCycleIssues: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="a"><title>A</title><body><p id="x"/></body></topic>' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const crawl = await portable.crawlMaps(['/p/root.ditamap'], host);
      const issues = await portable.conrefCycleIssues(crawl, host, {
        buildKeyMap: () => new Map(),
        resolveTopic: () => ({ root: undefined, unresolved: [] }) as never,
      });
      assert.deepStrictEqual(issues, []);
    },
    computeUnreferencedFiles: () => assert.deepStrictEqual(portable.computeUnreferencedFiles(['/a', '/b'], ['/a'], true), ['/b']),
    findBrokenRefs: () => assert.strictEqual(portable.findBrokenRefs({ file: { path: '/p/m.ditamap', text: '<map><topicref href="gone.dita"/></map>' }, exists: () => false, pathOps: posixPath }).length, 1),
    hrefMatchesTarget: () => assert.strictEqual(portable.hrefMatchesTarget(posixPath, '/p', 'a.dita', '/p/a.dita'), true),
    mayReferenceRenamed: () => assert.strictEqual(portable.mayReferenceRenamed('/p/m.ditamap', 'a.dita', [{ oldPath: '/p/a.dita', newPath: '/p/b.dita' }], posixPath), true),
    proposeFixes: () => assert.deepStrictEqual(portable.proposeFixes({ broken: [], index: portable.buildFileIndex([], posixPath), pathOps: posixPath }).proposals, []),
    refTargetOf: () => assert.strictEqual(portable.refTargetOf('a.dita', undefined, '/p/m.ditamap', posixPath)?.targetPath, '/p/a.dita'),
    resolveLocalHrefPath: () => assert.strictEqual(portable.resolveLocalHrefPath(posixPath, '/p', 'a.dita'), '/p/a.dita'),
    stripBom: () => assert.strictEqual(portable.stripBom('\uFEFFx'), 'x'),
    toRenames: () => assert.deepStrictEqual(portable.toRenames([], posixPath), []),
    findUnreferencedResources: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="t"><title>T</title><body><image href="used.png"/></body></topic>', '/p/used.png': '', '/p/unused.png': '' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const res = await portable.findUnreferencedResources({ maps: ['/p/root.ditamap'], folders: ['/p'], filters: portable.normalizeFilters(undefined) }, host);
      assert.deepStrictEqual(res.unreferenced, ['/p/unused.png']);
    },
    listFilteredFiles: async () => {
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem({ '/p/a.png': '', '/p/.git/x': '' }), path: posixPath });
      assert.deepStrictEqual(await portable.listFilteredFiles('/p', host, portable.normalizeFilters(undefined)), ['/p/a.png']);
    },
    normalizeFilters: () => assert.strictEqual(portable.normalizeFilters({ includeFiles: ' ' }).includeFiles, '*'),
    referencedPaths: () => assert.deepStrictEqual(portable.referencedPaths({ visited: new Map(), rootMaps: ['/m'], refs: [], keyDefs: [] } as never), ['/m']),
    analysisHostFromFileSystem: async () => {
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem({ '/a.txt': 'x' }), path: posixPath });
      assert.strictEqual(await host.readFile('/a.txt'), 'x');
      assert.strictEqual(await host.isDirectory?.('/a.txt'), false);
    },
    buildReferenceGraph: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="t"><title>T</title><body><image href="x.png"/></body></topic>' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const graph = portable.buildReferenceGraph(await portable.crawlMaps(['/p/root.ditamap'], host), true);
      assert.deepStrictEqual(graph.referencedBy('/p/x.png').map((e) => e.from), ['/p/a.dita']);
      assert.deepStrictEqual([...graph.reachableFrom(['/p/root.ditamap'])].sort(), ['/p/a.dita', '/p/root.ditamap', '/p/x.png']);
    },
    comparablePath: () => portable.comparablePath('A\\B', false),
    crawlMaps: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="t"><title>T</title><body><image href="x.png"/></body></topic>' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const crawl = await portable.crawlMaps(['/p/root.ditamap'], host);
      assert.deepStrictEqual([...crawl.topics], ['/p/a.dita']);
    },
    runChecks: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="t"><title>T</title><body><image href="x.png"/></body></topic>' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const crawl = await portable.crawlMaps(['/p/root.ditamap'], host);
      const issues = await portable.runChecks(crawl, portable.DEFAULT_COMPLETENESS_OPTIONS, { host });
      assert.ok(issues.some((i) => i.category === 'missing-resource' && i.message.includes('x.png')), JSON.stringify(issues));
    },
    resolveCheckOptions: () => {
      const o = portable.resolveCheckOptions({ preset: 'build', checks: { reportUnreferencedLinks: false } }, ['f.ditaval']);
      assert.strictEqual(o.checkDuplicateTopicIds, true);
      assert.strictEqual(o.reportUnreferencedLinks, false);
      assert.deepStrictEqual(o.ditavalFiles, ['f.ditaval']);
      assert.throws(() => portable.resolveCheckOptions({ checks: { noSuchCheck: true } as never }, []), /unknown check/);
    },
    parseCheckDitaval: () => {
      assert.strictEqual(portable.parseCheckDitaval('<val><prop att="audience" val="a" action="exclude"/></val>', 'f.ditaval').excludes({ audience: 'a' }), true);
      assert.throws(() => portable.parseCheckDitaval('<map/>', 'f.ditaval'), /not a DITAVAL file/);
    },
    exactCase: async () => {
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem({ '/p/A.dita': 'x' }), path: posixPath });
      const strict = portable.exactCase(host, '/p');
      assert.strictEqual(await strict.exists('/p/a.dita'), false);
      assert.strictEqual(await strict.readFile('/p/A.dita'), 'x');
    },
    notingReader: async () => {
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem({ '/p/a.dita': 'x' }), path: posixPath });
      const unreadable = new Set<string>();
      const reader = portable.notingReader(host, { unreadable });
      assert.strictEqual(await reader.readFile('/p/a.dita'), 'x');
      await assert.rejects(reader.readFile('/p/gone.dita'));
      assert.deepStrictEqual([...unreadable], []); // a missing file is a broken reference, not an unreadable one
    },
    utf16Reader: async () => {
      const host = {
        path: posixPath,
        readFile: async () => '\uFFFDa',
        exists: async () => true,
        readBytes: async () => new Uint8Array([0xff, 0xfe, 0x61, 0x00]), // UTF-16LE BOM + 'a'
      };
      const notUtf8 = new Set<string>();
      const reader = portable.utf16Reader(host, notUtf8);
      assert.strictEqual(await reader.readFile('/p/a.dita'), 'a');
      assert.deepStrictEqual([...notUtf8], ['/p/a.dita']);
    },
    publicationDuplicateFilter: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="t"><title>T</title></topic>' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const crawl = await portable.crawlMaps(['/p/root.ditamap'], host);
      assert.deepStrictEqual(portable.publicationDuplicateFilter(crawl, true)([]), []);
    },
    assertDitaMaps: async () => {
      const files = { '/p/root.ditamap': '<map><topicref href="a.dita"/></map>', '/p/a.dita': '<topic id="t"><title>T</title></topic>' };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const crawl = await portable.crawlMaps(['/p/root.ditamap'], host);
      portable.assertDitaMaps(crawl, [{ map: '/p/root.ditamap', given: 'root.ditamap' }]);
      assert.throws(() => portable.assertDitaMaps(crawl, [{ map: '/p/a.dita', given: 'a.dita' }]), /not a DITA map/);
    },
    runCheckSet: async () => {
      const files = {
        '/p/root.ditamap': '<map><topicref href="a.dita"/><topicref href="b.dita" audience="internal"/></map>',
        '/p/a.dita': '<topic id="t"><title>T</title></topic>',
        '/p/b.dita': '<topic id="u"><title>U</title></topic>',
        '/p/f.ditaval': '<val><prop att="audience" val="internal" action="exclude"/></val>',
      };
      const host = portable.analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });
      const result = await portable.runCheckSet(
        { maps: [{ map: '/p/root.ditamap', ditaval: '/p/f.ditaval' }], config: { preset: 'build' }, root: '/p' },
        host,
      );
      assert.strictEqual(result.runs.length, 1);
      assert.ok(result.filesRead.includes('/p/a.dita') && !result.filesRead.includes('/p/b.dita'));
    },
    dedupeIssues: () => {
      const issue: Issue = { category: 'missing-reference', severity: 'error', file: '/p/a.dita', line: 2, msg: portable.msg('ref.missingTopic', 'x.dita'), message: 'Referenced topic not found: x.dita' };
      assert.strictEqual(portable.dedupeIssues([issue, { ...issue }]).length, 1);
    },
    resolveStoredPath: () => assert.strictEqual(portable.resolveStoredPath(posixPath, '/m', 'a/b.ditaval'), '/m/a/b.ditaval'),
    toStoredPath: () => assert.strictEqual(portable.toStoredPath(posixPath, '/m', '/m/a/b.ditaval'), 'a/b.ditaval'),
    issueToDiagnostic: () => {
      const issue: Issue = { category: 'missing-reference', severity: 'error', file: '/p/a.dita', line: 3, msg: portable.msg('ref.missingTopic', 'x.dita'), message: 'Referenced topic not found: x.dita' };
      assert.deepStrictEqual(portable.issueToDiagnostic(issue), { severity: 'error', message: 'Referenced topic not found: x.dita', startLine: 2, startCol: 0, endLine: 3, endCol: 0 });
    },
    normalizeEnabled: () => assert.deepStrictEqual(portable.normalizeEnabled(['nope', 'reportDuplicateKeys']), ['reportDuplicateKeys']),
    optionsFromSettings: () => {
      const o = portable.optionsFromSettings(['batchValidate'], ['f.ditaval']);
      assert.strictEqual(o.batchValidate, true);
      assert.deepStrictEqual(o.ditavalFiles, []); // "useDitaval" is off, so no DITAVAL applies
    },
    chainHas: () => portable.chainHas(' - topic/topic ', 'topic/topic'),
    classChain: () => portable.classChain('- topic/topic '),
    classElementTag: () => portable.classElementTag('- topic/topic '),
    classOf: () => portable.classOf(portable.scanXml('<topic class="- topic/topic "/>').root!),
    classPairTag: () => portable.classPairTag('topic/topic'),
    classSyntaxProblem: () => portable.classSyntaxProblem('topic/topic'),
    declaresGrammar: () => portable.declaresGrammar('<topic/>', {}),
    defaultClassOf: () => portable.defaultClassOf('p', 'topic'),
    effectiveClassOf: () => portable.effectiveClassOf('p', undefined, 'topic'),
    fill: () => portable.fill('{0} {1}', ['a', 'b']),
    formatMessage: () => portable.formatMessage(portable.msg('ref.multiple', 'a', 2)),
    hasNavTitle: () => portable.hasNavTitle(portable.scanXml('<topicref navtitle="a"/>').root!),
    isDitaDoctype: () => portable.isDitaDoctype(portable.readDoctype('<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd"><topic/>')),
    isDitaHref: () => portable.isDitaHref('a.dita', undefined),
    isMapTag: () => portable.isMapTag(portable.scanXml('<map/>').root!),
    keyrefSyntax: () => portable.keyrefSyntax('a/b'),
    msg: () => portable.msg('ref.multiple', 'a', 2),
    parseDitavalFilter: () => portable.parseDitavalFilter('<val><prop att="audience" val="a" action="exclude"/></val>').excludes({ audience: 'a' }),
    parseDitavalRules: () => portable.parseDitavalRules('<val><prop att="audience" val="a" action="exclude"/></val>'),
    parseGitmodules: () => assert.deepStrictEqual(portable.parseGitmodules('[submodule "x"]\n  path = vendor\n'), ['vendor']),
    profileValueOf: () => portable.profileValueOf('a b'),
    pruneExcludedXNodes: () => portable.pruneExcludedXNodes(portable.scanXml('<a><b audience="x"/></a>').root!, { excludes: () => true }, undefined, () => undefined, () => undefined),
    readDoctype: () => portable.readDoctype('<!DOCTYPE topic SYSTEM "topic.dtd"><topic/>'),
    scanXml: () => portable.scanXml('<a/>'),
    sideOfRoot: () => portable.sideOfRoot('topic', '- topic/topic '),
    walk: () => [...portable.walk(portable.scanXml('<a><b/></a>').root!)],
    ditavalFlagFor: () => assert.deepStrictEqual(portable.ditavalFlagFor(portable.parseDitaval('<val><prop att="audience" val="a" action="flag" color="red"/></val>'), { audience: ['a'] }), { color: 'red' }),
    ditavalProfileAttrs: () => assert.deepStrictEqual(portable.ditavalProfileAttrs({ rules: [{ att: 'region', action: 'exclude' }] }), ['region']),
    isEmptyFilter: () => portable.isEmptyFilter(filter),
    isExcluded: () => portable.isExcluded({ audience: ['a'] }, filter),
    isExternalRef: () => portable.isExternalRef('https://x.y'),
    isValueExcluded: () => portable.isValueExcluded(filter, 'audience', 'a'),
    lookupNamedEntityAgain: () => portable.lookupNamedEntity('amp'),
    mergeProfilingAttrs: () => portable.mergeProfilingAttrs({ audience: 'a' }, { product: 'b' }),
    needsSpace: () => portable.needsSpace('中', 'a'),
    offsetToLineCol: () => portable.offsetToLineCol('a\nb', 2),
    parseDitaval: () => portable.parseDitaval('<val><prop att="audience" val="a" action="exclude"/></val>'),
    profileGroups: () => portable.profileGroups([{ audience: ['a', 'b'] }], ['audience:a']),
    profileKey: () => portable.profileKey('audience', 'a'),
    profileValuesOf: () => portable.profileValuesOf({ audience: 'a b' }),
    profileValuesOfKeys: () => portable.profileValuesOfKeys('audience:a audience:b'),
    profilingChipsHtml: () => portable.profilingChipsHtml({ audience: 'a' }),
    profilingKeysAttr: () => portable.profilingKeysAttr({ audience: 'a' }),
    pruneExcluded: () => portable.pruneExcluded(portable.parseDita(topicXml).root, filter),
    qualifiedNames: () => portable.qualifiedNames('k', ['s1']),
    qualifiedNamesMulti: () => portable.qualifiedNamesMulti('k', [['s1'], ['s2']]),
    renderMapDocument: () => portable.renderMapDocument(map, { docDir: '/ws', resolveKey: (k) => keys.get(k) }),
    resolveConkeyref: () => portable.resolveConkeyref('k/x', { get: () => undefined } as never, () => undefined),
    resolveKeyInScope: () => portable.resolveKeyInScope('k', [['s1']], new Map([[portable.scopeKeyIndexKey('s1', 'k'), 1]])),
    scopeKeyIndexKey: () => portable.scopeKeyIndexKey('s1', 'k'),
    splitRefFragment: () => portable.splitRefFragment('a.dita#x/y'),
    stripSameDocumentFragmentPrefix: () => portable.stripSameDocumentFragmentPrefix('./x'),
  };

  const portableRecord = portable as unknown as Record<string, unknown>;
  const functions = PORTABLE_PURE.filter((n) => typeof portableRecord[n] === 'function');
  const constants = PORTABLE_PURE.filter((n) => typeof portableRecord[n] !== 'function');

  it('has a call for every pure function, and no call for a name that is not pure', () => {
    const want = new Set<string>(functions);
    const have = Object.keys(calls).filter((n) => n !== 'lookupNamedEntityAgain');
    assert.deepStrictEqual(have.filter((n) => !want.has(n)), []);
    assert.deepStrictEqual(functions.filter((n) => !(n in calls)), [], 'add a call for these');
  });

  it('every pure constant has a value', () => {
    for (const n of constants) assert.notStrictEqual(portableRecord[n], undefined, n);
  });

  for (const [name, call] of Object.entries(calls)) {
    it(`${name} works with no runtime, and with a throwing engine alive`, async () => {
      createEngine(throwingPlatform); // creating an engine touches nothing
      await call();
    });
  }

  it('a runtime-dependent function on the throwing engine fails loudly, not silently', () => {
    assert.throws(() => asInternal(createEngine(throwingPlatform)).sourceStamp('/x'), /platform was touched/);
  });

  it('a runtime-dependent function with no engine and no default runtime says there is no platform', () => {
    assert.throws(() => (require('../../src/editor/sourceText') as typeof import('../../src/editor/sourceText')).sourceStamp('/x'), /no platform/);
  });
});
