// "Validate and Check for Completeness" (ditaViewer.validateMapCompleteness).
//
// Native VS Code UI: one multi-select quick pick lists the checks (Oxygen's
// option set, grouped, with the last choice checked; Enter runs it), a
// notification shows progress with a cancel button, and the findings go to
// the Problems panel (the category is shown beside each one) with a summary
// notification that opens it. Which checks are on and which DITAVAL files apply are ordinary settings
// (dita-viewer.completenessCheck.*), so a team can share them in
// .vscode/settings.json. The checks themselves are pure and live in core
// (analysis/mapCrawl.ts / analysis/checks/), reached through the AnalysisHost.

import * as vscode from 'vscode';
import { basename, dirname } from 'path';
import {
  CHECK_IDS,
  CheckConfig,
  CheckFlag,
  Issue,
  IssueCategory,
  ProfilingPreferences,
} from '@dita-viewer/core';
import {
  CheckId,
  DEFAULT_ENABLED_CHECKS,
  normalizeEnabled,
  resolveStoredPath,
  toStoredPath,
} from '@dita-viewer/core/internal';
import { nodePlatform } from '@dita-viewer/core/node';
import { Msg, MsgCode, formatMessage } from '@dita-viewer/core';
import { resolveCheckRoot, runCompletenessSet } from './completenessRunner';
import { DitaCheckConfig, ditavalForMap, findConfigFile, loadConfig } from './ditaCheckConfig';
import {
  MapCheckDeps,
  activeMapPath,
  browseFiles,
  makeHost,
  mapFromArg,
  updateSetting,
} from './mapCheckShared';

const VALIDATE_CMD = 'ditaViewer.validateMapCompleteness';
const SETTINGS = 'dita-viewer.completenessCheck';

// ── Localization of finding text ────────────────────────────────────────
// One literal vscode.l10n.t(...) per template: scripts/check-l10n.cjs finds
// catalog entries by scanning for literal calls, and a test asserts every
// template in mapCheckMessages.ts appears here.

