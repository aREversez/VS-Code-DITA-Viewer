# Changelog

All notable changes to `@dita-viewer/core`. The policy that decides what counts as a breaking change is the
"Stability and versions" section of the [README](README.md); in short, from 1.0.0 a stable name changes its
signature only in a major release, and is deprecated for at least one minor release before it is removed.

Output: the class names and structure the stylesheet selects on change only as a breaking change. Any other change to
the rendered output, and any change to what a completeness check reports, is made in a minor release and listed here
under "Output", never in a patch release. `ISSUE_CATEGORIES`, `CHECK_IDS` and the message codes may gain members in a
minor release.

Releases before 0.6.0 are recorded in the git history and the tags `core-0.2.1` to `core-0.5.0`.

## 1.13.0 - 2027-01-01

### Added

- The shared check configuration contract: `CheckConfig` (`{ preset?, checks?, profiling? }`), `CheckFlag`,
  `CheckPreset`, `CHECK_PRESETS` (`oxygen` = the core defaults, `build` = oxygen + duplicate topic ids and
  duplicate keys) and `resolveCheckOptions(config, ditavalFiles)`. An unknown preset or switch name throws, so a
  typo cannot silently change the check set. `optionsFromSettings` now delegates to it (same options as before).
- `runCheckSet(request, host, env)` with `CheckSetMap`, `CheckSetRequest`, `CheckSetEnv`, `CheckSetRun`,
  `CheckSetResult`: the check run the editor and the build tools share — maps grouped by DITAVAL, one crawl per
  group, duplicates kept only within a publication, one finding list de-duplicated by
  `(file, line, severity, category, message)`. Strict DITAVAL reading (a failed DITAVAL throws; never an
  unfiltered run in its place), case-strict names below `request.root`, UTF-16 decoding, unreadable-file notes
  and findings (`reportUnreadable`, default true). Each run carries its crawl and its kept findings, so a caller
  can attribute a finding to the run that first reported it. See [CHECK-PARITY.md](CHECK-PARITY.md).
- `parseCheckDitaval(text, label)`: reads a DITAVAL strictly — well-formed XML with a `<val>` root, else throws
  naming the file. `parseDitavalFilter` keeps its tolerant semantics for the render-time filter.
- `AnalysisHost.readBytes?(absPath)`: optional raw-byte access; `analysisHostFromFileSystem` implements it.
  The shared runner uses it to decode a UTF-16 byte order mark instead of parsing replacement characters.
- Internal tier: `exactCase`, `notingReader`, `utf16Reader`, `ReadNotes`, `publicationDuplicateFilter` and
  `assertDitaMaps` (moved from `dita-project` and the extension's orchestration, so both products wrap hosts and
  filter duplicates identically). Internal names carry no semver promise; pin the exact version.
- `fixtures/rule-parity/` ships with the package (exported as `@dita-viewer/core/fixtures/rule-parity/*`): the
  single source of the cross-repository parity fixture, with scenarios for duplicate ids/keys, unreadable files,
  UTF-16, custom profiling preferences, multiple DITAVAL files, wrong-case references and a content reference loop.
  `packages/core/scripts/gen-rule-parity.cjs` regenerates the scenario expectations.

## 1.12.0 - 2027-01-01

### Output

- Rendering and `resolveTopicXml`: the text a `<term keyref>` takes from a glossary entry follows a `conref`/`conkeyref` chain to its end (a target that itself carries a reference); it stopped at the first target's own content. A chain that loops back on itself stops.
- Rendering and `resolveTopicXml`: the text a `<term keyref>` takes from a glossary entry follows `conref` and `conkeyref` in the entry's `glossterm` or `glossAcronym`.
- Rendering: the title an empty link takes, and `renderTopicXml`'s `title`, fill in the keys in it. A glossary entry's `glossterm` is its title there, in `makeCrawlTitleResolver` and in the document outline.
- Rendering and `resolveTopicXml`: `conkeyref` with `conrefend` pulls the whole range, from the key's target through the element `conrefend` names there; only the start was pulled. A reference from inside a range member to an element whose range holds that member is a cycle (`conref-cycle` in `runChecks`); it repeated the range's first element.
- Rendering and `resolveTopicXml`: an empty `<term keyref>` or `<abbreviated-form keyref>` whose key names a glossary entry and defines no text (a bare `<glossref>`) takes its text from the entry. A term takes the `glossterm`; an abbreviated form takes the `glossAcronym`, else the `glossterm`. The preview showed the key's name, and `resolveTopicXml` left the element empty and listed `noText`. The key's own text still wins. A keyref inside the entry's text follows another glossary entry (a cycle stops at the key name); a `glossgroup` without a fragment reads its first entry.
- Rendering and `resolveTopicXml`: a `keyref="key/elementid"` uses the key `key`. It was looked up as one name, so a defined key was reported `undefinedKey`, its text was left out and a link had no target. A link now points at that element in the key's topic (the first topic when the key's `href` names none). Text still comes from the key definition only; content is not copied from the addressed element, which is what `@conkeyref` does.
- `runChecks`: a `keyref` whose element is not in the key's topic is reported as `invalid-id-reference` also when the key's `href` names no topic id.

