// Offers dita-mcp to the editor's agents through VS Code's MCP server definition API. The API is newer than the
// extension's minimum version (engines.vscode), so it is looked for at run time and its shape declared here; an
// older VS Code simply does not get the server.

import * as vscode from 'vscode';
import { basename } from 'path';
import { mcpServerSpec } from './ditaMcpServer';

const PROVIDER_ID = 'ditaViewer.ditaMcp';

interface StdioDefinition {
  cwd?: vscode.Uri;
}

interface McpApi {
  lm?: {
    registerMcpServerDefinitionProvider?: (
      id: string,
      provider: { onDidChangeMcpServerDefinitions: vscode.Event<void>; provideMcpServerDefinitions: () => StdioDefinition[] },
    ) => vscode.Disposable;
  };
  McpStdioServerDefinition?: new (label: string, command: string, args: string[], env: Record<string, string>, version: string) => StdioDefinition;
}

export function registerDitaMcpServer(context: vscode.ExtensionContext): void {
  const api = vscode as unknown as McpApi;
  const Definition = api.McpStdioServerDefinition;
  if (!Definition || !api.lm?.registerMcpServerDefinitionProvider) return;

  const changed = new vscode.EventEmitter<void>();
  const refresh = (): void => changed.fire();
  const config = vscode.workspace.createFileSystemWatcher('**/dita-check.json');
  context.subscriptions.push(
    changed,
    config,
    config.onDidCreate(refresh),
    config.onDidChange(refresh),
    config.onDidDelete(refresh),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('dita-viewer.ditaMcp.path') || e.affectsConfiguration('dita-viewer.nodePath')) refresh();
    }),
    api.lm.registerMcpServerDefinitionProvider(PROVIDER_ID, {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: () => {
        // The server is a program from the workspace or the machine: only in a trusted workspace.
        if (!vscode.workspace.isTrusted) return [];
        const explicit = vscode.workspace.getConfiguration('dita-viewer.ditaMcp').get<string>('path');
        const nodeExplicit = vscode.workspace.getConfiguration('dita-viewer').get<string>('nodePath');
        const folders = vscode.workspace.workspaceFolders ?? [];
        return folders.flatMap((folder) => {
          const spec = mcpServerSpec(folder.uri.fsPath, explicit, process.env, nodeExplicit);
          if (!spec) return [];
          const label = folders.length === 1 ? 'dita-mcp' : `dita-mcp (${basename(spec.cwd)})`;
          const definition = new Definition(label, spec.command, spec.args, {}, spec.version);
          definition.cwd = folder.uri;
          return [definition];
        });
      },
    }),
  );
}
