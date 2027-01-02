// "Run dita-check" (ditaViewer.runDitaCheck): the project's CI check, run from the editor, its findings in the
// Problems panel. It runs what is installed (never downloads), only in a trusted workspace, and reads the saved
// files, as CI does. Findings are labelled with the tool's version and the run time, and those of a file are
// dropped when the file changes, since their lines no longer hold.

import * as vscode from 'vscode';
import { basename, dirname } from 'path';
import { nodePlatform } from '@dita-viewer/core/node';
import { CONFIG_FILE_NAME, DitaCheckConfig, findConfigFile, loadConfig } from './ditaCheckConfig';
import { CheckFinding, checkInvocation, runCheck } from './ditaCheckRun';
import { findNode, locateTool } from './ditaToolLocator';
import { MapCheckDeps, activeMapPath, mapFromArg } from './mapCheckShared';
import { ensureCommandAllowed } from './workspaceTrustGate';

const RUN_CMD = 'ditaViewer.runDitaCheck';

let diagnostics: vscode.DiagnosticCollection | undefined;
let cancelRunning: (() => void) | undefined;
/** Files changed since the current run started; their findings are stale on arrival. */
let changedDuringRun: Set<string> | undefined;

export function clearDitaCheckResults(): void {
  diagnostics?.clear();
}

function toSeverity(s: CheckFinding['severity']): vscode.DiagnosticSeverity {
  return s === 'error' ? vscode.DiagnosticSeverity.Error : s === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
}

function publish(findings: CheckFinding[], source: string, stale: Set<string>): void {
  diagnostics ??= vscode.languages.createDiagnosticCollection('dita-viewer-dita-check');
  diagnostics.clear();
  const byFile = new Map<string, vscode.Diagnostic[]>();
  for (const f of findings) {
    const line = Math.max(0, f.line - 1);
    const d = new vscode.Diagnostic(new vscode.Range(line, 0, line, Number.MAX_SAFE_INTEGER), f.message, toSeverity(f.severity));
    d.source = source;
    d.code = f.category;
    const list = byFile.get(f.file);
    if (list) list.push(d);
    else byFile.set(f.file, [d]);
  }
  for (const [file, list] of byFile) {
    const uri = vscode.Uri.file(file);
    if (!stale.has(uri.fsPath)) diagnostics.set(uri, list);
  }
}

function fileChanged(uri: vscode.Uri): void {
  if (uri.scheme !== 'file') return;
  changedDuringRun?.add(uri.fsPath);
  // A change of the config changes what is checked, so none of the findings stands.
  if (basename(uri.fsPath) === CONFIG_FILE_NAME) diagnostics?.clear();
  else diagnostics?.delete(uri);
}

interface Target {
  folder: string;
  config?: DitaCheckConfig;
  map?: string;
}

/** The map in hand decides the folder and config; with none, a workspace folder that has a dita-check.json. */
async function findTarget(map: string | undefined): Promise<Target | undefined> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (map !== undefined) {
    const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(map))?.uri.fsPath;
    const file = findConfigFile(dirname(map), folder);
    return { folder: folder ?? dirname(map), config: file === undefined ? undefined : loadConfig(file), map };
  }
  const withConfig = folders
    .map((f) => ({ name: f.name, folder: f.uri.fsPath, file: findConfigFile(f.uri.fsPath, f.uri.fsPath) }))
    .filter((f): f is { name: string; folder: string; file: string } => f.file !== undefined);
  if (withConfig.length === 0) return undefined;
  const chosen =
    withConfig.length === 1
      ? withConfig[0]
      : await vscode.window.showQuickPick(
          withConfig.map((f) => ({ label: f.name, description: f.file, ...f })),
          { placeHolder: vscode.l10n.t('Choose the project to check') },
        );
  return chosen ? { folder: chosen.folder, config: loadConfig(chosen.file) } : undefined;
}

