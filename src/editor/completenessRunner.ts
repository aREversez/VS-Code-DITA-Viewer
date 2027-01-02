// The production runner behind "Validate and Check for Completeness", with no `vscode` import: the command UI
// (completenessCheckUi.ts) and the test harness (src/test/editor/completenessHarness.ts) both call it, so the
// parity tests exercise the production path, not a second implementation. The orchestration itself is core's
// runCheckSet — the same run dita-check and dita-mcp use (packages/core/CHECK-PARITY.md).
//
// What stays here is the editor's own: the host with unsaved editor text and cancellation (built by the caller),
// the oxygen preset, one map per run, and the web probe when includeRemote is on.

import { dirname } from 'path';
import {
  buildKeyMapFromMap,
  resolveTopicXml,
  runCheckSet,
  type AnalysisHost,
  type CheckConfig,
  type CheckSetMap,
  type Issue,
} from '@dita-viewer/core';
import { resolveStoredPath } from '@dita-viewer/core/internal';
import { nodePlatform } from '@dita-viewer/core/node';

export interface CompletenessRunInput {
  /** The map to check, absolute. */
  map: string;
  /** The shared configuration: the oxygen preset, the settings' switches, the profiling preferences. */
  config: CheckConfig;
  /** Absolute DITAVAL paths, one whole-map run each; empty: one unfiltered run. */
  ditavalFiles: readonly string[];
  /** The host the run reads through: disk, unsaved editor text, cancellation. */
  host: AnalysisHost;
  /**
   * The project root, below which file names are compared as Linux spells them. Default: the map's folder.
   * The editor does not refuse reads outside it (that is the build tools' boundary policy); the root only
   * scopes the case comparison.
   */
  root?: string;
  /** HEAD-style web probe; only called when the config turns includeRemote on. */
  checkRemote?: (url: string) => Promise<boolean>;
}

/** The `completenessCheck.root` setting as the runner's `root`: relative to the map's folder, unset when blank. */
export function resolveCheckRoot(map: string, setting: unknown): string | undefined {
  if (typeof setting !== 'string' || setting.trim() === '') return undefined;
  return resolveStoredPath(nodePlatform.path, dirname(map), setting);
}

/** The findings of one completeness run, de-duplicated by core; the UI localizes and publishes them. */
export async function runCompletenessSet(input: CompletenessRunInput): Promise<Issue[]> {
  const { map, ditavalFiles, root, ...rest } = input;
  const maps = ditavalFiles.length === 0 ? [{ map }] : ditavalFiles.map((ditaval) => ({ map, ditaval }));
  return runCompletenessMaps({ ...rest, maps, root: root ?? dirname(map) });
}

/**
 * The same run over maps already paired with their DITAVAL files. The command checks one map, through
 * `runCompletenessSet`; the parity scenarios with several maps come in here, so they read through the same
 * content-reference services and web probe.
 */
export async function runCompletenessMaps(
  input: Omit<CompletenessRunInput, 'map' | 'ditavalFiles' | 'root'> & { maps: readonly CheckSetMap[]; root: string },
): Promise<Issue[]> {
  const result = await runCheckSet(
    { maps: input.maps, config: input.config, root: input.root },
    input.host,
    {
      checkRemote: input.checkRemote,
      conrefCycles: {
        buildKeyMap: (map, filter) => buildKeyMapFromMap(map, { filter }),
        resolveTopic: (input) => resolveTopicXml(input),
      },
    },
  );
  return result.findings;
}
