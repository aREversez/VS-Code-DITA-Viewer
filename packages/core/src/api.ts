// The whole public surface of @dita-viewer/core, with no side effects and no
// Node dependency. index.ts re-exports it and installs the Node platform;
// portable.ts and engine.ts build on it.
//
// Hosts (the Obsidian plugin, and in time the VS Code extension) render DITA
// through these exports only. The VS Code DITA Viewer depends on this package
// and holds no copies of ./parser, ./render and ./editor (see README), so they
// are edited here and released as a new version.

import * as internal from './internalNames';
export { renderTopicXml } from './editor/topicRender';
export type { TopicXmlRenderInput, ParsedTopicResult } from './editor/topicRender';
export { getKeyDefs, createKeyScopeIndex } from './editor/keySpace';
export type { KeyContextStatus, KeyHrefDef, KeyScopeIndex, KeySpace } from './editor/keySpace';
export { decodeHrefPart } from './editor/refResolvers';
export { isPathInside, setReadRoots } from './pathContainment';
export { buildKeyMapForDocument, buildKeySpaceForDocument } from './keyMapForDocument';
export { complete } from './completion';
export { collectDiagnostics } from './diagnostics';
export type { DitaDiagnostic, DiagnosticSeverity, DiagnosticsInput } from './diagnostics';
export type { CompletionEnv, CompletionResult, Suggestion, SuggestionKind } from './completion';
export { collectReferenceableFiles, toRelativeHref } from './language/referenceableFiles';
export type { CollectOptions, ReadDir, WalkEntry } from './language/referenceableFiles';
export { IMAGE_EXT } from './completionData';
export { collectIds, splitRefFragment } from './language/ditaLanguageUtils';
export { collectRefEntries, offsetToLineCol } from './language/ditaLanguageUtils';
export type { RefEntry } from './language/ditaLanguageUtils';
export { renderMapXml } from './mapRender';
export type { MapXmlRenderInput } from './mapRender';
export { renderBookXml } from './bookRender';
export type { BookXmlRenderInput, BookXmlRenderResult } from './bookRender';
export { renderSiteXml } from './siteRender';
export type { SiteNavEntry, SiteXmlRenderInput, SiteXmlRenderResult } from './siteRender';
export { ditavalAction, ditavalFlagFor, isEmptyFilter, isExcluded, parseDitaval, profileGroups, profileValuesOfKeys, pruneExcluded } from './profiling';
export type { Ditaval, DitavalAction, DitavalFlag, DitavalRule, ProfileFilter, ProfileGroup, ProfileValues } from './profiling';
export { getMapTitleText } from './render/mapTypeMap';
// The parser and renderer entry points a host that renders by itself needs, and
// what they take and return. Everything the VS Code viewer imports from the
// copied modules is here, so it can depend on this package instead of copying.
export { parseDita, parseDitamap, preprocessEntities } from './parser/ditaParser';
export type { DitaDocument, DitaNode, SourceRange } from './parser/domTypes';
export { extractText, getDisplayNameInfo } from './render/mapTypeMap';
export type { DisplayNameOptions, ResolveKey, RoleLabelFormatter, RoleLabelInfo } from './render/mapTypeMap';
export type { KeyMapOptions } from './keyMapForDocument';
// The rest of what the VS Code viewer imports from the copied modules: the
// render cache, the file and key resolvers, the source overlay, the editor
// language helpers, and the helpers its tests call. Their shapes follow the
// viewer's needs and may change while the version is 0.x.
export type { RefErrorTexts } from './render/refErrorTexts';
export { collectMapSymbols, collectTopicSymbols } from './language/ditaLanguageUtils';
export type { DocSymbolSpec } from './language/ditaLanguageUtils';

export type { AnalysisWarning, WarningSink } from './warnings';

// Project-analysis foundations, moved from the extension (DESIGN.md 4.2, step 3a):
// the check messages, the tolerant XML scan, the @class helpers and the
// completeness check's DITAVAL reader. Generic names (walk, fill, msg ...) sit at
// the root until the Phase 3 tiering decides where they belong. Two names changed
// in the move because the root already had them for the render-time profiling:
// pruneExcluded is pruneExcludedXNodes, the DITAVAL reader is parseDitavalFilter and its rule type is DitavalRuleAtLine.
export { MESSAGE_TEMPLATES, formatMessage } from './analysis/mapCheckMessages';
export type { Msg, MsgCode } from './analysis/mapCheckMessages';
export type { ClassSide, ClassSyntaxProblem } from './analysis/ditaClass';
export type { DitavalFilter } from './analysis/ditaval';

