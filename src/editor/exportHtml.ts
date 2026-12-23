// "Export as HTML" — reuses the extension's own render pipeline (no DITA-OT
// required) to produce a single self-contained .html file: styles inlined,
// images embedded as data URIs, shareable without any toolchain installed.

import * as vscode from 'vscode';
import { readFileSync, writeFileSync } from 'fs';
import { basename, dirname, join, resolve } from 'path';
import { parseDitamap, preprocessEntities, getMapTitleText, parseDitaval, pruneExcluded } from '@dita-viewer/core';
import type { ProfileFilter } from '@dita-viewer/core';
import { collectMapEntries } from '@dita-viewer/core/internal';
import { formatLocalizedRole } from '../language/bookRoleL10n';
import { expandDitamapRefs, renderTopicToHtml, decodeHrefPart } from './ditaRenderUtils';
import { buildKeyMap } from './DitaViewerProvider';
import { getActiveDitaUri } from './activeDitaUri';
import { ditavalErrorOf, ditavalPathForDocument } from './profilingDitaval';
import { browseFiles } from './mapCheckShared';
import { buildStandaloneHtml, makeDataUriInliner, buildBookHeading, classifyMapExportEntry } from './exportHtmlHelpers';

// ── Pure helpers (re-exported from exportHtmlHelpers, unit-tested there) ──

export { buildStandaloneHtml, makeDataUriInliner, buildBookHeading };
// Moved to its own module so the preview chain (mapCheckShared) can reach it without
// importing this file, which imports the preview provider. Kept exported from here.
export { getActiveDitaUri };

// ── Content builders ──

/** Where an export may read images from: the workspace folders, else the topic's own folder. */
function exportRoots(topicDir: string): string[] {
  const folders = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
  return folders.length > 0 ? folders : [topicDir];
}

/** The .ditaval an export is filtered by, or none. */
interface ExportFilter {
  path?: string;
  filter?: ProfileFilter;
}

/**
 * Asks which .ditaval to export with, the Filter panel's file first. Undefined means do not export: the
 * prompt was dismissed, or the file cannot be applied. An exported file is shared, so unlike the panel
 * this never falls back to unfiltered.
 */
async function askExportFilter(context: vscode.ExtensionContext, fsPath: string): Promise<ExportFilter | undefined> {
  const panelPath = ditavalPathForDocument(context.globalState, vscode.Uri.file(fsPath));
  const choose = { label: vscode.l10n.t('Choose a DITAVAL file…'), choice: 'choose' };
  const none = { label: vscode.l10n.t('Export without a filter'), choice: 'none' };
  const items = panelPath
    ? [{ label: vscode.l10n.t('Use the Filter panel\'s file: {0}', basename(panelPath)), choice: 'panel' }, choose, none]
    : [none, choose];
  const picked = await vscode.window.showQuickPick(items, { placeHolder: vscode.l10n.t('Filter the export with a DITAVAL file?') });
  if (!picked) return undefined;
  if (picked.choice === 'none') return {};
  const path = picked.choice === 'panel'
    ? panelPath
    : (await browseFiles(vscode.l10n.t('DITAVAL Filter Files'), ['ditaval'], false, panelPath || dirname(fsPath)))[0];
  if (!path) return undefined;
  const problem = ditavalErrorOf(path);
  if (problem) {
    vscode.window.showErrorMessage(vscode.l10n.t('Export failed: {0}', problem));
    return undefined;
  }
  return { path, filter: { ditaval: parseDitaval(readFileSync(path, 'utf-8').replace(/^\uFEFF/, '')) } };
}

function buildTopicExport(fsPath: string, { path, filter }: ExportFilter): { title: string; bodyHtml: string; error?: string } {
  const keyMap = buildKeyMap(vscode.Uri.file(fsPath), path);
  const result = renderTopicToHtml({
    filePath: fsPath,
    keyMap,
    asWebviewUri: makeDataUriInliner(dirname(fsPath), exportRoots(dirname(fsPath))),
    headingLevel: 1,
    uiLanguage: vscode.env.language,
    // Index terms are authoring/publishing metadata, not reading content --
    // the interactive preview's indexterm chips are an editing aid that
    // doesn't belong in a standalone shipped HTML file.
    suppressIndexterm: true,
    // Draft comments are internal review notes: the DITA spec's default is
    // to strip them from published output so they are not shipped by mistake.
    suppressDraftComment: true,
    filter,
  });
  if (result.excluded) {
    return { title: '', bodyHtml: '', error: vscode.l10n.t('The DITAVAL file excludes this whole topic.') };
  }
  return {
    title: result.title || basename(fsPath),
    bodyHtml: result.html,
    error: result.error,
  };
}