export function localizeMsg(m: Msg): string {
  const a = m.args;
  const c: MsgCode = m.code;
  switch (c) {
    case 'ref.missingTopic': return vscode.l10n.t('Referenced topic not found: {0}', ...a);
    case 'ref.missingMap': return vscode.l10n.t('Referenced map not found: {0}', ...a);
    case 'ref.missingConref': return vscode.l10n.t('Referenced conref target not found: {0}', ...a);
    case 'ref.missingConkeyref': return vscode.l10n.t('Referenced conkeyref target not found: {0}', ...a);
    case 'ref.missingResource': return vscode.l10n.t('Referenced resource not found: {0}', ...a);
    case 'ref.remoteUnreachable': return vscode.l10n.t('Remote resource could not be reached: {0}', ...a);
    case 'ref.outsideFolder': return vscode.l10n.t('Reference points outside the map folder: {0}', ...a);
    case 'ref.linkNotInMap': return vscode.l10n.t('Link target is not referenced in any map: {0}', ...a);
    case 'ref.linkFiltered': return vscode.l10n.t('Link target is removed from the maps by the profiling filters: {0}', ...a);
    case 'ref.multiple': return vscode.l10n.t('Topic referenced more than once ({1} times): {0}', ...a);
    case 'ref.invalidTopicId': return vscode.l10n.t('Referenced topic id "{0}" not found', ...a);
    case 'ref.filteredTarget': return vscode.l10n.t('Referenced ID path "{0}" is located in content excluded by the profiling filters', ...a);
    case 'ref.filteredByConref': return vscode.l10n.t('Referenced ID path "{0}" is located in content a content reference replaces', ...a);
    case 'conref.missingId': return vscode.l10n.t('Content reference has no "#id" part: {0}', ...a);
    case 'conref.endNoStart': return vscode.l10n.t('conrefend is used without conref: {0}', ...a);
    case 'conref.endOtherFile': return vscode.l10n.t('conrefend "{0}" points to a different file than conref "{1}"', ...a);
    case 'conref.siblings': return vscode.l10n.t('conref and conrefend do not refer to sibling elements: {0} → {1}', ...a);
    case 'conref.order': return vscode.l10n.t('The conref target must come before the conrefend target: {0} → {1}', ...a);
    case 'conref.targetValue': return vscode.l10n.t('Element <{0}> has no conref or conkeyref but @{1} is "{2}"', ...a);
    case 'id.badReference': return vscode.l10n.t('Bad ID reference (trailing slash): {0}', ...a);
    case 'id.pathNotFound': return vscode.l10n.t('Referenced ID path "{0}" not found', ...a);
    case 'topicref.element': return vscode.l10n.t('Topic reference names an element id, not a topic id: {0}', ...a);
    case 'key.linkNoTarget': return vscode.l10n.t('Key "{0}" defines no target, so the reference will not appear as a link: {1}', ...a);
    case 'link.noTarget': return vscode.l10n.t('<{0}> has neither @href nor @keyref', ...a);
    case 'link.resourceOnly': return vscode.l10n.t('Topic "{0}" is published only as resource-only; the cross-reference will break', ...a);
    case 'ref.winSeparators': return vscode.l10n.t('Reference uses backslashes instead of forward slashes: {0}', ...a);
    case 'ref.absolute': return vscode.l10n.t('Reference is an absolute path; DITA references should be relative to the map', ...a);
    case 'ref.doubleSlash': return vscode.l10n.t('Reference contains a doubled path separator ("//"): {0}', ...a);
    case 'ref.trailingSlash': return vscode.l10n.t('Reference ends with a slash: {0}', ...a);
    case 'ref.unencoded': return vscode.l10n.t('Reference contains characters that must be percent-encoded: {0}', ...a);
    case 'ref.wrongCase': return vscode.l10n.t('File name capitalization does not match the file on disk ("{1}"): {0}', ...a);
    case 'ref.folder': return vscode.l10n.t('Reference points to a folder, not a file: {0}', ...a);
    case 'ref.recursiveMap': return vscode.l10n.t('Map reference closes a cycle; this map is already being processed: {0}', ...a);
    case 'ref.conrefCycle': return vscode.l10n.t('Content reference closes a cycle: {0}', ...a);
    case 'key.invalidSlash': return vscode.l10n.t('Key reference has more than one "/" (expected key/element): {0}', ...a);
    case 'key.invalidWhitespace': return vscode.l10n.t('Key reference contains whitespace: {0}', ...a);
    case 'id.invalid': return vscode.l10n.t('ID "{0}" is not a valid DITA ID (XML NCName)', ...a);
    case 'id.invalidToken': return vscode.l10n.t('ID "{0}" is not a valid DITA ID (XML name token)', ...a);
    case 'ref.noFormat': return vscode.l10n.t('Reference to a non-DITA resource has no @format: {0}', ...a);
    case 'ref.extNoFormat': return vscode.l10n.t('External reference has no @format: {0}', ...a);
    case 'ref.resAsDita': return vscode.l10n.t('Non-DITA resource is referenced as a DITA topic: {0}', ...a);
    case 'ref.resAsMap': return vscode.l10n.t('Non-DITA resource is referenced as a DITA map: {0}', ...a);
    case 'ref.notDitaDoc': return vscode.l10n.t('Reference claims DITA content, but the target is not a DITA document: {0}', ...a);
    case 'ref.ditaParse': return vscode.l10n.t('Problem parsing "{0}" as DITA content: {1}', ...a);
    case 'ref.typeMismatch': return vscode.l10n.t('Reference is made with @type "{0}" to a DITA resource with class "{1}"', ...a);
    case 'ref.typeTooGeneral': return vscode.l10n.t('Reference is made with @type "{0}" to a DITA resource with a more specific type class "{1}"', ...a);
    case 'ref.mapFormat': return vscode.l10n.t('Map reference is not declared as format="ditamap": {0}', ...a);
    case 'ref.topicFormat': return vscode.l10n.t('Topic is referenced with format="{1}": {0}', ...a);
    case 'ref.topicAsMap': return vscode.l10n.t('Topic is referenced with format="ditamap": {0}', ...a);
    case 'ref.needsExternalScope': return vscode.l10n.t('Reference to a URL must declare scope="external": {0}', ...a);
    case 'ref.maprefContent': return vscode.l10n.t('Content inside a map reference is ignored', ...a);
    case 'nav.topichead': return vscode.l10n.t('Topichead has no navigation title', ...a);
    case 'nav.topicref': return vscode.l10n.t('External reference has no navigation title: {0}', ...a);
    case 'id.duplicate': return vscode.l10n.t('Duplicate topic id "{0}" ({1} topics share it)', ...a);
    case 'id.duplicateElement': return vscode.l10n.t('Duplicate element id "{0}" in the same topic', ...a);
    case 'key.duplicate': return vscode.l10n.t('Duplicate key definition "{0}" ({1} definitions in this key scope)', ...a);
    case 'key.undefined': return vscode.l10n.t('Key reference "{0}" does not match any key definition', ...a);
    case 'key.unreferenced': return vscode.l10n.t('Key "{0}" is defined but never referenced', ...a);
    case 'reuse.unreferenced': return vscode.l10n.t('Reusable element <{0} id="{1}"> is never referenced by a conref or conkeyref', ...a);
    case 'prof.conflict': return vscode.l10n.t('@{0}="{1}" on <{2}> shares no value with the enclosing "{3}"; the content is overshadowed in profiled output', ...a);
    case 'prof.notConfigured': return vscode.l10n.t('No profiling preferences are configured (dita-viewer.completenessCheck.profilingAttributes)', ...a);
    case 'prof.attrUndefined': return vscode.l10n.t('Profiling attribute @{0} on <{1}> is not defined in the profiling preferences', ...a);
    case 'prof.valueUndefined': return vscode.l10n.t('@{0} value "{1}" is not defined in the profiling preferences', ...a);
    case 'prof.singleValue': return vscode.l10n.t('@{0} is single-value but has {1} values ("{2}")', ...a);
    case 'prof.schemeRejected': return vscode.l10n.t('@{0} value "{1}" is not one the subject scheme allows (allowed: {2})', ...a);
    case 'prof.schemeRejectedAll': return vscode.l10n.t('The subject scheme allows no value for @{0}', ...a);
    case 'prof.emptyValue': return vscode.l10n.t('Profiling attribute @{0} on <{1}> has an empty value', ...a);
    case 'ditaval.duplicateCondition': return vscode.l10n.t('Duplicate condition in the filter file for "{0}"; only the first encountered condition is used', ...a);
    case 'class.notSpecified': return vscode.l10n.t('Class attribute not specified on <{0}>; no DTD gives it a class', ...a);
    case 'class.empty': return vscode.l10n.t('Empty @class value on <{0}>', ...a);
    case 'class.noMarker': return vscode.l10n.t('@class value on <{0}> must start with "-" or "+"', ...a);
    case 'class.noTrailingSpace': return vscode.l10n.t('@class value on <{0}> must end with a space', ...a);
    case 'domains.missing': return vscode.l10n.t('The @domains attribute on <{0}> is empty, so the document claims no domain', ...a);
    case 'conref.classGeneralization': return vscode.l10n.t('The source element with class value "{0}" is not a generalization of the target element with class value "{1}"', ...a);
    case 'section.titleFirst': return vscode.l10n.t('Title must be the first element in a section', ...a);
    case 'section.titleDuplicate': return vscode.l10n.t('Section must have only one title', ...a);
    case 'val.unreadable': return vscode.l10n.t('File could not be read', ...a);
    case 'val.xml': return vscode.l10n.t('XML error: {0}', ...a);
    case 'val.notMap': return vscode.l10n.t('Root element <{0}> is not a DITA map', ...a);
    case 'val.notTopic': return vscode.l10n.t('Root element <{0}> is not a DITA topic', ...a);
    case 'val.noId': return vscode.l10n.t('Topic <{0}> has no id attribute', ...a);
    case 'val.noTitle': return vscode.l10n.t('Topic <{0}> has no <title>', ...a);
    case 'file.notUtf8': return vscode.l10n.t('File is not valid UTF-8 (a GBK or UTF-16 file, perhaps), so the other dita tools neither read its text nor rewrite it', ...a);
    case 'tbl.cals.colsInvalid': return vscode.l10n.t('CALS table: @cols "{0}" is not a valid column count', ...a);
    case 'tbl.cals.attrNotNumeric': return vscode.l10n.t('CALS table: @{0} "{1}" is not numeric', ...a);
    case 'tbl.cals.colspecNotNumeric': return vscode.l10n.t('CALS table: <colspec> @{0} "{1}" is not numeric', ...a);
    case 'tbl.cals.colspecCount': return vscode.l10n.t('CALS table: {0} <colspec> element(s) but @cols is {1}', ...a);
    case 'tbl.cals.badName': return vscode.l10n.t('CALS table: @{1} "{0}" does not match any <colspec> colname', ...a);
    case 'tbl.cals.nameOrder': return vscode.l10n.t('CALS table: @nameend "{1}" comes before @namest "{0}"', ...a);
    case 'tbl.cals.overlap': return vscode.l10n.t('CALS table: row {0}: entry overlaps a cell spanning down from a previous row (column {1})', ...a);
    case 'tbl.cals.morerows': return vscode.l10n.t('CALS table: row {0}: @morerows="{1}" spans past the last row ({2} row(s) remain)', ...a);
    case 'tbl.cals.rowWidth': return vscode.l10n.t('CALS table: row {0} has {1} column(s) of cells; the table has {2}', ...a);
    case 'tbl.cals.colsMismatch': return vscode.l10n.t('CALS table: @cols is {0} but the table structure has {1} column(s)', ...a);
    case 'tbl.simple.short': return vscode.l10n.t('Simple table: row {0} has {1} cell(s); expected {2}', ...a);
    case 'tbl.simple.long': return vscode.l10n.t('Simple table: row {0} has {1} cell(s); the header row has {2}', ...a);
    default: return formatMessage(m);
  }
}