// The reference crawler and the host it reads through (DESIGN.md 4.4, step 4).
// The crawl's MapEntry is CrawlMapEntry here: the root already exports the map renderer's MapEntry.
export { crawlMaps } from './analysis/mapCrawl';
export { analysisHostFromFileSystem } from './analysis/host';
export type { AnalysisHost } from './analysis/host';
export { buildReferenceGraph } from './analysis/referenceGraph';
export type { GraphEdge, GraphFile, GraphVia, ReferenceGraph } from './analysis/referenceGraph';
export type {
  ClassIssue, ConkeyrefTarget, ConrefShape, ConrefTargetValue, ConrefUse, CrawlOptions, CrawlResult, DomainsIssue,
  EmptyProfilingValue, ExcludedElement, FileIssue, FileRoot, IdUse, IgnoredMaprefContent, KeyDef, KeyElementPath,
  KeyLinkWithoutTarget, KeyUse, LinkWithoutTarget, Location, MapEntry as CrawlMapEntry, ProfilingConflict, ProfilingValueUse,
  RecursiveRef, RefKind, Reference, ReusableCandidate, SectionIssue, TableInfo, TopicId, UndefinedKey,
} from './analysis/mapCrawlTypes';

// The completeness checks over a crawl, and the adapter to the host-facing diagnostic
// (DESIGN.md 4.4, step 5). The checks' paths come from the host a CheckEnv carries; the
// settings-storage helpers that need real path arithmetic stayed in the extension.
export { runChecks } from './analysis/checks/mapChecks';
export { issueToDiagnostic } from './analysis/checks/issueToDiagnostic';
export { CHECK_IDS, DEFAULT_COMPLETENESS_OPTIONS, ISSUE_CATEGORIES, optionsFromSettings } from './analysis/checks/checkTypes';
export type { CheckEnv, CompletenessOptions, Issue, IssueCategory, ProfilingPreferences } from './analysis/checks/checkTypes';

// Broken-reference finding and fixing, reference-update edits for a rename, and the href
// matching behind "find maps referencing this file" (DESIGN.md 4.2, step 6a). Each takes
// the PathOps of the machine it works for, so a Windows flavour and a POSIX flavour both
// work wherever the code runs.
export { findBrokenRefs, proposeFixes } from './analysis/brokenRefs';
export type { BrokenRef, BrokenTarget, FileIndex, FixCandidate, FixKind, FixPlan, FixProposal, FolderMove, SourceFile } from './analysis/brokenRefs';
export { computeRefEdits } from './analysis/refRenameEdits';
export type { FileEdit, FileInput, RenameEntry } from './analysis/refRenameEdits';

// "Find Unreferenced Resources": the filters, the folder listing through the host's
// listDir, and the comparison with what a crawl of the chosen maps references (step 6b).
export { findUnreferencedResources } from './analysis/unreferencedResources';
export type { UnreferencedFilters, UnreferencedQuery, UnreferencedResult } from './analysis/unreferencedResources';

// Deprecated aliases (packages/core/DESIGN.md 5.5): every name the tiers (apiTiers.ts) do not list as stable
// stays exported from the root for one more release, as the same function or value as /internal exports.
// Moving the import is the whole fix. The generated declaration is `typeof internal.x`, so the signature is
// pinned in the report of /internal and, as a reachable declaration, in the root's.

