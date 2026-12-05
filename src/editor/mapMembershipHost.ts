// The editor's side of mapMembershipIndex.ts: which maps the workspace has,
// what their keys resolve to, and the file events that make a held map stale.

import * as vscode from 'vscode';
import { formatLocalizedRole } from '../language/bookRoleL10n';
import { hostPathKey } from '../hostPath';
import { buildKeyMap } from './keyMap';
import { getKeyContextMap, onKeyContextChanged } from './keyContext';
import { acquireDitaFileWatcher, isWatchedDitaPath } from './ditaFileWatcher';
import { IndexedMap, MapMembershipIndex } from './mapMembershipIndex';

export const mapMembershipIndex = new MapMembershipIndex({
  resolveKeyFor: (mapPath) => {
    const keyMap = buildKeyMap(vscode.Uri.file(mapPath));
    return (k) => keyMap.get(k);
  },
  roleFormat: formatLocalizedRole,
});

const watched = new Map<string, vscode.Disposable>();

/** Starts (once per folder) the watching that keeps the index current, and stops it for folders that left. */
function watchWorkspaceFolders(): void {
  const folders = new Map((vscode.workspace.workspaceFolders ?? []).map((f) => [f.uri.toString(), f.uri]));
  for (const [id, subscription] of watched) {
    if (folders.has(id)) continue;
    subscription.dispose();
    watched.delete(id);
  }
  for (const [id, uri] of folders) {
    if (watched.has(id)) continue;
    watched.set(id, acquireDitaFileWatcher(uri, (event) => {
      if (event.kind === 'create') mapMembershipIndex.created(event.uri.fsPath);
      else if (event.kind === 'delete') mapMembershipIndex.deleted(event.uri.fsPath);
      else mapMembershipIndex.changed(event.uri.fsPath);
    }));
  }
}

/**
 * The workspace's ditamaps as the index holds them, plus the key context map
 * when it lies outside the workspace.
 */
export async function loadWorkspaceMaps(): Promise<IndexedMap[]> {
  watchWorkspaceFolders();
  // A source the folder watcher cannot hear about (the shared glob has no
  // .xml, for one) leaves every map built from it without a staleness signal,
  // so those maps are read afresh on each load -- the same treatment the
  // workspace-external key context map gets below. Maps whose sources the
  // watcher does cover are untouched, so the common case re-reads nothing.
  mapMembershipIndex.forgetUnwatched(isWatchedDitaPath);
  const uris = await vscode.workspace.findFiles('**/*.ditamap', '**/node_modules/**', 1000);
  const paths = uris.map((u) => u.fsPath);
  const context = getKeyContextMap();
  if (context !== undefined && !paths.some((p) => hostPathKey(p) === hostPathKey(context))) {
    // No watcher covers it, so it is read afresh every time.
    if (!vscode.workspace.getWorkspaceFolder(vscode.Uri.file(context))) mapMembershipIndex.forget(context);
    paths.push(context);
  }
  return mapMembershipIndex.load(paths);
}

export function registerMapMembershipIndex(context: vscode.ExtensionContext): void {
  // Another context map changes what every keyref-driven name resolves to.
  context.subscriptions.push(
    onKeyContextChanged(() => mapMembershipIndex.clear()),
    new vscode.Disposable(() => {
      for (const subscription of watched.values()) subscription.dispose();
      watched.clear();
      mapMembershipIndex.clear();
    }),
  );
}