let diagnostics: vscode.DiagnosticCollection | undefined;

function readProfilingPreferences(): ProfilingPreferences {
  const cfg = vscode.workspace.getConfiguration('dita-viewer.completenessCheck');
  const attrs = cfg.get<Record<string, string[]>>('profilingAttributes') ?? {};
  const single = cfg.get<string[]>('singleValueProfilingAttributes') ?? [];
  return { attributes: attrs, singleValue: single };
}

async function checkRemote(url: string): Promise<boolean> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      let res = await fetch(url, { method: 'HEAD', signal: ctl.signal, redirect: 'follow' });
      if (res.status === 405 || res.status === 501) res = await fetch(url, { method: 'GET', signal: ctl.signal, redirect: 'follow' });
      return res.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

function categoryLabel(c: IssueCategory): string {
  switch (c) {
    case 'validation': return vscode.l10n.t('Validation');
    case 'missing-reference': return vscode.l10n.t('Missing topics and maps');
    case 'invalid-ref-topic-id': return vscode.l10n.t('References to a missing topic id');
    case 'undefined-key': return vscode.l10n.t('Undefined key references');
    case 'missing-resource': return vscode.l10n.t('Missing resources');
    case 'remote-resource': return vscode.l10n.t('Unreachable remote resources');
    case 'outside-folder': return vscode.l10n.t('References outside the map folder');
    case 'reference-syntax': return vscode.l10n.t('Reference syntax');
    case 'incorrect-case-reference': return vscode.l10n.t('Incorrect file name capitalization');
    case 'folder-reference': return vscode.l10n.t('References to folders');
    case 'recursive-reference': return vscode.l10n.t('Recursive map references');
    case 'conref-cycle': return vscode.l10n.t('Content reference cycles');
    case 'invalid-key-syntax': return vscode.l10n.t('Invalid key reference syntax');
    case 'invalid-id-syntax': return vscode.l10n.t('Invalid ID syntax');
    case 'format-missing': return vscode.l10n.t('References missing @format');
    case 'format-mismatch': return vscode.l10n.t('Mismatched @format');
    case 'external-reference': return vscode.l10n.t('External references');
    case 'ignored-mapref-content': return vscode.l10n.t('Content ignored inside map references');
    case 'missing-navtitle': return vscode.l10n.t('Missing navigation titles');
    case 'unreferenced-link': return vscode.l10n.t('Links to topics not referenced in maps');
    case 'multiple-reference': return vscode.l10n.t('Multiple references to the same topic');
    case 'duplicate-id': return vscode.l10n.t('Duplicate topic IDs');
    case 'duplicate-key': return vscode.l10n.t('Duplicate key definitions');
    case 'unreferenced-key': return vscode.l10n.t('Unreferenced key definitions');
    case 'unreferenced-reusable': return vscode.l10n.t('Unreferenced reusable elements');
    case 'table-layout': return vscode.l10n.t('Table layout problems');
    case 'profiling-conflict': return vscode.l10n.t('Profiling attribute conflicts');
    case 'profiling-preference': return vscode.l10n.t('Profiling preferences conflicts');
    case 'invalid-conref-form': return vscode.l10n.t('Invalid content reference forms');
    case 'invalid-id-reference': return vscode.l10n.t('References to a missing element id');
    case 'topicref-to-element': return vscode.l10n.t('Topic references to element ids');
    case 'link-key-without-target': return vscode.l10n.t('Links through keys without a target');
    case 'link-no-target': return vscode.l10n.t('Links without a target');
    case 'resource-only-target': return vscode.l10n.t('Cross references to resource-only topics');
    case 'duplicate-element-id': return vscode.l10n.t('Duplicate element ids');
    case 'empty-profiling-value': return vscode.l10n.t('Empty profiling attribute values');
    case 'filtered-reference': return vscode.l10n.t('References into filtered content');
    case 'duplicate-filter-condition': return vscode.l10n.t('Duplicate conditions in filter files');
    case 'subject-scheme-violation': return vscode.l10n.t('Values the subject scheme rejects');
    case 'class-format': return vscode.l10n.t('Invalid @class values');
    case 'domains-format': return vscode.l10n.t('Invalid @domains values');
    case 'conref-class': return vscode.l10n.t('Content references between incompatible classes');
    case 'type-class-mismatch': return vscode.l10n.t('@type that contradicts the target class');
    case 'type-class-specific': return vscode.l10n.t('@type that is too general for the target');
    case 'section-title-order': return vscode.l10n.t('Section titles that are not first');
    case 'section-title-duplicate': return vscode.l10n.t('Sections with more than one title');
    case 'dita-parse': return vscode.l10n.t('References to DITA content that does not parse');
    case 'non-utf8-file': return vscode.l10n.t('Files that are not UTF-8');
  }
}