/** `inHand` is a map the user chose or is editing; `shown` is the navigator's, used when the config names none. */
async function runDitaCheck(inHand: string | undefined, shown: string | undefined): Promise<void> {
  const target = await findTarget(inHand ?? shown);
  if (!target) {
    if (!(vscode.workspace.workspaceFolders ?? []).some((f) => findConfigFile(f.uri.fsPath, f.uri.fsPath))) {
      void vscode.window.showErrorMessage(vscode.l10n.t('Open a .ditamap file, or add a dita-check.json to the workspace folder.'));
    }
    return;
  }
  const invocation = checkInvocation(
    target.config,
    inHand ?? (target.config?.maps.length ? undefined : target.map),
    target.folder,
    nodePlatform.path.caseSensitive,
  );
  if (!invocation) {
    void vscode.window.showErrorMessage(vscode.l10n.t('dita-check.json lists no maps. Open the .ditamap file to check.'));
    return;
  }
  const explicit = vscode.workspace.getConfiguration('dita-viewer.ditaCheck').get<string>('path');
  const tool = locateTool('dita-check', { startDir: invocation.cwd, stopDir: target.folder, explicit });
  if (!tool) {
    void vscode.window.showErrorMessage(
      vscode.l10n.t('dita-check is not installed. Add it to the project (npm install --save-dev dita-check), install it globally, or set dita-viewer.ditaCheck.path.'),
    );
    return;
  }
  const node = findNode();
  if (!node) {
    void vscode.window.showErrorMessage(vscode.l10n.t('Node.js was not found on the PATH. dita-check needs Node.js 20 or later.'));
    return;
  }

  // A newer run replaces one still going.
  cancelRunning?.();
  const changed = new Set<string>();
  changedDuringRun = changed;
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: vscode.l10n.t('Running dita-check {0}…', tool.version), cancellable: true },
    async (_progress, token) => {
      const run = runCheck(node, tool.script, invocation);
      let superseded = false;
      const cancel = (): void => {
        superseded = true;
        run.cancel();
      };
      cancelRunning = cancel;
      const subscription = token.onCancellationRequested(cancel);
      try {
        const report = await run.result;
        if (superseded) return;
        const time = new Date().toLocaleTimeString(vscode.env.language, { hour: '2-digit', minute: '2-digit' });
        publish(report.findings, `dita-check ${tool.version}, ${time}`, changed);
        void announce(report.findings, report.known, tool.version);
      } catch (err) {
        if (superseded) return;
        // The findings of an earlier run would read as this one's.
        diagnostics?.clear();
        void vscode.window.showErrorMessage(vscode.l10n.t('dita-check failed: {0}', err instanceof Error ? err.message : String(err)));
      } finally {
        subscription.dispose();
        if (cancelRunning === cancel) {
          cancelRunning = undefined;
          changedDuringRun = undefined;
        }
      }
    },
  );
}

async function announce(findings: CheckFinding[], known: number, version: string): Promise<void> {
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;
  const text = vscode.l10n.t('dita-check {0}: {1} error(s), {2} warning(s), {3} in the baseline.', version, String(errors), String(warnings), String(known));
  const show = vscode.l10n.t('Show Problems');
  const message =
    errors > 0 ? vscode.window.showErrorMessage : warnings > 0 ? vscode.window.showWarningMessage : vscode.window.showInformationMessage;
  if ((await message(text, show)) === show) await vscode.commands.executeCommand('workbench.actions.view.problems');
}

export function registerDitaCheckCommand(context: vscode.ExtensionContext, deps: MapCheckDeps): void {
  const watcher = vscode.workspace.createFileSystemWatcher('**/*');
  context.subscriptions.push(
    watcher,
    watcher.onDidChange(fileChanged),
    watcher.onDidDelete(fileChanged),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.contentChanges.length > 0) fileChanged(e.document.uri);
    }),
    vscode.commands.registerCommand(RUN_CMD, async (arg?: unknown) => {
      if (!(await ensureCommandAllowed(RUN_CMD))) return;
      const inHand = mapFromArg(arg) ?? activeMapPath({ currentTreeMap: () => undefined });
      try {
        await runDitaCheck(inHand, deps.currentTreeMap());
      } catch (err) {
        diagnostics?.clear();
        void vscode.window.showErrorMessage(vscode.l10n.t('dita-check failed: {0}', err instanceof Error ? err.message : String(err)));
      }
    }),
    new vscode.Disposable(() => {
      cancelRunning?.();
      diagnostics?.dispose();
      diagnostics = undefined;
    }),
  );
}