## 1.11.0 - 2026-12-31

### Added

- `AnalysisHost.isUtf8?(absPath)`: optional host callback that tells whether a file's bytes are valid UTF-8; `runChecks` uses it for the `non-utf8-file` warning and reports none without it.
- `LongdescRef`, `CrawlResult.longdescRefs` and `CrawlResult.encodingSuspects`: the `@longdescref` attributes and `<longdescref href>` elements a crawl read (the run's DITAVAL applied), and the files whose read text held U+FFFD.
- `KeyElementPath.viaConkeyref`: marks a `@conkeyref` element path so the conkeyref rule judges it.
- `ISSUE_CATEGORIES` gains `non-utf8-file`; `MESSAGE_TEMPLATES` gains `file.notUtf8`.

### Output

- `runChecks`: a `@conkeyref` whose element (or topic and element) is not in the topic its key resolves to is reported as `invalid-id-reference`, also when the key's `href` has no fragment (the target's root topic) and for the `key/topic/element` spelling; an element the DITAVAL excludes is left out.
- `runChecks`: a missing `@longdescref` or `<longdescref href>` file is reported as `missing-resource`, with the run's DITAVAL applied.
- `runChecks`: a file whose text held U+FFFD and whose bytes the host reports are not valid UTF-8 is reported as a `non-utf8-file` warning on line 1; U+FFFD written as valid UTF-8 is not reported.
- `runChecks`: content reference loops are reported as `conref-cycle` also when `checkNonDita` is off, as `dita-check` has always reported them.

## 1.10.0 - 2026-12-31

### Output

- `runChecks`: a link to a topic that only a DITAVAL-excluded `reltable` row named is no longer called removed from the maps by the filters; its `unreferenced-link` says the topic is not referenced in any map. `CrawlResult.excludedMapTargets` now lists only targets that map navigation would have published.

## 1.9.0 - 2026-12-31

### Added

- `parseGitmodules(text)`: the submodule folders a `.gitmodules` file declares, relative to the folder that holds it. Pure; the host reads the file.
- `proposeFixes` accepts `protectedFolders`: a target inside one is returned with `protected: true` and is never preselected, so a missing file inside a git submodule is not repaired by name to a file of this repository.
- `conrefCycleIssues(crawl, host, services)`: content-reference loop detection with host-supplied key-map and topic-resolution callbacks, a separate judgement per root-map publication and the active DITAVAL filter; `runChecks` runs it when `CheckEnv.conrefCycles` is supplied.

### Output

- `runChecks`: when `CheckEnv.conrefCycles` is supplied, content references that form a loop are reported as `conref-cycle`, one finding per reference that closes the loop; without it no loop is reported. `@conkeyref` is followed through the publication's key map, shared topics are judged per publication, and loops inside DITAVAL-excluded content are left out. 1.8.0 reported no content-reference loops, so no baseline from it needs migrating.
- `runChecks`: a link to a key that has an `href` but no local file (a web page, a mail address) is no longer reported as `link-key-without-target`.
- `runChecks`: `conrefend` together with `conkeyref` is no longer reported as `invalid-conref-form`.
- `runChecks`: an `unreferenced-link` whose target the DITAVAL removed from the maps now says so (`ref.linkFiltered`).
- `CrawlResult` has `excludedMapTargets`; `ConrefShape` has `topicId`, `elementId` and `isTopic`.

## 1.8.0 - 2026-12-25

### Added

- `makeCrawlTitleResolver(crawl)`: the titles of the files of one `crawlMaps` run as a reader of that publication meets them. Keys come from the key space of the root map that reaches the file, content references are resolved, the crawl's DITAVAL applies, and a bookmap gives its main book title. A file the crawl did not parse, one that is not UTF-8, one the DITAVAL leaves out and one without a title give undefined. It is an engine method too.

## 1.7.0 - 2026-12-24

### Added

- `filter` in `TopicXmlRenderInput` (`renderTopicXml`): what it excludes is left out of the topic and of every file the topic references, so no `conref`, `conkeyref` or title lookup can reach it. A topic whose root is excluded gives empty `html` and `excluded: true`. Without a filter nothing changes.

### Output