function toSeverity(s: Issue['severity']): vscode.DiagnosticSeverity {
  return s === 'error' ? vscode.DiagnosticSeverity.Error : s === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
}

function publishDiagnostics(issues: Issue[]): void {
  diagnostics ??= vscode.languages.createDiagnosticCollection('dita-viewer-completeness');
  diagnostics.clear();
  const byFile = new Map<string, vscode.Diagnostic[]>();
  for (const i of issues) {
    const line = Math.max(0, i.line - 1);
    const d = new vscode.Diagnostic(new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER), localizeMsg(i.msg), toSeverity(i.severity));
    d.source = vscode.l10n.t('DITA Completeness Check');
    d.code = categoryLabel(i.category);
    if (i.related?.length) {
      d.relatedInformation = i.related.map(
        (r) => new vscode.DiagnosticRelatedInformation(new vscode.Location(vscode.Uri.file(r.file), new vscode.Position(Math.max(0, r.line - 1), 0)), vscode.l10n.t('First occurrence')),
      );
    }
    const list = byFile.get(i.file);
    if (list) list.push(d);
    else byFile.set(i.file, [d]);
  }
  for (const [file, list] of byFile) diagnostics.set(vscode.Uri.file(file), list);
}

export async function runCompleteness(
  map: string,
  config: CheckConfig,
  ditavalFiles: readonly string[],
  token?: vscode.CancellationToken,
): Promise<Issue[]> {
  return runCompletenessSet({
    map,
    config,
    ditavalFiles,
    host: makeHost(token),
    root: readRoot(map),
    checkRemote,
  });
}


