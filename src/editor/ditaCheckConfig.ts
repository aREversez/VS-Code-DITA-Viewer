// The part of `dita-check.json` the editor reads: which maps CI checks, each with its DITAVAL, and the root.
//
// The file belongs to the command-line tools, which read it strictly. This reader is deliberately narrow: it takes
// `maps` and `root`, refuses those two when they are malformed, and ignores every other key, so that a newer
// dita-check with more keys does not break the editor. Pure module: no vscode import.

import { existsSync, readFileSync } from 'fs';
import { dirname, join, relative, resolve, sep } from 'path';

export const CONFIG_FILE_NAME = 'dita-check.json';

export interface ConfigMap {
  /** Absolute. */
  map: string;
  /** Absolute. */
  ditaval?: string;
}

export interface DitaCheckConfig {
  /** Absolute. */
  file: string;
  /** Absolute. */
  root?: string;
  /** Empty when the file lists none. */
  maps: ConfigMap[];
}

/** Whether `child` is `parent` or lies below it. */
export function isWithin(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && resolve(parent, rel) === resolve(child));
}

/**
 * The nearest `dita-check.json` in `fromDir` or a folder above it, not looking above `stopDir`. When `fromDir`
 * is not inside `stopDir`, only `fromDir` itself is looked in.
 */
export function findConfigFile(fromDir: string, stopDir: string | undefined): string | undefined {
  let dir = resolve(fromDir);
  const stop = stopDir !== undefined && isWithin(stopDir, dir) ? resolve(stopDir) : dir;
  for (;;) {
    const file = join(dir, CONFIG_FILE_NAME);
    if (existsSync(file)) return file;
    if (relative(stop, dir) === '' || dirname(dir) === dir) return undefined;
    dir = dirname(dir);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Throws an Error whose message starts with the file's path. */
export function parseConfig(text: string, file: string): DitaCheckConfig {
  const abs = resolve(file);
  const fail = (message: string): never => {
    throw new Error(`${abs}: ${message}`);
  };
  const path = (value: unknown, where: string): string => {
    if (typeof value !== 'string' || value === '') return fail(`${where} must be a path, as a string`);
    return resolve(dirname(abs), value);
  };

  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    return fail(`not valid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!isObject(data)) return fail('must be an object');

  const config: DitaCheckConfig = { file: abs, maps: [] };
  if (data.root !== undefined) config.root = path(data.root, 'root');
  if (data.maps !== undefined) {
    if (!Array.isArray(data.maps)) return fail('maps must be a list');
    config.maps = data.maps.map((entry: unknown, i): ConfigMap => {
      const where = `maps[${i}]`;
      if (typeof entry === 'string') return { map: path(entry, where) };
      if (!isObject(entry)) return fail(`${where} must be a path or an object with a "map"`);
      const out: ConfigMap = { map: path(entry.map, `${where}.map`) };
      if (entry.ditaval !== undefined) out.ditaval = path(entry.ditaval, `${where}.ditaval`);
      return out;
    });
  }
  return config;
}

export function loadConfig(file: string): DitaCheckConfig {
  return parseConfig(readFileSync(file, 'utf8'), file);
}

/** The config's entry for `map`, the first one naming it. `caseSensitive` is the file system's way of comparing names. */
export function configEntry(config: DitaCheckConfig, map: string, caseSensitive: boolean): ConfigMap | undefined {
  const key = (p: string): string => {
    const norm = resolve(p).replace(/\\/g, '/');
    return caseSensitive ? norm : norm.toLowerCase();
  };
  const wanted = key(map);
  return config.maps.find((m) => key(m.map) === wanted);
}

/**
 * The DITAVAL the config gives `map`, as `dita-check <map>` would apply it.
 */
export function ditavalForMap(config: DitaCheckConfig, map: string, caseSensitive: boolean): string | undefined {
  return configEntry(config, map, caseSensitive)?.ditaval;
}