- `crawlMaps`: `processing-role="resource-only"` on a reference to a map now applies to what that map references, and to the maps it references in turn (DITA 1.3). Their references had `resourceOnly: false`, so those topics counted as published: `resource-only-target` missed links into them, and `unreferenced-reusable` did not look in them. An explicit `processing-role="normal"` still resets the role, and a map that is also referenced normally stays published.
- A key map built with a filter no longer takes a key's text from an excluded `<topicmeta>`, `<keywords>` or `<keyword>` inside a definition it keeps.

## 1.6.0 - 2026-12-22

### Added

- A DITAVAL filter for key maps: `buildKeyMapFromMap(mapPath, { filter })`, and `filter` in the `KeyMapOptions` of `buildKeyMapForDocument` and `buildKeySpaceForDocument`. What the filter excludes defines no key, so the next definition of the name counts, as `crawlMaps` already read it. Without a filter nothing changes.

## 1.5.0 - 2026-12-15

### Added

- `resolveTopicXml(input)`, on the root entry and on a `/portable` engine: the content of one topic with `conref`, `conkeyref`, `conrefend` and `keyref` filled in, as a tree. Each node names the file and range it is written in, reused content has `reusedAt`, key text has `fromKey`, and `unresolved` lists the references that filled in nothing.

### Output

- The target of a keyref inside reused content is read from the topic's folder. A keyref that names a resource gives the element its effective `@href` relative to the topic being rendered (the `resolveKeyHref` contract), but an adopted copy kept the file it was written in, so a path was taken relative to that file's folder as well: an image or `<xref>` with a keyref inside content pulled from another folder pointed one folder off. The keyref-supplied href now reads as given, like an authored href on the same subtree.
- A `conref` or `conkeyref` to an element of the same type brings the target's attributes with it, except `@id`; the referencing element's own win, and `-dita-use-conref-target` takes the target's (DITA 1.3). Through a chain of references the attributes of each hop count, the nearest first. Only the target's `@keyref` came over, so an `<image>` or `<xref>` that carried the reference itself rendered without its picture or target, and a note lost its `@type`.
- A `conrefend` range whose first member is a content reference itself shows what that member refers to. The merged element came out empty, in the preview and without a word.
- The first member of a `conrefend` range resolves its keyref. A keyref on the referencing element, or carried from the target, stayed unresolved on the merged first member, where a single-target `conref` resolves the same keyref. The range path now resolves keys like the single-target path does.
- The line breaks of a DOCTYPE are kept when it is stripped. `parseDita`, `parseDitamap` and the renderers' `data-line` attributes were too low by the number of lines the declaration wraps over, so a two-line DOCTYPE moved every line up by one.
- A `conref` or `conrefend` range written inside reused content is read from the file it is written in. It was read from the folder of the topic that reuses the content, so a relative path or a `#id` of the reused file rendered as nothing, or as the wrong element.
- An image, an `<xref>`, a `<link>` and an image map hotspot written inside reused content are read from the file they are written in. Their `@href` was taken relative to the topic that reuses the content, so an image of a `conref`'d element in another folder rendered as a broken image (and without its natural size), an empty `<xref>` showed its path instead of the title of its target, and a link or hotspot pointed at a file that is not there. A path that stays in the topic's own folder, a web address and a target with `scope="external"` or `"peer"` read as written.
- A same-file fragment (`<xref href="#topic/id">`) written inside reused content names an element of the file it is written in. It was kept as an anchor of the page that reuses the content, where that element usually is not; it now points at the file, as DITA-OT's conref processing does, so the preview labels it with the target's title and opens that file.

## 1.4.0 - 2026-12-14

### Output

- The line of an element is the line its start tag begins on, not the line the tag ends on. They differ for a start tag that spans lines: a finding, a reference, a key use or a map entry written in such a tag was reported at the line of its closing `>`, while a rename edit was at the line of the attribute it rewrites, so two tools disagreed about the same reference. Every line that comes from the scan of a file (`crawlMaps` results and the findings of `runChecks` that carry them) now names the line of the `<`.

## 1.3.0 - 2026-12-13

### Output

- An element path (`topic/element`) into a topic that writes no element id is reported as `invalid-id-reference`. The check skipped such a topic, so a conref, xref or link into it passed.
- An `<xref>` or `<link>` whose href is only a fragment is looked up in its own file: `#topic/missing` is reported as `invalid-id-reference` and `#missing` as `invalid-ref-topic-id`. A fragment written in a map is not checked, since it names a topicset.
- An `<xref>` or `<link>` whose fragment starts with a topic id that the target file does not have is reported as `invalid-ref-topic-id`, as a `conref` already was. A single id that names an element of the file is accepted. A `topicref` is not covered.
- The `@format` check treats `<schemeref>`, `<learningObjectMapRef>` and `<learningGroupMapRef>` as map references, as it does `<mapref>`: a missing `@format` on a `.ditamap` target is no longer a `format-mismatch`.
- A `<ditavalref>` is no longer reported by the `@format` check (`format-mismatch`: "Non-DITA resource is referenced as a DITA topic").
- The "Topic has no `<title>`" warning reads the effective class, written or from the DTD: a `<glossentry>` with a `<glossterm>` is no longer reported.
- A ditabase file whose root is `<dita>` is a DITA file: `runChecks` no longer warns that its root is not a topic or reports a reference to it as `format-mismatch`.