// -- Settings ---------------------------------------------------------------

function readEnabled(): string[] {
  const v = vscode.workspace.getConfiguration(SETTINGS).get<string[]>('enabledChecks');
  return Array.isArray(v) ? v : DEFAULT_ENABLED_CHECKS;
}

function readDitavalFiles(mapDir: string): string[] {
  const v = vscode.workspace.getConfiguration(SETTINGS).get<string[]>('ditavalFiles');
  return (Array.isArray(v) ? v : []).map((s) => resolveStoredPath(nodePlatform.path, mapDir, s));
}

function readUseConfigDitaval(): boolean {
  return vscode.workspace.getConfiguration(SETTINGS).get<boolean>('useConfigDitaval') !== false;
}

/**
 * The explicit project root for the case comparison, when the setting names one; else undefined and the
 * runner uses the map's folder. The editor does not refuse reads outside the root — that boundary is the
 * build tools' policy (CHECK-PARITY.md).
 */
function readRoot(map: string): string | undefined {
  // Resource-scoped: in a multi-root workspace each folder names its own root.
  return resolveCheckRoot(map, vscode.workspace.getConfiguration(SETTINGS, vscode.Uri.file(map)).get<string>('root'));
}

/** The dita-check.json that covers `dir`, not looking above its workspace folder. Throws when it is malformed. */
function projectConfig(dir: string): DitaCheckConfig | undefined {
  const file = findConfigFile(dir, vscode.workspace.getWorkspaceFolder(vscode.Uri.file(dir))?.uri.fsPath);
  return file === undefined ? undefined : loadConfig(file);
}

