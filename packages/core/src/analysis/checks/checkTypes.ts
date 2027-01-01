// The completeness check's settings, ids, issue categories and the shapes shared by every check module.
// Split out of mapChecks.ts; pure functions over a crawl result, no vscode dependency and no Node
// built-in (the stored-path rule is in storedPaths.ts).

import type { AnalysisHost } from '../host';
import type { Location } from '../mapCrawlTypes';
import type { Msg } from '../mapCheckMessages';
import type { ConrefCycleServices } from './conrefCycles';

/** The settings of the completeness check: which checks run and which DITAVAL files to filter by. */
export interface CompletenessOptions {
  batchValidate: boolean;
  checkNonDita: boolean;
  includeRemote: boolean;
  /** DITAVAL files to filter by; each one runs the whole check separately. Empty = unfiltered. */
  ditavalFiles: string[];
  reportOutsideMapFolder: boolean;
  reportUnreferencedLinks: boolean;
  reportMultipleRefs: boolean;
  checkDuplicateTopicIds: boolean;
  reportDuplicateKeys: boolean;
  reportUnreferencedKeys: boolean;
  reportUnreferencedReusable: boolean;
  reportTableProblems: boolean;
  identifyProfilingConflicts: boolean;
  reportProfilingPreferences: boolean;
}

/**
 * The default settings of the completeness check; the usual starting point for the `opts` argument of
 * `runChecks`.
 */
export const DEFAULT_COMPLETENESS_OPTIONS: CompletenessOptions = {
  batchValidate: true,
  checkNonDita: true,
  includeRemote: false,
  ditavalFiles: [],
  reportOutsideMapFolder: false,
  reportUnreferencedLinks: true,
  reportMultipleRefs: false,
  checkDuplicateTopicIds: false,
  reportDuplicateKeys: false,
  reportUnreferencedKeys: false,
  reportUnreferencedReusable: false,
  reportTableProblems: true,
  identifyProfilingConflicts: false,
  reportProfilingPreferences: false,
};

/** Boolean checks, in the order the picker lists them. */
export const CHECK_IDS = [
  'batchValidate',
  'checkNonDita',
  'includeRemote',
  'useDitaval',
  'reportOutsideMapFolder',
  'reportUnreferencedLinks',
  'reportMultipleRefs',
  'checkDuplicateTopicIds',
  'reportDuplicateKeys',
  'reportUnreferencedKeys',
  'reportUnreferencedReusable',
  'reportTableProblems',
  'identifyProfilingConflicts',
  'reportProfilingPreferences',
] as const;

/** The id of one completeness check switch, as `CHECK_IDS` lists them and the `enabledChecks` setting stores them. */
export type CheckId = (typeof CHECK_IDS)[number];

/**
 * The flags a `CheckConfig` can switch: `CHECK_IDS` less `useDitaval`, which is not a check of its own — a
 * DITAVAL file bound to a map implies it. `includeRemote` stays in the list for the editor, which probes the
 * web; a build tool refuses it in its own config reader.
 */
export type CheckFlag = Exclude<(typeof CHECK_IDS)[number], 'useDitaval'>;

/** The named defaults a `CheckConfig` starts from. */
export type CheckPreset = 'oxygen' | 'build';

const OXYGEN_FLAGS: Record<CheckFlag, boolean> = {
  batchValidate: true,
  checkNonDita: true,
  includeRemote: false,
  reportOutsideMapFolder: false,
  reportUnreferencedLinks: true,
  reportMultipleRefs: false,
  checkDuplicateTopicIds: false,
  reportDuplicateKeys: false,
  reportUnreferencedKeys: false,
  reportUnreferencedReusable: false,
  reportTableProblems: true,
  identifyProfilingConflicts: false,
  reportProfilingPreferences: false,
};

/**
 * The two shared starting points of a check run. `oxygen` is Oxygen's option set, which the editor defaults to
 * (the core defaults are the same); `build` adds the duplicate topic id and duplicate key checks a build also
 * wants, which is what `dita-check` defaults to. A product keeps its own default by naming its preset.
 */
export const CHECK_PRESETS: Record<CheckPreset, Readonly<Record<CheckFlag, boolean>>> = {
  oxygen: OXYGEN_FLAGS,
  build: { ...OXYGEN_FLAGS, checkDuplicateTopicIds: true, reportDuplicateKeys: true },
};

/**
 * The neutral shape of a check configuration, shared by the editor's settings and a build tool's config file:
 * a preset, explicit switches on top of it, and the profiling preferences the profiling checks compare against.
 * Each adapter turns its own source (settings, `dita-check.json`) into this shape.
 */
export interface CheckConfig {
  /** The defaults to start from; absent means `oxygen`, the core defaults. */
  preset?: CheckPreset;
  /** Switches on top of the preset; what is not named keeps the preset's value. An unknown name is an error. */
  checks?: Partial<Record<CheckFlag, boolean>>;
  /** The profiling attributes and values the project allows; absent means none are configured. */
  profiling?: ProfilingPreferences;
}

/**
 * The options `runChecks` takes, from a shared configuration and the DITAVAL files of one run: the preset's
 * flags, the explicit switches on top, and the run's DITAVAL list. Throws on an unknown preset or switch name,
 * so a typo cannot silently change the check set. `includeRemote` only counts together with `checkNonDita`.
 */