## 1.2.0 - 2026-12-12

### Output

- Keys on `<mapref>`, `<topichead>`, `<topicgroup>` and the bookmap list elements are defined in rendered pages and key
  maps. Only `<topicref>`, its specializations such as `<chapter>`, and `<keydef>` were read, while `runChecks`
  already accepted the rest.
- A key defined on a reference to a map, with no text of its own, shows its name. It took the keyword, link text or
  navigation title from the referenced map's own `<topicmeta>`.
- A `keyscope` on the root element of a referenced map is read, as DITA 1.3 says: it was ignored, so a reference such as
  `p.name` was reported by `runChecks` as an undefined key and stayed unresolved in a rendered page. Names on the map
  reference and on that root element name one scope. The other side of it: a key of such a submap is no longer found by
  its bare name from outside the submap, so a check can now report a `keyref` it used to accept.

## 1.1.0 - 2026-12-11

### Added

- `buildKeyMapFromMap(mapPath)`, on the root, `/portable` engines and `/node`: the keys one root map defines, its
  submaps included, for a host that chooses the map itself.
- `TopicXmlRenderInput.toResourceUrl`: maps an image's absolute path to a URL, as the field of the same name does for
  `renderBookXml` and `renderSiteXml`.

### Changed

- `TopicXmlRenderInput.asWebviewUri` is optional. A call that passes it renders as before. TypeScript code that reads
  the field back from a `TopicXmlRenderInput` and calls it now has to allow for `undefined`.

### Fixed

- `setReadRoots` now also covers what a map points at. `renderMapXml`, `renderBookXml`, `renderSiteXml`,
  `buildKeyMapForDocument`, `buildKeySpaceForDocument` and `buildKeyMapFromMap` read a topic or submap outside the roots
  no longer; they covered only `conref`-like references. Book and site rendering show the `outsideWorkspace` text of
  `refErrorTexts` in the topic's place. A host that sets no read roots sees no change. A host that sets them and shares
  topics or key maps from another folder has to add that folder to them.

### Output

- `renderBookXml` and `renderSiteXml` keep an `http(s):`, `data:` or `//host` image URL as written. It was resolved as
  a file path (`/ws/https:/example.com/a.png`) and passed to `toResourceUrl`, or dropped without one.

## 1.0.0 - 2026-12-04

The stable names of 0.8.0 are the 1.0 API. No code, stable signature, API report or rendered output changed since
0.8.0; this release is the promise.

### Promises from 1.0.0

- The stable names, the entry paths and the stylesheet paths change only in a major release, after a deprecation that
  lasted at least one minor release.
- `Platform.fs` and the functions built on it (parsing, rendering, key spaces, diagnostics, reference resolution) are
  synchronous and stay so through 1.x; `AnalysisHost` and the project analysis are Promise-based. A host that cannot
  preload its files would get a new entry, not a change to the current ones.
- Output (rendered HTML beyond the selected class names and structure, and what a completeness check reports) changes
  in a minor release with an "Output" entry. `ISSUE_CATEGORIES`, `CHECK_IDS` and the message codes may gain members in a
  minor release; a host handles one it does not know.

### Documentation

- The README's "Stability and versions" now covers what a check reports and the lists that grow, and says the
  major-for-minor substitution after 1.0 does not reach the output rules.

## 0.8.0 - 2026-12-04

### Added

- The completeness check reads subject schemes. A profiling value outside a `<enumerationdef>` is the new category
  `subject-scheme-violation` (error), reported when `reportProfilingPreferences` is on; the scheme's values replace the
  preference list for that attribute. New type `SubjectEnumeration`, new field `CrawlResult.subjectEnumerations`, new
  optional fields `KeyDef.subject` and `ProfilingValueUse.grouped`, new message codes `prof.schemeRejected` and
  `prof.schemeRejectedAll`. A host that switches over every `IssueCategory` needs a case for the new one.

### Changed

- A key a `<subjectdef>` defines is no longer reported as `unreferenced-key`.

### Output

