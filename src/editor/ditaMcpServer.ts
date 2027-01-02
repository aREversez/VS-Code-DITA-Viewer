// How dita-mcp is started for one workspace folder. Read-only: `--allow-write` is never passed. Pure module.

import { dirname } from 'path';
import { findConfigFile, loadConfig } from './ditaCheckConfig';
import { findNode, locateTool } from './ditaToolLocator';

export interface McpServerSpec {
  command: string;
  args: string[];
  cwd: string;
  version: string;
}

/**
 * `--root` keeps the agent's reads inside the project: the root the folder's dita-check.json names, else the
 * folder. That config root is passed as written and may name a folder outside the workspace folder. A config
 * that cannot be read is still passed, so that the server says what is wrong with it.
 */
export function mcpServerSpec(
  folder: string,
  explicit: string | undefined,
  env: Record<string, string | undefined> = process.env,
  nodeExplicit = '',
): McpServerSpec | undefined {
  const tool = locateTool('dita-mcp', { startDir: folder, stopDir: folder, explicit, env });
  const node = findNode(env, process.platform, nodeExplicit);
  if (!tool || !node) return undefined;
  const config = findConfigFile(folder, folder);
  let root = folder;
  if (config !== undefined) {
    try {
      root = loadConfig(config).root ?? dirname(config);
    } catch {
      // the server reads the file itself and reports it
    }
  }
  const args = [tool.script, '--root', root, ...(config === undefined ? [] : ['--config', config])];
  return { command: node, args, cwd: folder, version: tool.version };
}