export function resolveCheckOptions(config: CheckConfig, ditavalFiles: readonly string[]): CompletenessOptions {
  const presetName = config.preset ?? 'oxygen';
  const preset = CHECK_PRESETS[presetName];
  if (preset === undefined) throw new Error(`unknown check preset "${presetName}" (known: ${Object.keys(CHECK_PRESETS).join(', ')})`);
  const o: CompletenessOptions = { ...preset, ditavalFiles: [...ditavalFiles] };
  const flags = o as unknown as Record<string, unknown>;
  for (const [name, on] of Object.entries(config.checks ?? {})) {
    if (!(name in preset)) throw new Error(`unknown check "${name}" (known: ${Object.keys(preset).join(', ')})`);
    if (typeof on !== 'boolean') throw new Error(`check "${name}" must be true or false`);
    flags[name] = on;
  }
  o.includeRemote = o.includeRemote && o.checkNonDita;
  return o;
}

/** Oxygen's defaults, as the ids the `enabledChecks` setting stores. */
export const DEFAULT_ENABLED_CHECKS: CheckId[] = ['batchValidate', 'checkNonDita', 'reportUnreferencedLinks', 'reportTableProblems'];

/**
 * Options from the `enabledChecks` setting: unknown ids are ignored, and the
 * DITAVAL files only count while "useDitaval" is enabled. "includeRemote" is
 * only meaningful together with "checkNonDita".
 */
export function optionsFromSettings(enabled: readonly string[] | undefined, ditavalFiles: readonly string[] | undefined): CompletenessOptions {
  const on = new Set(enabled ?? DEFAULT_ENABLED_CHECKS);
  const checks: Partial<Record<CheckFlag, boolean>> = {};
  for (const id of CHECK_IDS) if (id !== 'useDitaval') checks[id] = on.has(id);
  return resolveCheckOptions({ preset: 'oxygen', checks }, on.has('useDitaval') ? (ditavalFiles ?? []) : []);
}

/** Ids to store in the `enabledChecks` setting for a set of picked ids (known ids only, in list order). */
export function normalizeEnabled(picked: readonly string[]): CheckId[] {
  return CHECK_IDS.filter((id) => picked.includes(id));
}

/** Every kind of finding the completeness check can report (also the ledger's row keys). */
export const ISSUE_CATEGORIES = [
  'validation',
  'missing-reference',
  'invalid-ref-topic-id',
  'undefined-key',
  'missing-resource',
  'remote-resource',
  'outside-folder',
  'reference-syntax',
  'incorrect-case-reference',
  'folder-reference',
  'recursive-reference',
  'conref-cycle',
  'invalid-key-syntax',
  'invalid-id-syntax',
  'format-missing',
  'format-mismatch',
  'external-reference',
  'ignored-mapref-content',
  'missing-navtitle',
  'unreferenced-link',
  'multiple-reference',
  'duplicate-id',
  'duplicate-key',
  'unreferenced-key',
  'unreferenced-reusable',
  'table-layout',
  'profiling-conflict',
  'profiling-preference',
  'invalid-conref-form',
  'invalid-id-reference',
  'topicref-to-element',
  'link-key-without-target',
  'link-no-target',
  'resource-only-target',
  'duplicate-element-id',
  'empty-profiling-value',
  'filtered-reference',
  'duplicate-filter-condition',
  'subject-scheme-violation',
  // batch 4: the class-dependent, @domains and section rules
  'class-format',
  'domains-format',
  'conref-class',
  'type-class-mismatch',
  'type-class-specific',
  'section-title-order',
  'section-title-duplicate',
  'dita-parse',
  // a file whose bytes are not UTF-8, which the other tools cannot read or rewrite
  'non-utf8-file',
] as const;

/** The category of an `Issue`: one of `ISSUE_CATEGORIES`. */
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];

/**
 * A finding of a completeness check: category, severity, a message code with arguments, the place and related
 * places.
 */
export interface Issue extends Location {
  category: IssueCategory;
  severity: 'error' | 'warning' | 'info';
  /** Code + arguments, localized by the UI layer. */
  msg: Msg;
  /** English rendering of msg (what tests, dedupe and plain-text export use). */
  message: string;
  /** Other places involved (the first definition of a duplicate, …). */
  related?: Location[];
}

/** The profiling attributes and values a project allows, and which attributes may carry only one value. */
export interface ProfilingPreferences {
  /** attribute name -> allowed values (empty list = any value). */
  attributes: Record<string, string[]>;
  /** Attributes that may carry only one value. */
  singleValue: string[];
}

/**
 * What `runChecks` needs besides the crawl: the analysis host, an optional probe for remote URLs and optional
 * profiling preferences.
 */
export interface CheckEnv {
  host: AnalysisHost;
  /** HEAD-style existence probe for remote URLs; only called when includeRemote is on. */
  checkRemote?: (url: string) => Promise<boolean>;
  preferences?: ProfilingPreferences;
  /** Host callbacks for content-reference loop detection; omitted, no `conref-cycle` findings are produced. */
  conrefCycles?: ConrefCycleServices;
}
