# Changelog

All notable changes to `@dita-viewer/core`. The policy that decides what counts as a breaking change is the
"Stability and versions" section of the [README](README.md); in short, while the version is 0.x a stable name
changes its signature only in a minor release, and is deprecated in a release before it is removed.

Releases before 0.6.0 are recorded in the git history and the tags `core-0.2.1` to `core-0.5.0`.

## Unreleased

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
- The members of `Engine` that are not deprecated have JSDoc of their own, so an editor shows it on hover.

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
