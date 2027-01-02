// The names of the internal tier, with no side effect and no Node dependency (packages/core/DESIGN.md 5.4, 5.5).
//
// Every name that src/apiTiers.ts does not list as stable, from the module that declares it: the render tables and caches, the source overlay, the resolvers, the `@class` and XML-scan helpers, the
// language-position helpers, and the types of those. internal.ts is this list plus the Node default runtime;
// surface.ts joins it with api.ts for the engine and the static analysis. It has to stay free of Node: engine.ts
// reaches it, and check:core-portable bundles the portable entry for a browser.
//
// Kept by hand; test/apiTiers.test.ts and scripts/check-core-tiers.mjs fail on
// a name that is in neither this file nor apiTiers.ts.

export { buildTitleMap, collectDitamapFilesUpward } from './editor/topicRender';
export { buildKeySpace, getKeyScopes, getTopicScopeChains } from './editor/keySpace';
export { readSourceText, setSourceOverlay, clearSourceOverlay } from './editor/sourceText';
export { isInsideAny, isReadAllowed } from './pathContainment';
export { PROFILE_ATTRS, ditavalProfileAttrs, isValueExcluded, profileKey, profileValuesOf } from './profiling';
export { collectMapEntries, collectDitamapRefs } from './render/mapTypeMap';
export { STANDARD_TAG_TO_BASETYPE } from './parser/standardTagMap';
export { MAP_STANDARD_TAG_TO_BASETYPE } from './parser/mapTagMap';
export { renderDocument, renderElement } from './render/renderer';
export { collectIndextermChips, findTopLevelIndextermsInSubtree } from './render/baseTypeMap';
export { createBookRoleLabeler, isDitamapRef, renderMapDocument } from './render/mapTypeMap';
export { isExternalRef } from './language/ditaLanguageUtils';
export { lookupNamedEntity } from './parser/namedEntities';
export { BASE_TYPE_RENDERERS } from './render/baseTypeMap';
export { computeKeyrefSpacing, needsSpace } from './render/cjkSpacing';
export { mergeProfilingAttrs, profilingChipsHtml, profilingKeysAttr } from './render/renderer';
export { resolveConkeyref } from './editor/conkeyref';
export {
  collectMapKeys,
  isKeyContextAvailable,
  keySourceMaps,
  qualifiedNames,
  qualifiedNamesMulti,
  resolveKeyInScope,
  scopeKeyIndexKey,
} from './editor/keySpace';
export {
  DEFAULT_NOTE_LABELS,
  IMAGE_DIMENSIONS_CACHE_MAX,
  URL_SCHEME_RE,
  ZH_NOTE_LABELS,
  clearImageDimensionsCache,
  detectDraftCommentLabel,
  detectDraftCommentMetaLabels,
  detectIndexLabel,
  detectNoteLabels,
  expandDitamapRefs,
  makeConrefRangeResolver,
  makeConrefResolver,
  makeFileCache,
  makeFileTitleResolver,
  makeIsInCurrentBook,
  makeRefErrorResolver,
  readImageDimensions,
} from './editor/refResolvers';
export { DEFAULT_REF_ERROR_TEXTS, fillRefErrorTemplate } from './render/refErrorTexts';
export { buildRenderContext } from './editor/renderContext';
export {
  clearAllSourceOverlays,
  dependsOn,
  noteSourceDependencies,
  sourceOverlaySize,
  sourceStamp,
  trackSourceReads,
} from './editor/sourceText';
export {
  TOPIC_RENDER_CACHE_MAX_BYTES,
  clearTopicRenderCache,
  collectText,
  renderTopicCached,
  renderTopicToHtml,
  setTopicRenderCacheBudgetForTesting,
  stampFiles,
  topicRenderCacheBytesHeld,
  topicRenderCacheSize,
} from './editor/topicRender';
export {
  collectUnknownElements,
  findConrefTargetOffset,
  findEnclosingKeydefKeys,
  findIdAttrAt,
  findKeyDefinitionOffset,
  findKeysAttrAt,
  findRefAttrAt,
  findUnclosedTag,
  getAttributesForTag,
  getAutoCloseTag,
  getCloseTagCompletion,
  getCompletionContext,
  getMapRefName,
  stripSameDocumentFragmentPrefix,
} from './language/ditaLanguageUtils';
export { HOST_TOKENS } from './hostTokens';
export { fill, msg } from './analysis/mapCheckMessages';
export {
  PROFILING_ATTRS,
  TOPICREF_TAGS,
  URL_RE,
  classOf,
  hasNavTitle,
  isDitaHref,
  isMapTag,
  keyrefSyntax,
  profileValueOf,
  pruneExcludedXNodes,
  scanXml,
  walk,
} from './analysis/mapXmlScan';
export {
  chainHas,
  classChain,
  classElementTag,
  classPairTag,
  classSyntaxProblem,
  declaresGrammar,
  defaultClassOf,
  effectiveClassOf,
  isDitaDoctype,
  readDoctype,
  sideOfRoot,
} from './analysis/ditaClass';
export { parseDitavalRules } from './analysis/ditaval';
export { comparablePath } from './analysis/pathKey';
export { dedupeIssues } from './analysis/checks/mapChecks';
export { resolveStoredPath, toStoredPath } from './analysis/checks/storedPaths';
export { DEFAULT_ENABLED_CHECKS, normalizeEnabled } from './analysis/checks/checkTypes';
export { MAX_INDEXED_FILES, MAX_SCANNED_FILES, refTargetOf, toRenames } from './analysis/brokenRefs';
export { mayReferenceRenamed, stripBom } from './analysis/refRenameEdits';
export { computeUnreferencedFiles, hrefMatchesTarget, resolveLocalHrefPath } from './analysis/mapReferenceTools';
export { DEFAULT_UNREFERENCED_FILTERS, listFilteredFiles, normalizeFilters, referencedPaths } from './analysis/unreferencedResources';
export type { TopicRenderInput, TopicRenderResult } from './editor/topicRender';
export type { RenderContext } from './render/renderer';
export type { MapEntry } from './render/mapTypeMap';
export type { FileReader } from './editor/refResolvers';
export type { XNode } from './analysis/mapXmlScan';
export type { Doctype } from './analysis/ditaClass';
export type { DitavalRule as DitavalRuleAtLine } from './analysis/ditaval';
export type { CheckId } from './analysis/checks/checkTypes';
export { exactCase, notingReader, utf16Reader } from './analysis/hostWrappers';
export type { ReadNotes } from './analysis/hostWrappers';
export { publicationDuplicateFilter } from './analysis/checks/publicationDuplicates';
export { assertDitaMaps } from './analysis/checkSet';
export type { ChosenFix } from './analysis/brokenRefs';