/**
 * The DITAVAL CI applies to this map, when no files were chosen in the editor. A config that is there and
 * cannot be read fails the run: an unfiltered result in its place would not be the project's.
 */
function configDitaval(map: string): string | undefined {
  const config = projectConfig(dirname(map));
  return config && ditavalForMap(config, map, nodePlatform.path.caseSensitive);
}

/** With no map in hand, the maps the project's dita-check.json lists. */
async function pickConfiguredMap(): Promise<string | undefined> {
  const maps = (vscode.workspace.workspaceFolders ?? []).flatMap((f) => projectConfig(f.uri.fsPath)?.maps ?? []);
  const unique = [...new Set(maps.map((m) => m.map))];
  if (unique.length <= 1) return unique[0];
  const pick = await vscode.window.showQuickPick(
    unique.map((map) => ({ label: basename(map), description: dirname(map), map })),
    { placeHolder: vscode.l10n.t('Choose a map listed in dita-check.json') },
  );
  return pick?.map;
}

// -- The check picker ---------------------------------------------------------

type CheckItemId = CheckId | 'useConfigDitaval';

interface CheckItem extends vscode.QuickPickItem {
  id?: CheckItemId;
}

function checkItems(picked: Set<string>, useConfigDitaval: boolean): CheckItem[] {
  const it = (id: CheckItemId, label: string, description?: string): CheckItem => ({
    id,
    label,
    description,
    picked: id === 'useConfigDitaval' ? useConfigDitaval : picked.has(id),
  });
  const sep = (label: string): CheckItem => ({ label, kind: vscode.QuickPickItemKind.Separator });
  return [
    sep(vscode.l10n.t('Files and resources')),
    it('batchValidate', vscode.l10n.t('Validate referenced DITA files'), vscode.l10n.t('XML errors; id syntax, title and root element')),
    it('checkNonDita', vscode.l10n.t('Check references and linked files'), vscode.l10n.t('existence, spelling, @format and @scope')),
    it('includeRemote', vscode.l10n.t('Also check remote (http/https) resources'), vscode.l10n.t('needs the check above')),
    it('useDitaval', vscode.l10n.t('Filter with DITAVAL files'), vscode.l10n.t('choose files after accepting')),
    it('useConfigDitaval', vscode.l10n.t('Use dita-check.json\'s DITAVAL when no files are chosen'), vscode.l10n.t('off: run unfiltered')),
    sep(vscode.l10n.t('References')),
    it('reportOutsideMapFolder', vscode.l10n.t('References to resources outside the map folder')),
    it('reportUnreferencedLinks', vscode.l10n.t('Links to topics not referenced in any map')),
    it('reportMultipleRefs', vscode.l10n.t('Multiple references to the same topic'), vscode.l10n.t('a unique copy-to counts as a different topic')),
    sep(vscode.l10n.t('IDs and keys')),
    it('checkDuplicateTopicIds', vscode.l10n.t('Duplicate topic IDs within the map')),
    it('reportDuplicateKeys', vscode.l10n.t('Duplicate key definitions')),
    it('reportUnreferencedKeys', vscode.l10n.t('Unreferenced key definitions')),
    it('reportUnreferencedReusable', vscode.l10n.t('Unreferenced reusable elements'), vscode.l10n.t('ids in resource-only topics that no conref uses')),
    sep(vscode.l10n.t('Content')),
    it('reportTableProblems', vscode.l10n.t('Table layout problems')),
    it('identifyProfilingConflicts', vscode.l10n.t('Conflicts in profiling attribute values')),
    it('reportProfilingPreferences', vscode.l10n.t('Attributes and values that conflict with profiling preferences'), vscode.l10n.t('uses the profiling settings')),
  ];
}

