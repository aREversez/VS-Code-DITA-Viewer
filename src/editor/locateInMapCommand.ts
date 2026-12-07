// "Locate in Map": from a topic to its ditamap in docsite view, on that topic
// (scripts/locate-in-map-plan.md 4.1 and 4.4). Which map is decided by
// locateMapSelection.ts over the index in mapMembershipIndex.ts; this module
// is the asking, remembering and opening.

import * as vscode from 'vscode';
import { basename } from 'path';
import { getActiveDitaUri } from './activeDitaUri';
import { getKeyContextMap } from './keyContext';
import { IndexedMap, RootMap, topicMembership } from './mapMembershipIndex';
import { loadWorkspaceMaps, mapMembershipIndex } from './mapMembershipHost';
import { selectMap } from './locateMapSelection';
import { readForDocument, writeForDocument } from './perDocumentState';
import type { MapViewerProvider } from './MapViewerProvider';

/** Per topic: the map it was last located in. */
const LOCATE_MAP_KEY = 'ditaViewer.locateMapByUri';

interface MapPick extends vscode.QuickPickItem {
  mapPath: string;
}

export function registerLocateInMapCommands(context: vscode.ExtensionContext, maps: MapViewerProvider): void {
  const run = (forcePick: boolean) => async (uri?: unknown, column?: unknown): Promise<void> => {
    const topic = uri instanceof vscode.Uri ? uri : getActiveDitaUri();
    if (!topic || !/\.dita$/i.test(topic.fsPath)) {
      void vscode.window.showErrorMessage(vscode.l10n.t('Please open a .dita file first.'));
      return;
    }
    // Menus pass more arguments of their own; only a number is a view column.
    await locate(context, maps, topic, typeof column === 'number' ? column : previewColumnFor(topic), forcePick);
  };
  context.subscriptions.push(
    vscode.commands.registerCommand('ditaViewer.locateInMap', run(false)),
    vscode.commands.registerCommand('ditaViewer.locateInAnotherMap', run(true)),
  );
}

/**
 * Where the map preview goes: the group of the topic's reading view, as a new
 * tab beside it. Asked from a source editor instead, beside that, so the
 * source stays on screen.
 */
function previewColumnFor(topic: vscode.Uri): vscode.ViewColumn {
  const groups = vscode.window.tabGroups.all;
  const shows = (g: vscode.TabGroup) =>
    g.tabs.some((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === 'ditaViewer.preview' && t.input.uri.toString() === topic.toString());
  const active = vscode.window.tabGroups.activeTabGroup;
  const group = shows(active) ? active : groups.find(shows);
  if (group) return group.viewColumn;
  return active.activeTab?.input instanceof vscode.TabInputText ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active;
}

async function locate(
  context: vscode.ExtensionContext,
  maps: MapViewerProvider,
  topic: vscode.Uri,
  column: vscode.ViewColumn,
  forcePick: boolean,
): Promise<void> {
  const indexed = await loadWorkspaceMaps();
  const key = mapMembershipIndex.key;
  const membership = topicMembership(indexed, topic.fsPath, key);
  const name = basename(topic.fsPath);
  const selection = selectMap({
    roots: membership.roots,
    contextMap: getKeyContextMap(),
    remembered: readForDocument<string>(context.globalState, LOCATE_MAP_KEY, topic),
    contains: membership.contains,
    encloses: membership.encloses,
    key,
  });
  if (selection.kind === 'none') {
    void vscode.window.showInformationMessage(
      membership.referenced
        ? vscode.l10n.t('{0} is only referenced as a resource (for example by a key definition), so no map shows it as a page.', name)
        : vscode.l10n.t('No map in this workspace references {0}.', name),
    );
    return;
  }

  const open = async (mapPath: string): Promise<void> => {
    writeForDocument(context.globalState, LOCATE_MAP_KEY, topic, mapPath);
    try {
      await maps.showTopic(vscode.Uri.file(mapPath), topic.fsPath, column);
    } catch (err) {
      void vscode.window.showErrorMessage(vscode.l10n.t('Could not open {0}: {1}', mapPath, String(err)));
    }
  };
  const ask = async (current: string | undefined): Promise<void> => {
    const picked = await vscode.window.showQuickPick(mapPicks(membership.roots, indexed, current, membership.encloses), {
      placeHolder: vscode.l10n.t('Select the map to show {0} in', name),
      matchOnDescription: true,
    });
    if (picked) await open(picked.mapPath);
  };

  const current = selection.kind === 'selected' ? selection.map : undefined;
  if (forcePick || current === undefined) {
    await ask(current);
    return;
  }
  await open(current);
  if (selection.kind !== 'selected' || selection.others === 0) return;
  const title = titleOf(indexed, current);
  const message = selection.others === 1
    ? vscode.l10n.t('Located in {0} (1 other map references this document).', title)
    : vscode.l10n.t('Located in {0} ({1} other maps reference this document).', title, selection.others);
  const switchLabel = vscode.l10n.t('Switch…');
  // Not awaited: the notification stays up for as long as the reader leaves it.
  void vscode.window.showInformationMessage(message, switchLabel).then((action) => {
    if (action === switchLabel) void ask(current);
  });
}

function titleOf(indexed: readonly IndexedMap[], mapPath: string): string {
  const key = mapMembershipIndex.key;
  return indexed.find((m) => key(m.path) === key(mapPath))?.title ?? basename(mapPath);
}

/** The root maps, plus the current one when it is a submap, with the current one checked and first. */
function mapPicks(
  roots: readonly RootMap[],
  indexed: readonly IndexedMap[],
  current: string | undefined,
  encloses: (outer: string, inner: string) => boolean,
): MapPick[] {
  const key = mapMembershipIndex.key;
  const isCurrent = (p: string) => current !== undefined && key(p) === key(current);
  const candidates: RootMap[] = [...roots];
  if (current !== undefined && !candidates.some((c) => isCurrent(c.root))) candidates.push({ root: current, via: [] });
  candidates.sort((a, b) => Number(isCurrent(b.root)) - Number(isCurrent(a.root)));
  return candidates.map(({ root, via }) => {
    const submaps = via.filter((v) => key(v) !== key(root)).map((v) => vscode.workspace.asRelativePath(v));
    // A submap brought in only as the current choice has no via of its own;
    // say which roots pull it in, so its row reads like the others'.
    const viaList = submaps.length > 0
      ? submaps
      : isCurrent(root)
        ? roots.filter((r) => key(r.root) !== key(root) && encloses(r.root, root)).map((r) => vscode.workspace.asRelativePath(r.root))
        : [];
    return {
      label: `${isCurrent(root) ? '$(check) ' : ''}${titleOf(indexed, root)}`,
      description: vscode.workspace.asRelativePath(root),
      detail: viaList.length > 0 ? vscode.l10n.t('via {0}', viaList.join(', ')) : undefined,
      mapPath: root,
    };
  });
}