/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const BASE_TYPE_RENDERERS = internal.BASE_TYPE_RENDERERS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_ENABLED_CHECKS = internal.DEFAULT_ENABLED_CHECKS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_NOTE_LABELS = internal.DEFAULT_NOTE_LABELS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_REF_ERROR_TEXTS = internal.DEFAULT_REF_ERROR_TEXTS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const DEFAULT_UNREFERENCED_FILTERS = internal.DEFAULT_UNREFERENCED_FILTERS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const HOST_TOKENS = internal.HOST_TOKENS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const IMAGE_DIMENSIONS_CACHE_MAX = internal.IMAGE_DIMENSIONS_CACHE_MAX;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const MAP_STANDARD_TAG_TO_BASETYPE = internal.MAP_STANDARD_TAG_TO_BASETYPE;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const MAX_INDEXED_FILES = internal.MAX_INDEXED_FILES;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const MAX_SCANNED_FILES = internal.MAX_SCANNED_FILES;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const PROFILE_ATTRS = internal.PROFILE_ATTRS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const PROFILING_ATTRS = internal.PROFILING_ATTRS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const STANDARD_TAG_TO_BASETYPE = internal.STANDARD_TAG_TO_BASETYPE;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const TOPICREF_TAGS = internal.TOPICREF_TAGS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const TOPIC_RENDER_CACHE_MAX_BYTES = internal.TOPIC_RENDER_CACHE_MAX_BYTES;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const URL_RE = internal.URL_RE;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const URL_SCHEME_RE = internal.URL_SCHEME_RE;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const ZH_NOTE_LABELS = internal.ZH_NOTE_LABELS;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const buildFileIndex = internal.buildFileIndex;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const buildKeySpace = internal.buildKeySpace;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const buildRenderContext = internal.buildRenderContext;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const buildTitleMap = internal.buildTitleMap;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const chainHas = internal.chainHas;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const classChain = internal.classChain;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const classElementTag = internal.classElementTag;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const classOf = internal.classOf;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const classPairTag = internal.classPairTag;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const classSyntaxProblem = internal.classSyntaxProblem;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const clearAllSourceOverlays = internal.clearAllSourceOverlays;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const clearImageDimensionsCache = internal.clearImageDimensionsCache;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const clearSourceOverlay = internal.clearSourceOverlay;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const clearTopicRenderCache = internal.clearTopicRenderCache;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectDitamapFilesUpward = internal.collectDitamapFilesUpward;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectDitamapRefs = internal.collectDitamapRefs;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectIndextermChips = internal.collectIndextermChips;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectMapEntries = internal.collectMapEntries;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectMapKeys = internal.collectMapKeys;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectText = internal.collectText;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const collectUnknownElements = internal.collectUnknownElements;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const comparablePath = internal.comparablePath;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const computeKeyrefSpacing = internal.computeKeyrefSpacing;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const computeUnreferencedFiles = internal.computeUnreferencedFiles;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const createBookRoleLabeler = internal.createBookRoleLabeler;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const declaresGrammar = internal.declaresGrammar;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const dedupeIssues = internal.dedupeIssues;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const defaultClassOf = internal.defaultClassOf;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const dependsOn = internal.dependsOn;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const detectDraftCommentLabel = internal.detectDraftCommentLabel;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const detectDraftCommentMetaLabels = internal.detectDraftCommentMetaLabels;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const detectIndexLabel = internal.detectIndexLabel;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const detectNoteLabels = internal.detectNoteLabels;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const ditavalProfileAttrs = internal.ditavalProfileAttrs;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const effectiveClassOf = internal.effectiveClassOf;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const expandDitamapRefs = internal.expandDitamapRefs;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const fill = internal.fill;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const fillRefErrorTemplate = internal.fillRefErrorTemplate;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findConrefTargetOffset = internal.findConrefTargetOffset;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findEnclosingKeydefKeys = internal.findEnclosingKeydefKeys;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findIdAttrAt = internal.findIdAttrAt;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findKeyDefinitionOffset = internal.findKeyDefinitionOffset;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findKeysAttrAt = internal.findKeysAttrAt;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findRefAttrAt = internal.findRefAttrAt;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findTopLevelIndextermsInSubtree = internal.findTopLevelIndextermsInSubtree;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const findUnclosedTag = internal.findUnclosedTag;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getAttributesForTag = internal.getAttributesForTag;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getAutoCloseTag = internal.getAutoCloseTag;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getCloseTagCompletion = internal.getCloseTagCompletion;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getCompletionContext = internal.getCompletionContext;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getKeyScopes = internal.getKeyScopes;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getMapRefName = internal.getMapRefName;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const getTopicScopeChains = internal.getTopicScopeChains;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const hasNavTitle = internal.hasNavTitle;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const hrefMatchesTarget = internal.hrefMatchesTarget;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isDitaDoctype = internal.isDitaDoctype;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isDitaHref = internal.isDitaHref;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isDitamapRef = internal.isDitamapRef;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isExternalRef = internal.isExternalRef;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isInsideAny = internal.isInsideAny;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isKeyContextAvailable = internal.isKeyContextAvailable;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isMapTag = internal.isMapTag;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isReadAllowed = internal.isReadAllowed;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const isValueExcluded = internal.isValueExcluded;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const keySourceMaps = internal.keySourceMaps;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const keyrefSyntax = internal.keyrefSyntax;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const listFilteredFiles = internal.listFilteredFiles;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const lookupNamedEntity = internal.lookupNamedEntity;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const makeConrefRangeResolver = internal.makeConrefRangeResolver;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const makeConrefResolver = internal.makeConrefResolver;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const makeFileCache = internal.makeFileCache;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const makeFileTitleResolver = internal.makeFileTitleResolver;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const makeIsInCurrentBook = internal.makeIsInCurrentBook;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const makeRefErrorResolver = internal.makeRefErrorResolver;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const mayReferenceRenamed = internal.mayReferenceRenamed;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const mergeProfilingAttrs = internal.mergeProfilingAttrs;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const msg = internal.msg;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const needsSpace = internal.needsSpace;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const normalizeEnabled = internal.normalizeEnabled;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const normalizeFilters = internal.normalizeFilters;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const noteSourceDependencies = internal.noteSourceDependencies;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const parseDitavalFilter = internal.parseDitavalFilter;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const parseDitavalRules = internal.parseDitavalRules;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const profileKey = internal.profileKey;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const profileValueOf = internal.profileValueOf;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const profileValuesOf = internal.profileValuesOf;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const profilingChipsHtml = internal.profilingChipsHtml;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const profilingKeysAttr = internal.profilingKeysAttr;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const pruneExcludedXNodes = internal.pruneExcludedXNodes;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const qualifiedNames = internal.qualifiedNames;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const qualifiedNamesMulti = internal.qualifiedNamesMulti;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const readDoctype = internal.readDoctype;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const readImageDimensions = internal.readImageDimensions;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const readSourceText = internal.readSourceText;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const refTargetOf = internal.refTargetOf;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const referencedPaths = internal.referencedPaths;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const renderDocument = internal.renderDocument;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const renderElement = internal.renderElement;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const renderMapDocument = internal.renderMapDocument;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const renderTopicCached = internal.renderTopicCached;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const renderTopicToHtml = internal.renderTopicToHtml;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const resolveConkeyref = internal.resolveConkeyref;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const resolveKeyInScope = internal.resolveKeyInScope;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const resolveLocalHrefPath = internal.resolveLocalHrefPath;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const resolveStoredPath = internal.resolveStoredPath;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const scanXml = internal.scanXml;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const scopeKeyIndexKey = internal.scopeKeyIndexKey;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const setSourceOverlay = internal.setSourceOverlay;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const setTopicRenderCacheBudgetForTesting = internal.setTopicRenderCacheBudgetForTesting;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const sideOfRoot = internal.sideOfRoot;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const sourceOverlaySize = internal.sourceOverlaySize;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const sourceStamp = internal.sourceStamp;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const stampFiles = internal.stampFiles;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const stripBom = internal.stripBom;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const stripSameDocumentFragmentPrefix = internal.stripSameDocumentFragmentPrefix;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const toRenames = internal.toRenames;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const toStoredPath = internal.toStoredPath;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const topicRenderCacheBytesHeld = internal.topicRenderCacheBytesHeld;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const topicRenderCacheSize = internal.topicRenderCacheSize;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const trackSourceReads = internal.trackSourceReads;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export const walk = internal.walk;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type CheckId = internal.CheckId;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type ChosenFix = internal.ChosenFix;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type DitavalRuleAtLine = internal.DitavalRuleAtLine;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type Doctype = internal.Doctype;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type FileReader = internal.FileReader;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type MapEntry = internal.MapEntry;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type RenderContext = internal.RenderContext;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type TopicRenderInput = internal.TopicRenderInput;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type TopicRenderResult = internal.TopicRenderResult;
/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */
export type XNode = internal.XNode;
