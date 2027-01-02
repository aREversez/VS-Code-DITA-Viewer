// The whole public surface of @dita-viewer/core, with no side effects and no
// Node dependency. index.ts re-exports it and installs the Node platform;
// portable.ts and engine.ts build on it.
//
// Hosts (the Obsidian plugin, and in time the VS Code extension) render DITA
// through these exports only. The VS Code DITA Viewer depends on this package
// and holds no copies of ./parser, ./render and ./editor (see README), so they
// are edited here and released as a new version.

export { renderTopicXml } from './editor/topicRender';
export type { TopicXmlRenderInput, ParsedTopicResult } from './editor/topicRender';
export { resolveTopicXml } from './resolveTopic';
export type { ResolveTopicInput, ResolvedNode, ResolvedTopic, UnresolvedRef } from './resolveTopic';
export { getKeyDefs, createKeyScopeIndex } from './editor/keySpace';
export type { KeyContextStatus, KeyHrefDef, KeyScopeIndex, KeySpace } from './editor/keySpace';
export { decodeHrefPart } from './editor/refResolvers';
export { isPathInside, setReadRoots } from './pathContainment';
export { buildKeyMapForDocument, buildKeyMapFromMap, buildKeySpaceForDocument } from './keyMapForDocument';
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
// viewer's needs and may change in any release.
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
export { parseDitavalFilter, parseCheckDitaval } from './analysis/ditaval';
export type { DitavalFilter } from './analysis/ditaval';

// The reference crawler and the host it reads through (DESIGN.md 4.4, step 4).
// The crawl's MapEntry is CrawlMapEntry here: the root already exports the map renderer's MapEntry.
export { crawlMaps } from './analysis/mapCrawl';
export { makeCrawlTitleResolver } from './analysis/crawlTitles';
export { analysisHostFromFileSystem } from './analysis/host';
export type { AnalysisHost } from './analysis/host';
export { buildReferenceGraph } from './analysis/referenceGraph';
export type { GraphEdge, GraphFile, GraphVia, ReferenceGraph } from './analysis/referenceGraph';
export type {
  ClassIssue, ConkeyrefTarget, ConrefShape, ConrefTargetValue, ConrefUse, CrawlOptions, CrawlResult, DomainsIssue,
  EmptyProfilingValue, ExcludedElement, FileIssue, FileRoot, IdUse, IgnoredMaprefContent, KeyDef, KeyElementPath,
  KeyLinkWithoutTarget, KeyUse, LinkWithoutTarget, Location, LongdescRef, MapEntry as CrawlMapEntry, ProfilingConflict, ProfilingValueUse,
  RecursiveRef, RefKind, Reference, ReusableCandidate, SectionIssue, SubjectEnumeration, TableInfo, TopicId, UndefinedKey,
} from './analysis/mapCrawlTypes';

// The completeness checks over a crawl, and the adapter to the host-facing diagnostic
// (DESIGN.md 4.4, step 5). The checks' paths come from the host a CheckEnv carries; the
// settings-storage helpers that need real path arithmetic stayed in the extension.
export { runChecks } from './analysis/checks/mapChecks';
export { conrefCycleIssues } from './analysis/checks/conrefCycles';
export type { ConrefCycleServices } from './analysis/checks/conrefCycles';
export { issueToDiagnostic } from './analysis/checks/issueToDiagnostic';
export { CHECK_IDS, CHECK_PRESETS, DEFAULT_COMPLETENESS_OPTIONS, ISSUE_CATEGORIES, optionsFromSettings, resolveCheckOptions } from './analysis/checks/checkTypes';
export type { CheckConfig, CheckEnv, CheckFlag, CheckPreset, CompletenessOptions, Issue, IssueCategory, ProfilingPreferences } from './analysis/checks/checkTypes';

// The shared check run (one crawl per DITAVAL group, publication-scoped duplicates, one de-duplicated finding
// list) that the editor and the build tools orchestrate through, so the same configuration gives the same
// findings. The host wrappers it uses (exactCase, notingReader, utf16Reader) and the publication duplicate
// filter are internal; a host reaches them through the internal entry when it composes its own run.
export { runCheckSet } from './analysis/checkSet';
export type { CheckSetEnv, CheckSetMap, CheckSetRequest, CheckSetResult, CheckSetRun } from './analysis/checkSet';

// Broken-reference finding and fixing, reference-update edits for a rename, and the href
// matching behind "find maps referencing this file" (DESIGN.md 4.2, step 6a). Each takes
// the PathOps of the machine it works for, so a Windows flavour and a POSIX flavour both
// work wherever the code runs.
export { buildFileIndex, findBrokenRefs, parseGitmodules, proposeFixes } from './analysis/brokenRefs';
export type { BrokenRef, BrokenTarget, FileIndex, FixCandidate, FixKind, FixPlan, FixProposal, FolderMove, SourceFile } from './analysis/brokenRefs';
export { computeRefEdits } from './analysis/refRenameEdits';
export type { FileEdit, FileInput, RenameEntry } from './analysis/refRenameEdits';

// "Find Unreferenced Resources": the filters, the folder listing through the host's
// listDir, and the comparison with what a crawl of the chosen maps references (step 6b).
export { findUnreferencedResources } from './analysis/unreferencedResources';
export type { UnreferencedFilters, UnreferencedQuery, UnreferencedResult } from './analysis/unreferencedResources';