type PickResult = { picked: CheckItemId[]; map: string } | undefined;

function pickChecks(map: string): Promise<PickResult> {
  return new Promise((resolve) => {
    let currentMap = map;
    const qp = vscode.window.createQuickPick<CheckItem>();
    qp.canSelectMany = true;
    qp.ignoreFocusOut = true;
    qp.matchOnDescription = true;
    const setTitle = () => (qp.title = vscode.l10n.t('Validate and Check for Completeness — {0}', basename(currentMap)));
    setTitle();
    qp.placeholder = vscode.l10n.t('Choose the checks to run, then press Enter');
    const items = checkItems(new Set(readEnabled()), readUseConfigDitaval());
    qp.items = items;
    qp.selectedItems = items.filter((i) => i.picked);
    const btn = (icon: string, tooltip: string): vscode.QuickInputButton => ({ iconPath: new vscode.ThemeIcon(icon), tooltip });
    const changeMap = btn('file-code', vscode.l10n.t('Choose another map…'));
    const openSettings = btn('gear', vscode.l10n.t('Profiling and other settings'));
    qp.buttons = [changeMap, openSettings];
    let done = false;
    const finish = (v: PickResult) => {
      if (done) return;
      done = true;
      resolve(v);
      qp.dispose();
    };
    qp.onDidTriggerButton(async (b) => {
      if (b === changeMap) {
        const [m] = await browseFiles(vscode.l10n.t('DITA Maps'), ['ditamap'], false);
        if (m) {
          currentMap = m;
          setTitle();
        }
      } else if (b === openSettings) {
        void vscode.commands.executeCommand('workbench.action.openSettings', SETTINGS);
      }
    });
    qp.onDidAccept(() => finish({ picked: qp.selectedItems.map((i) => i.id).filter((x): x is CheckItemId => !!x), map: currentMap }));
    qp.onDidHide(() => finish(undefined));
    qp.show();
  });
}

// -- Running --------------------------------------------------------------------

let lastMap: string | undefined;

/** Clears this check's findings from the Problems panel. */
export function clearCompletenessResults(): void {
  diagnostics?.clear();
}

