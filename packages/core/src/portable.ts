// Entry point for hosts that are not Node: a browser, a worker, an app over a
// virtual file system. No Node built-in is imported anywhere below this file.
//
// It exports what needs no platform at top level (parsing, profiling,
// completion, the language utilities, constants) and createEngine, which binds
// the rest (rendering, key spaces, diagnostics, reference resolution) to a
// Platform. Which name is which is src/exportKinds.ts.
//
// The Node entry installs a default runtime so the same names work at top
// level there; this entry installs none, so the runtime-dependent names exist
// only on an engine.

import * as internal from './portableInternal';
export { MESSAGE_TEMPLATES, formatMessage } from './analysis/mapCheckMessages';
export { crawlMaps } from './analysis/mapCrawl';
export { analysisHostFromFileSystem } from './analysis/host';
export { buildReferenceGraph } from './analysis/referenceGraph';
export { runChecks } from './analysis/checks/mapChecks';
export { issueToDiagnostic } from './analysis/checks/issueToDiagnostic';
export { CHECK_IDS, DEFAULT_COMPLETENESS_OPTIONS, ISSUE_CATEGORIES, optionsFromSettings } from './analysis/checks/checkTypes';
export { findBrokenRefs, proposeFixes } from './analysis/brokenRefs';
export { computeRefEdits } from './analysis/refRenameEdits';
export { findUnreferencedResources } from './analysis/unreferencedResources';
export { complete } from './completion';
export { IMAGE_EXT } from './completionData';
export { createKeyScopeIndex, getKeyDefs } from './editor/keySpace';
export { decodeHrefPart } from './editor/refResolvers';
export { collectIds, collectMapSymbols, collectRefEntries, collectTopicSymbols, offsetToLineCol, splitRefFragment } from './language/ditaLanguageUtils';
export { parseDita, parseDitamap, preprocessEntities } from './parser/ditaParser';
export { ditavalAction, ditavalFlagFor, isEmptyFilter, isExcluded, parseDitaval, profileGroups, profileValuesOfKeys, pruneExcluded } from './profiling';
export { extractText, getDisplayNameInfo, getMapTitleText } from './render/mapTypeMap';

export type * from './api';
export type { FileStat, FileSystem, PathOps, Platform } from './platform';
export type { Engine, EngineFunctions } from './engine';
export type { MemoryFileContent, MemoryFileSystem } from './memoryFileSystem';
export { createEngine } from './engine';
export { createMemoryFileSystem } from './memoryFileSystem';
export { posixPath } from './posixPath';

// Deprecated aliases (5.5): the internal names that need no platform stay on /portable for one more release, as
// the same functions and values that /portable/internal exports. The types come through `export type * from './api'`.