function buildMapExport(fsPath: string, { path, filter }: ExportFilter): { title: string; bodyHtml: string; error?: string } {
  const docDir = dirname(fsPath);
  const content = readFileSync(fsPath, 'utf-8');
  const doc = parseDitamap(preprocessEntities(content));
  expandDitamapRefs(doc.root, docDir);
  pruneExcluded(doc.root, filter);

  const keyMap = buildKeyMap(vscode.Uri.file(fsPath), path);
  const entries = collectMapEntries(doc.root, (k) => keyMap.get(k), formatLocalizedRole);

  const mapTitle = getMapTitleText(doc.root, (k) => keyMap.get(k)) || basename(fsPath);

  const visited = new Set<string>();
  const parts: string[] = [];
  const heading = buildBookHeading;

  for (const entry of entries) {
    const action = classifyMapExportEntry(entry);
    if (action === 'skip') continue;
    if (action === 'render-topic') {
      const absPath = resolve(docDir, decodeHrefPart(entry.href!.split('#')[0]));
      if (visited.has(absPath)) continue;
      visited.add(absPath);
      const result = renderTopicToHtml({
        filePath: absPath,
        keyMap,
        asWebviewUri: makeDataUriInliner(dirname(absPath), exportRoots(dirname(absPath))),
        headingLevel: Math.min(1 + entry.depth, 6),
        uiLanguage: vscode.env.language,
        suppressIndexterm: true,
        suppressDraftComment: true,
        // The same scope Book mode renders the topic in (renderBookParts), so the
        // exported file shows what the preview shows.
        keyScope: entry.scopeChains,
        filter,
      });
      if (result.excluded) continue;
      if (result.error) {
        parts.push(heading(entry.displayName, entry.depth, entry.role));
      } else {
        if (entry.role) parts.push(heading(entry.displayName, entry.depth, entry.role));
        parts.push(`<div class="book-entry">${result.html}</div>`);
      }
    } else {
      // structural-heading: topichead / chapter without href / sub-map label
      parts.push(heading(entry.displayName, entry.depth, entry.role));
    }
  }
  return { title: mapTitle, bodyHtml: `<div class="ditamap-book">${parts.join('\n')}</div>` };
}

// ── Command ──

/**
 * The export flow itself, independent of how the target file was chosen --
 * shared by the command below (active editor, or an explorer/editor
 * context-menu click) and by the DITA Map navigator's own per-row "Export
 * as HTML" (ditaMapTreeProvider.ts), which resolves a row to a file path
 * and hands it here rather than going through the active editor at all.
 */
export async function exportFsPathToHtml(context: vscode.ExtensionContext, fsPath: string): Promise<void> {
  try {
    const isMap = fsPath.toLowerCase().endsWith('.ditamap');
    const chosen = await askExportFilter(context, fsPath);
    if (!chosen) return;
    const built = isMap ? buildMapExport(fsPath, chosen) : buildTopicExport(fsPath, chosen);
    if (built.error) {
      vscode.window.showErrorMessage(vscode.l10n.t('Export failed: {0}', built.error));
      return;
    }

    const css = readFileSync(join(context.extensionPath, 'media', 'styles.css'), 'utf-8');
    const html = buildStandaloneHtml({ title: built.title, bodyHtml: built.bodyHtml, css });

    const base = basename(fsPath).replace(/\.(dita|ditamap)$/i, '');
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(join(dirname(fsPath), `${base}.html`)),
      filters: { HTML: ['html'] },
    });
    if (!target) return;

    writeFileSync(target.fsPath, html, 'utf-8');
    const openLabel = vscode.l10n.t('Open in Browser');
    const action = await vscode.window.showInformationMessage(
      vscode.l10n.t('Exported HTML: {0}', target.fsPath),
      openLabel,
    );
    if (action === openLabel) {
      vscode.env.openExternal(target);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    vscode.window.showErrorMessage(vscode.l10n.t('Export failed: {0}', message));
  }
}

export function registerExportHtmlCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    // uri arrives when invoked from an explorer/editor context-menu click;
    // undefined from the command palette or an editor-title button, where
    // the active editor is the only sensible target.
    vscode.commands.registerCommand('ditaViewer.exportHtml', async (uri?: vscode.Uri) => {
      const target = uri ?? getActiveDitaUri();
      if (!target) {
        vscode.window.showErrorMessage(vscode.l10n.t('Please open a .dita or .ditamap file first.'));
        return;
      }
      await exportFsPathToHtml(context, target.fsPath);
    }),
  );
}
