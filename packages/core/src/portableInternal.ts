// The internal tier of @dita-viewer/core for hosts with no Node (packages/core/DESIGN.md 5.4, 5.5).
//
// The names that need no platform and that src/apiTiers.ts does not list as stable, plus the types of
// the internal tier. No Node built-in is imported anywhere below this file, and it installs no default
// runtime. NOTHING HERE IS COVERED BY THE SEMVER POLICY.
//
// The internal names that need a platform (the render caches, the resolvers) are not here: they exist on an
// engine, and asInternal(engine) exposes them.

export { asInternal } from './engine';
export type { InternalEngine } from './engine';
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
export { comparablePath } from './analysis/pathKey';
export { dedupeIssues } from './analysis/checks/mapChecks';
export { resolveStoredPath, toStoredPath } from './analysis/checks/storedPaths';
export { DEFAULT_ENABLED_CHECKS, normalizeEnabled } from './analysis/checks/checkTypes';
export { MAX_INDEXED_FILES, MAX_SCANNED_FILES, refTargetOf, toRenames } from './analysis/brokenRefs';
export { mayReferenceRenamed, stripBom } from './analysis/refRenameEdits';
export { computeUnreferencedFiles, hrefMatchesTarget, resolveLocalHrefPath } from './analysis/mapReferenceTools';
export { DEFAULT_UNREFERENCED_FILTERS, listFilteredFiles, normalizeFilters, referencedPaths } from './analysis/unreferencedResources';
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
export { resolveConkeyref } from './editor/conkeyref';
export { getKeyScopes, qualifiedNames, qualifiedNamesMulti, resolveKeyInScope, scopeKeyIndexKey } from './editor/keySpace';
export {
  DEFAULT_NOTE_LABELS,
  IMAGE_DIMENSIONS_CACHE_MAX,
  URL_SCHEME_RE,
  ZH_NOTE_LABELS,
  detectDraftCommentLabel,
  detectDraftCommentMetaLabels,
  detectIndexLabel,
  detectNoteLabels,
} from './editor/refResolvers';
export { TOPIC_RENDER_CACHE_MAX_BYTES, buildTitleMap, collectText } from './editor/topicRender';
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
  isExternalRef,
  stripSameDocumentFragmentPrefix,
} from './language/ditaLanguageUtils';
export { MAP_STANDARD_TAG_TO_BASETYPE } from './parser/mapTagMap';
export { lookupNamedEntity } from './parser/namedEntities';
export { STANDARD_TAG_TO_BASETYPE } from './parser/standardTagMap';
export { PROFILE_ATTRS, ditavalProfileAttrs, isValueExcluded, profileKey, profileValuesOf } from './profiling';
export { collectIndextermChips, findTopLevelIndextermsInSubtree } from './render/baseTypeMap';
export { computeKeyrefSpacing, needsSpace } from './render/cjkSpacing';
export { createBookRoleLabeler, renderMapDocument } from './render/mapTypeMap';
export { DEFAULT_REF_ERROR_TEXTS, fillRefErrorTemplate } from './render/refErrorTexts';
export { mergeProfilingAttrs, profilingChipsHtml, profilingKeysAttr } from './render/renderer';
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