/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_ENABLED_CHECKS = internal.DEFAULT_ENABLED_CHECKS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_NOTE_LABELS = internal.DEFAULT_NOTE_LABELS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_REF_ERROR_TEXTS = internal.DEFAULT_REF_ERROR_TEXTS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_UNREFERENCED_FILTERS = internal.DEFAULT_UNREFERENCED_FILTERS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const HOST_TOKENS = internal.HOST_TOKENS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const IMAGE_DIMENSIONS_CACHE_MAX = internal.IMAGE_DIMENSIONS_CACHE_MAX;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const MAP_STANDARD_TAG_TO_BASETYPE = internal.MAP_STANDARD_TAG_TO_BASETYPE;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const MAX_INDEXED_FILES = internal.MAX_INDEXED_FILES;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const MAX_SCANNED_FILES = internal.MAX_SCANNED_FILES;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const PROFILE_ATTRS = internal.PROFILE_ATTRS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const PROFILING_ATTRS = internal.PROFILING_ATTRS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const STANDARD_TAG_TO_BASETYPE = internal.STANDARD_TAG_TO_BASETYPE;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const TOPICREF_TAGS = internal.TOPICREF_TAGS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const TOPIC_RENDER_CACHE_MAX_BYTES = internal.TOPIC_RENDER_CACHE_MAX_BYTES;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const URL_RE = internal.URL_RE;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const URL_SCHEME_RE = internal.URL_SCHEME_RE;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const ZH_NOTE_LABELS = internal.ZH_NOTE_LABELS;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const buildFileIndex = internal.buildFileIndex;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const buildTitleMap = internal.buildTitleMap;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const chainHas = internal.chainHas;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const classChain = internal.classChain;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const classElementTag = internal.classElementTag;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const classOf = internal.classOf;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const classPairTag = internal.classPairTag;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const classSyntaxProblem = internal.classSyntaxProblem;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const collectIndextermChips = internal.collectIndextermChips;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const collectText = internal.collectText;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const collectUnknownElements = internal.collectUnknownElements;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const comparablePath = internal.comparablePath;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const computeKeyrefSpacing = internal.computeKeyrefSpacing;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const computeUnreferencedFiles = internal.computeUnreferencedFiles;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const createBookRoleLabeler = internal.createBookRoleLabeler;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const declaresGrammar = internal.declaresGrammar;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const dedupeIssues = internal.dedupeIssues;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const defaultClassOf = internal.defaultClassOf;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const detectDraftCommentLabel = internal.detectDraftCommentLabel;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const detectDraftCommentMetaLabels = internal.detectDraftCommentMetaLabels;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const detectIndexLabel = internal.detectIndexLabel;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const detectNoteLabels = internal.detectNoteLabels;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const ditavalProfileAttrs = internal.ditavalProfileAttrs;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const effectiveClassOf = internal.effectiveClassOf;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const fill = internal.fill;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const fillRefErrorTemplate = internal.fillRefErrorTemplate;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findConrefTargetOffset = internal.findConrefTargetOffset;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findEnclosingKeydefKeys = internal.findEnclosingKeydefKeys;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findIdAttrAt = internal.findIdAttrAt;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findKeyDefinitionOffset = internal.findKeyDefinitionOffset;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findKeysAttrAt = internal.findKeysAttrAt;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findRefAttrAt = internal.findRefAttrAt;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findTopLevelIndextermsInSubtree = internal.findTopLevelIndextermsInSubtree;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const findUnclosedTag = internal.findUnclosedTag;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const getAttributesForTag = internal.getAttributesForTag;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const getAutoCloseTag = internal.getAutoCloseTag;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const getCloseTagCompletion = internal.getCloseTagCompletion;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const getCompletionContext = internal.getCompletionContext;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const getKeyScopes = internal.getKeyScopes;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const getMapRefName = internal.getMapRefName;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const hasNavTitle = internal.hasNavTitle;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const hrefMatchesTarget = internal.hrefMatchesTarget;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const isDitaDoctype = internal.isDitaDoctype;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const isDitaHref = internal.isDitaHref;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const isExternalRef = internal.isExternalRef;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const isMapTag = internal.isMapTag;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const isValueExcluded = internal.isValueExcluded;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const keyrefSyntax = internal.keyrefSyntax;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const listFilteredFiles = internal.listFilteredFiles;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const lookupNamedEntity = internal.lookupNamedEntity;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const mayReferenceRenamed = internal.mayReferenceRenamed;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const mergeProfilingAttrs = internal.mergeProfilingAttrs;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const msg = internal.msg;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const needsSpace = internal.needsSpace;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const normalizeEnabled = internal.normalizeEnabled;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const normalizeFilters = internal.normalizeFilters;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const parseDitavalFilter = internal.parseDitavalFilter;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const parseDitavalRules = internal.parseDitavalRules;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const profileKey = internal.profileKey;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const profileValueOf = internal.profileValueOf;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const profileValuesOf = internal.profileValuesOf;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const profilingChipsHtml = internal.profilingChipsHtml;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const profilingKeysAttr = internal.profilingKeysAttr;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const pruneExcludedXNodes = internal.pruneExcludedXNodes;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const qualifiedNames = internal.qualifiedNames;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const qualifiedNamesMulti = internal.qualifiedNamesMulti;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const readDoctype = internal.readDoctype;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const refTargetOf = internal.refTargetOf;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const referencedPaths = internal.referencedPaths;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const renderMapDocument = internal.renderMapDocument;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const resolveConkeyref = internal.resolveConkeyref;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const resolveKeyInScope = internal.resolveKeyInScope;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const resolveLocalHrefPath = internal.resolveLocalHrefPath;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const resolveStoredPath = internal.resolveStoredPath;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const scanXml = internal.scanXml;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const scopeKeyIndexKey = internal.scopeKeyIndexKey;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const sideOfRoot = internal.sideOfRoot;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const stripBom = internal.stripBom;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const stripSameDocumentFragmentPrefix = internal.stripSameDocumentFragmentPrefix;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const toRenames = internal.toRenames;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const toStoredPath = internal.toStoredPath;
/** @deprecated Import from '@dita-viewer/core/portable/internal'. It leaves this entry in 0.7.0. */
export const walk = internal.walk;