async function run(map: string): Promise<void> {
  lastMap = map;
  const on = new Set(readEnabled());
  const checks: Partial<Record<CheckFlag, boolean>> = {};
  for (const id of CHECK_IDS) if (id !== 'useDitaval') checks[id] = on.has(id);
  const config: CheckConfig = { preset: 'oxygen', checks, profiling: readProfilingPreferences() };
  const ditavalFiles = on.has('useDitaval') ? readDitavalFiles(dirname(map)) : [];
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Checking {0}…', basename(map)), cancellable: true },
    async (_progress, token) => {
      let issues: Issue[];
      let fromConfig: string | undefined;
      try {
        if (ditavalFiles.length === 0 && readUseConfigDitaval()) fromConfig = configDitaval(map);
        issues = await runCompleteness(map, config, fromConfig === undefined ? ditavalFiles : [fromConfig], token);
      } catch (err) {
        // The findings of an earlier run would read as this one's: a failed check has none.
        diagnostics?.clear();
        void vscode.window.showErrorMessage(vscode.l10n.t('Check failed: {0}', err instanceof Error ? err.message : String(err)));
        return;
      }
      if (token.isCancellationRequested) return;
      publishDiagnostics(issues);
      await announce(map, issues, fromConfig);
    },
  );
}

/** One-line summary with a button to the Problems panel, where the findings are. */
async function announce(map: string, issues: Issue[], fromConfig: string | undefined): Promise<void> {
  // A filter nobody chose in this run has to be said, or "no problems" reads as the unfiltered map's.
  const name = fromConfig === undefined ? basename(map) : vscode.l10n.t('{0} (filtered by {1}, from dita-check.json)', basename(map), basename(fromConfig));
  if (issues.length === 0) {
    void vscode.window.showInformationMessage(vscode.l10n.t('{0}: no problems found.', name));
    return;
  }
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  const show = vscode.l10n.t('Show Problems');
  const text = vscode.l10n.t('{0}: {1} error(s), {2} warning(s) — listed in the Problems panel.', name, String(errors), String(warnings));
  const pick = await (errors > 0 ? vscode.window.showErrorMessage(text, show) : vscode.window.showWarningMessage(text, show));
  if (pick === show) await vscode.commands.executeCommand('workbench.actions.view.problems');
}

/**
 * Asks which checks to run (remembering the answer in settings), then runs them.
 * When "Filter with DITAVAL files" is on, the files are always asked for: a
 * DITAVAL is rarely next to the map, so neither a remembered path nor the map's
 * folder is trusted. The dialog opens at the previous choice (or the map's
 * folder) and its selection becomes the new remembered value.
 */
async function chooseAndRun(map: string): Promise<void> {
  const res = await pickChecks(map);
  if (!res) return;
  const picked = normalizeEnabled(res.picked);
  const useConfigDitaval = res.picked.includes('useConfigDitaval');
  const mapDir = dirname(res.map);
  if (picked.includes('useDitaval')) {
    const previous = readDitavalFiles(mapDir)[0];
    const files = await browseFiles(vscode.l10n.t('DITAVAL Filter Files'), ['ditaval'], true, previous ?? mapDir);
    if (files.length === 0) return; // dialog dismissed: cancel the run rather than silently run unfiltered
    await updateSetting(SETTINGS, 'ditavalFiles', files.map((f) => toStoredPath(nodePlatform.path, mapDir, f)));
  }
  await updateSetting(SETTINGS, 'useConfigDitaval', useConfigDitaval);
  await updateSetting(SETTINGS, 'enabledChecks', picked);
  await run(res.map);
}

export function registerCompletenessCommand(context: vscode.ExtensionContext, deps: MapCheckDeps): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(VALIDATE_CMD, async (arg?: unknown) => {
      let map = mapFromArg(arg) ?? activeMapPath(deps) ?? lastMap;
      if (!map) {
        try {
          map = await pickConfiguredMap();
        } catch (err) {
          void vscode.window.showErrorMessage(vscode.l10n.t('Check failed: {0}', err instanceof Error ? err.message : String(err)));
          return;
        }
      }
      if (!map) {
        void vscode.window.showErrorMessage(vscode.l10n.t('Please open a .ditamap file first.'));
        return;
      }
      await chooseAndRun(map);
    }),
    new vscode.Disposable(() => {
      diagnostics?.dispose();
      diagnostics = undefined;
    }),
  );
}
