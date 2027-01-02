// Where an installed dita-tools command is. The extension never downloads one (no `npx`): it runs what the
// user or the project has installed, as `node <its script>`, without a shell.
//
// Every program is named by an absolute path. A bare name given to spawn is looked for in the current
// directory first on Windows, and that directory is the workspace. Pure module: no vscode import.

import { existsSync, readFileSync, realpathSync, statSync } from 'fs';
import { delimiter, dirname, isAbsolute, join, resolve } from 'path';
import { isWithin } from './ditaCheckConfig';

export interface InstalledTool {
  /** The script to hand to node, absolute. */
  script: string;
  version: string;
}

export interface LocateOptions {
  /** Where the search for a project's `node_modules` starts. */
  startDir: string;
  /** It goes no higher than this folder. */
  stopDir?: string;
  /** The user's setting: the package folder, its script or the installed command. Empty: search. */
  explicit?: string;
  env?: Record<string, string | undefined>;
  platform?: NodeJS.Platform;
}

const isFile = (p: string): boolean => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};

/** The tool whose package is in `packageDir`, if it is `name` and has its script. */
function fromPackage(packageDir: string, name: string): InstalledTool | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as {
      name?: unknown;
      version?: unknown;
      bin?: unknown;
    };
    if (pkg.name !== name) return undefined;
    const bin = typeof pkg.bin === 'string' ? pkg.bin : (pkg.bin as Record<string, unknown> | undefined)?.[name];
    if (typeof bin !== 'string') return undefined;
    const script = resolve(packageDir, bin);
    return isFile(script) ? { script, version: String(pkg.version) } : undefined;
  } catch {
    return undefined;
  }
}

/** The package an installed command or a script belongs to: npm links the script on POSIX and writes a .cmd beside `node_modules` on Windows. */
function fromFile(file: string, name: string): InstalledTool | undefined {
  let real: string;
  try {
    real = realpathSync(file);
  } catch {
    return undefined;
  }
  const beside = fromPackage(join(dirname(file), 'node_modules', name), name);
  if (beside) return beside;
  for (let dir = dirname(real); ; dir = dirname(dir)) {
    const found = fromPackage(dir, name);
    if (found) return found;
    if (dirname(dir) === dir) return undefined;
  }
}

/** The folders of PATH that are absolute; a relative entry would be read against the current directory. */
function pathDirs(env: Record<string, string | undefined>): string[] {
  const value = env.PATH ?? env.Path ?? '';
  return value.split(delimiter).filter((d) => d !== '' && isAbsolute(d));
}

/** The configured node executable, else the one on PATH. */
export function findNode(
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  explicit = '',
): string | undefined {
  if (explicit.trim() !== '') {
    const given = explicit.trim();
    return isAbsolute(given) && isFile(given) ? given : undefined;
  }
  const file = platform === 'win32' ? 'node.exe' : 'node';
  return pathDirs(env)
    .map((dir) => join(dir, file))
    .find(isFile);
}

/**
 * The setting when there is one (and nothing else: a wrong setting is not papered over by another copy), else
 * the project's `node_modules`, else a global install on PATH.
 */
export function locateTool(name: 'dita-check' | 'dita-mcp', options: LocateOptions): InstalledTool | undefined {
  const { startDir, stopDir, explicit, env = process.env, platform = process.platform } = options;
  if (explicit !== undefined && explicit.trim() !== '') {
    const given = explicit.trim();
    if (!isAbsolute(given)) return undefined;
    return fromPackage(given, name) ?? fromFile(given, name);
  }
  let dir = resolve(startDir);
  const stop = stopDir !== undefined && isWithin(stopDir, dir) ? resolve(stopDir) : dir;
  for (;;) {
    const found = fromPackage(join(dir, 'node_modules', name), name);
    if (found) return found;
    if (dir === stop || dirname(dir) === dir) break;
    dir = dirname(dir);
  }
  const command = platform === 'win32' ? `${name}.cmd` : name;
  for (const pathDir of pathDirs(env)) {
    const file = join(pathDir, command);
    if (!existsSync(file)) continue;
    const found = fromFile(file, name);
    if (found) return found;
  }
  return undefined;
}