- `profiling-preference` no longer judges `@rev` at all: not as an undefined attribute, not as a value outside the
  preferences' `rev` list, not against single-value. Observed in a real Oxygen run: its Profiling page has a `rev` row
  (values 1.0 and 2.0, single-value) and `rev="2509"` drew nothing, while an attribute with no row and a value outside
  another attribute's row are reported. A `rev` written with several values was not observed.

## 0.7.1 - 2026-12-03

### Documentation

- The README has an "I/O contract" section. It says which part is synchronous (`Platform.fs` and the rendering,
  key-space, diagnostic and reference functions built on it) and which is Promise-based (`AnalysisHost` and the
  project analysis), and promises that the synchronous methods stay synchronous through 1.x; an async-only host would
  get a new entry, not a change to the current ones. The earlier sentence, "core reads files synchronously", was
  too broad.
- The README's "Stability and versions" states what is promised about rendered HTML: class names and structure the
  stylesheet selects on are covered; any other output change comes in a minor release under "Output", never in a patch.

No stable name, signature or rendered output changed.

## 0.7.0 - 2026-12-03

### Breaking

The deprecated aliases that 0.6.0 announced are gone. Nothing was renamed and no behaviour changed: change the import
specifier. A consumer of stable names only has nothing to do. The internal tier is not covered by the semver policy,
so pin the exact version when you import from it.

On a Node-compatible host, import these 137 run-time names and 10 types from `@dita-viewer/core/internal` instead of
`@dita-viewer/core`.

Run-time names:

`BASE_TYPE_RENDERERS`, `DEFAULT_ENABLED_CHECKS`, `DEFAULT_NOTE_LABELS`, `DEFAULT_REF_ERROR_TEXTS`,
`DEFAULT_UNREFERENCED_FILTERS`, `HOST_TOKENS`, `IMAGE_DIMENSIONS_CACHE_MAX`, `MAP_STANDARD_TAG_TO_BASETYPE`,
`MAX_INDEXED_FILES`, `MAX_SCANNED_FILES`, `PROFILE_ATTRS`, `PROFILING_ATTRS`, `STANDARD_TAG_TO_BASETYPE`,
`TOPICREF_TAGS`, `TOPIC_RENDER_CACHE_MAX_BYTES`, `URL_RE`, `URL_SCHEME_RE`, `ZH_NOTE_LABELS`, `buildKeySpace`,
`buildRenderContext`, `buildTitleMap`, `chainHas`, `classChain`, `classElementTag`, `classOf`, `classPairTag`,
`classSyntaxProblem`, `clearAllSourceOverlays`, `clearImageDimensionsCache`, `clearSourceOverlay`,
`clearTopicRenderCache`, `collectDitamapFilesUpward`, `collectDitamapRefs`, `collectIndextermChips`,
`collectMapEntries`, `collectMapKeys`, `collectText`, `collectUnknownElements`, `comparablePath`,
`computeKeyrefSpacing`, `computeUnreferencedFiles`, `createBookRoleLabeler`, `declaresGrammar`, `dedupeIssues`,
`defaultClassOf`, `dependsOn`, `detectDraftCommentLabel`, `detectDraftCommentMetaLabels`, `detectIndexLabel`,
`detectNoteLabels`, `ditavalProfileAttrs`, `effectiveClassOf`, `expandDitamapRefs`, `fill`, `fillRefErrorTemplate`,
`findConrefTargetOffset`, `findEnclosingKeydefKeys`, `findIdAttrAt`, `findKeyDefinitionOffset`, `findKeysAttrAt`,
`findRefAttrAt`, `findTopLevelIndextermsInSubtree`, `findUnclosedTag`, `getAttributesForTag`, `getAutoCloseTag`,
`getCloseTagCompletion`, `getCompletionContext`, `getKeyScopes`, `getMapRefName`, `getTopicScopeChains`,
`hasNavTitle`, `hrefMatchesTarget`, `isDitaDoctype`, `isDitaHref`, `isDitamapRef`, `isExternalRef`, `isInsideAny`,
`isKeyContextAvailable`, `isMapTag`, `isReadAllowed`, `isValueExcluded`, `keySourceMaps`, `keyrefSyntax`,
`listFilteredFiles`, `lookupNamedEntity`, `makeConrefRangeResolver`, `makeConrefResolver`, `makeFileCache`,
`makeFileTitleResolver`, `makeIsInCurrentBook`, `makeRefErrorResolver`, `mayReferenceRenamed`, `mergeProfilingAttrs`,
`msg`, `needsSpace`, `normalizeEnabled`, `normalizeFilters`, `noteSourceDependencies`, `parseDitavalRules`,
`profileKey`, `profileValueOf`, `profileValuesOf`, `profilingChipsHtml`, `profilingKeysAttr`, `pruneExcludedXNodes`,
`qualifiedNames`, `qualifiedNamesMulti`, `readDoctype`, `readImageDimensions`, `readSourceText`, `refTargetOf`,
`referencedPaths`, `renderDocument`, `renderElement`, `renderMapDocument`, `renderTopicCached`, `renderTopicToHtml`,
`resolveConkeyref`, `resolveKeyInScope`, `resolveLocalHrefPath`, `resolveStoredPath`, `scanXml`, `scopeKeyIndexKey`,
`setSourceOverlay`, `setTopicRenderCacheBudgetForTesting`, `sideOfRoot`, `sourceOverlaySize`, `sourceStamp`,
`stampFiles`, `stripBom`, `stripSameDocumentFragmentPrefix`, `toRenames`, `toStoredPath`, `topicRenderCacheBytesHeld`,
`topicRenderCacheSize`, `trackSourceReads`, `walk`.

