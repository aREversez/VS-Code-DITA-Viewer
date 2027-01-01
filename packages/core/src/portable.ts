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

export { MESSAGE_TEMPLATES, formatMessage } from './analysis/mapCheckMessages';
export { crawlMaps } from './analysis/mapCrawl';
export { analysisHostFromFileSystem } from './analysis/host';
export { buildReferenceGraph } from './analysis/referenceGraph';
export { runChecks } from './analysis/checks/mapChecks';
export { runCheckSet } from './analysis/checkSet';
export { conrefCycleIssues } from './analysis/checks/conrefCycles';
export { issueToDiagnostic } from './analysis/checks/issueToDiagnostic';
export { CHECK_IDS, CHECK_PRESETS, DEFAULT_COMPLETENESS_OPTIONS, ISSUE_CATEGORIES, optionsFromSettings, resolveCheckOptions } from './analysis/checks/checkTypes';
export { buildFileIndex, findBrokenRefs, parseGitmodules, proposeFixes } from './analysis/brokenRefs';
export { parseDitavalFilter, parseCheckDitaval } from './analysis/ditaval';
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