Types:

`CheckId`, `ChosenFix`, `DitavalRuleAtLine`, `Doctype`, `FileReader`, `MapEntry`, `RenderContext`, `TopicRenderInput`,
`TopicRenderResult`, `XNode`.

`@dita-viewer/core/portable` no longer exports the 97 run-time names below; import them from
`@dita-viewer/core/portable/internal`. The 10 types above are there too.

`DEFAULT_ENABLED_CHECKS`, `DEFAULT_NOTE_LABELS`, `DEFAULT_REF_ERROR_TEXTS`, `DEFAULT_UNREFERENCED_FILTERS`,
`HOST_TOKENS`, `IMAGE_DIMENSIONS_CACHE_MAX`, `MAP_STANDARD_TAG_TO_BASETYPE`, `MAX_INDEXED_FILES`, `MAX_SCANNED_FILES`,
`PROFILE_ATTRS`, `PROFILING_ATTRS`, `STANDARD_TAG_TO_BASETYPE`, `TOPICREF_TAGS`, `TOPIC_RENDER_CACHE_MAX_BYTES`,
`URL_RE`, `URL_SCHEME_RE`, `ZH_NOTE_LABELS`, `buildTitleMap`, `chainHas`, `classChain`, `classElementTag`, `classOf`,
`classPairTag`, `classSyntaxProblem`, `collectIndextermChips`, `collectText`, `collectUnknownElements`,
`comparablePath`, `computeKeyrefSpacing`, `computeUnreferencedFiles`, `createBookRoleLabeler`, `declaresGrammar`,
`dedupeIssues`, `defaultClassOf`, `detectDraftCommentLabel`, `detectDraftCommentMetaLabels`, `detectIndexLabel`,
`detectNoteLabels`, `ditavalProfileAttrs`, `effectiveClassOf`, `fill`, `fillRefErrorTemplate`,
`findConrefTargetOffset`, `findEnclosingKeydefKeys`, `findIdAttrAt`, `findKeyDefinitionOffset`, `findKeysAttrAt`,
`findRefAttrAt`, `findTopLevelIndextermsInSubtree`, `findUnclosedTag`, `getAttributesForTag`, `getAutoCloseTag`,
`getCloseTagCompletion`, `getCompletionContext`, `getKeyScopes`, `getMapRefName`, `hasNavTitle`, `hrefMatchesTarget`,
`isDitaDoctype`, `isDitaHref`, `isExternalRef`, `isMapTag`, `isValueExcluded`, `keyrefSyntax`, `listFilteredFiles`,
`lookupNamedEntity`, `mayReferenceRenamed`, `mergeProfilingAttrs`, `msg`, `needsSpace`, `normalizeEnabled`,
`normalizeFilters`, `parseDitavalRules`, `profileKey`, `profileValueOf`, `profileValuesOf`, `profilingChipsHtml`,
`profilingKeysAttr`, `pruneExcludedXNodes`, `qualifiedNames`, `qualifiedNamesMulti`, `readDoctype`, `refTargetOf`,
`referencedPaths`, `renderMapDocument`, `resolveConkeyref`, `resolveKeyInScope`, `resolveLocalHrefPath`,
`resolveStoredPath`, `scanXml`, `scopeKeyIndexKey`, `sideOfRoot`, `stripBom`, `stripSameDocumentFragmentPrefix`,
`toRenames`, `toStoredPath`, `walk`.

The `Engine` and `EngineFunctions` types no longer have the 39 methods below. An engine still has them at run
time: `asInternal(engine)`, from `@dita-viewer/core/portable/internal`, returns the same object typed with all 50.

`buildKeySpace`, `buildRenderContext`, `clearAllSourceOverlays`, `clearImageDimensionsCache`, `clearSourceOverlay`,
`clearTopicRenderCache`, `collectDitamapFilesUpward`, `collectDitamapRefs`, `collectMapEntries`, `collectMapKeys`,
`dependsOn`, `expandDitamapRefs`, `getTopicScopeChains`, `isDitamapRef`, `isInsideAny`, `isKeyContextAvailable`,
`isReadAllowed`, `keySourceMaps`, `makeConrefRangeResolver`, `makeConrefResolver`, `makeFileCache`,
`makeFileTitleResolver`, `makeIsInCurrentBook`, `makeRefErrorResolver`, `noteSourceDependencies`,
`readImageDimensions`, `readSourceText`, `renderDocument`, `renderElement`, `renderTopicCached`, `renderTopicToHtml`,
`setSourceOverlay`, `setTopicRenderCacheBudgetForTesting`, `sourceOverlaySize`, `sourceStamp`, `stampFiles`,
`topicRenderCacheBytesHeld`, `topicRenderCacheSize`, `trackSourceReads`.

### Added

- Ten types join the stable tier because stable signatures already mention them, so a consumer's code no longer
  compiles against a type that may change in any release: `SourceFile`, `FileIndex`, `BrokenTarget`, `FixCandidate`,
  `FixKind` and `FolderMove` (the input and result of `findBrokenRefs` and `proposeFixes`), `CollectOptions`
  (`collectReferenceableFiles`), `DisplayNameOptions` and `ResolveKey` (`getDisplayNameInfo`, `extractText`,
  `getMapTitleText`) and `KeyContextStatus` (`KeySpace.status`). They are type-only: nothing changes at run time.
- `buildFileIndex` joins the stable tier. `proposeFixes` takes a `FileIndex` and `buildFileIndex` is the only way to make
  one, so the stable pair could not be used without importing from `/internal`. The root and portable entries export it
  as before (it was a deprecated alias there); `/internal` and `/portable/internal` no longer list it. `FileIndex` keeps
  its shape, now documented as "build it with `buildFileIndex`"; `SourceFile` is unchanged.
- `parseDitavalFilter` joins the stable tier. `crawlMaps` takes a `DitavalFilter` and this is the function that makes
  one from a DITAVAL file, so the stable crawl could not be filtered without importing from `/internal`. As with
  `buildFileIndex`, the root and portable entries export it as before, and `/internal` and `/portable/internal` no
  longer list it.
- The stable members of `Engine` have JSDoc of their own, so an editor shows it on hover.

## 0.6.1 - 2026-12-02

Documentation and tooling only. No run-time code, no stable signature and no export changes; the public API reports
(`api/*.api.txt`) are identical to 0.6.0.

### Added

- A consumer README: what the package is and is not, install, a Node and a browser quickstart (both run in CI),
  entry points, stability and versions, styling. The maintainer text moved to `ARCHITECTURE.md`.
- A JSDoc summary on every one of the 157 stable names (93 had none), enforced in CI.
- An API reference of the stable names, generated with TypeDoc, published with the README, `COVERAGE.md`, this file and the
  design documents at https://areversez.github.io/VS-Code-DITA-Viewer/ (once the repository's Pages source is set to
  GitHub Actions).
- `COVERAGE.md` and `CHANGELOG.md` are in the npm tarball, so the README's links to them work on npm.

### Fixed

- The publishing notes said `git push --follow-tags`, which does not push a lightweight tag, so the release workflow would not
  have run. They now push the tag by name.

## 0.6.0 - 2026-12-02

### Added

- Two entries for the internal tier: `@dita-viewer/core/internal` (installs the Node default runtime, like the root)
  and `@dita-viewer/core/portable/internal` (no Node). They export every name that is not stable, as the same
  functions and values the root exports today. The internal tier is not covered by the semver policy: a name there
  may change or go in any release, so a consumer that imports from it pins the exact version.
- `asInternal(engine)` and the `InternalEngine` type, from `@dita-viewer/core/portable/internal`: the same engine
  object typed with all 50 of its methods, none tagged as deprecated.
- The stable tier is listed in `src/apiTiers.ts`: 51 run-time names of the root, the engine factory and platform
  pieces of `/portable` (`createEngine`, `createMemoryFileSystem`, `posixPath`) and of `/node` (`createNodeEngine`,
  `nodePlatform`), and the types their signatures use. 11 of an engine's 50 methods are stable.
- The public API of every entry is recorded in `api/*.api.txt` and checked in CI; a change to it is a reviewed diff.

### Deprecated

Nothing is removed in 0.6.0 and nothing changes at run time. 149 names that are not in the stable tier stay
exported from `@dita-viewer/core` and `@dita-viewer/core/portable`, tagged `@deprecated`, and are the same functions and
values that `@dita-viewer/core/internal` exports. The fix is to change the import specifier: from
`@dita-viewer/core/internal`, or from `@dita-viewer/core/portable/internal` in a host with no Node. They are planned
to leave the root and `/portable` in 0.7.0, which will list each of them under "Breaking" with its new path.

The 39 methods of an engine that are not stable are among these names; the engine type tags them too, and
`asInternal(engine)` returns the engine typed with them untagged.

Run-time names (137; two more, buildFileIndex and parseDitavalFilter, became stable afterwards, see "Unreleased"):

`BASE_TYPE_RENDERERS`, `DEFAULT_ENABLED_CHECKS`, `DEFAULT_NOTE_LABELS`, `DEFAULT_REF_ERROR_TEXTS`, `DEFAULT_UNREFERENCED_FILTERS`, `HOST_TOKENS`, `IMAGE_DIMENSIONS_CACHE_MAX`, `MAP_STANDARD_TAG_TO_BASETYPE`, `MAX_INDEXED_FILES`, `MAX_SCANNED_FILES`, `PROFILE_ATTRS`, `PROFILING_ATTRS`, `STANDARD_TAG_TO_BASETYPE`, `TOPICREF_TAGS`, `TOPIC_RENDER_CACHE_MAX_BYTES`, `URL_RE`, `URL_SCHEME_RE`, `ZH_NOTE_LABELS`, `buildKeySpace`, `buildRenderContext`, `buildTitleMap`, `chainHas`, `classChain`, `classElementTag`, `classOf`, `classPairTag`, `classSyntaxProblem`, `clearAllSourceOverlays`, `clearImageDimensionsCache`, `clearSourceOverlay`, `clearTopicRenderCache`, `collectDitamapFilesUpward`, `collectDitamapRefs`, `collectIndextermChips`, `collectMapEntries`, `collectMapKeys`, `collectText`, `collectUnknownElements`, `comparablePath`, `computeKeyrefSpacing`, `computeUnreferencedFiles`, `createBookRoleLabeler`, `declaresGrammar`, `dedupeIssues`, `defaultClassOf`, `dependsOn`, `detectDraftCommentLabel`, `detectDraftCommentMetaLabels`, `detectIndexLabel`, `detectNoteLabels`, `ditavalProfileAttrs`, `effectiveClassOf`, `expandDitamapRefs`, `fill`, `fillRefErrorTemplate`, `findConrefTargetOffset`, `findEnclosingKeydefKeys`, `findIdAttrAt`, `findKeyDefinitionOffset`, `findKeysAttrAt`, `findRefAttrAt`, `findTopLevelIndextermsInSubtree`, `findUnclosedTag`, `getAttributesForTag`, `getAutoCloseTag`, `getCloseTagCompletion`, `getCompletionContext`, `getKeyScopes`, `getMapRefName`, `getTopicScopeChains`, `hasNavTitle`, `hrefMatchesTarget`, `isDitaDoctype`, `isDitaHref`, `isDitamapRef`, `isExternalRef`, `isInsideAny`, `isKeyContextAvailable`, `isMapTag`, `isReadAllowed`, `isValueExcluded`, `keySourceMaps`, `keyrefSyntax`, `listFilteredFiles`, `lookupNamedEntity`, `makeConrefRangeResolver`, `makeConrefResolver`, `makeFileCache`, `makeFileTitleResolver`, `makeIsInCurrentBook`, `makeRefErrorResolver`, `mayReferenceRenamed`, `mergeProfilingAttrs`, `msg`, `needsSpace`, `normalizeEnabled`, `normalizeFilters`, `noteSourceDependencies`, `parseDitavalRules`, `profileKey`, `profileValueOf`, `profileValuesOf`, `profilingChipsHtml`, `profilingKeysAttr`, `pruneExcludedXNodes`, `qualifiedNames`, `qualifiedNamesMulti`, `readDoctype`, `readImageDimensions`, `readSourceText`, `refTargetOf`, `referencedPaths`, `renderDocument`, `renderElement`, `renderMapDocument`, `renderTopicCached`, `renderTopicToHtml`, `resolveConkeyref`, `resolveKeyInScope`, `resolveLocalHrefPath`, `resolveStoredPath`, `scanXml`, `scopeKeyIndexKey`, `setSourceOverlay`, `setTopicRenderCacheBudgetForTesting`, `sideOfRoot`, `sourceOverlaySize`, `sourceStamp`, `stampFiles`, `stripBom`, `stripSameDocumentFragmentPrefix`, `toRenames`, `toStoredPath`, `topicRenderCacheBytesHeld`, `topicRenderCacheSize`, `trackSourceReads`, `walk`

Types (10):

`CheckId`, `ChosenFix`, `DitavalRuleAtLine`, `Doctype`, `FileReader`, `MapEntry`, `RenderContext`, `TopicRenderInput`, `TopicRenderResult`, `XNode`
