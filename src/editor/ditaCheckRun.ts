// Running an installed dita-check and reading its `--json` report. Pure module: no vscode import.

import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { configEntry, type DitaCheckConfig } from './ditaCheckConfig';

export interface CheckFinding {
  /** Absolute. */
  file: string;
  /** 1-based. */
  line: number;
  severity: 'error' | 'warning' | 'info';
  category: string;
  /** In English: the report has no message code to translate from. */
  message: string;
}

export interface CheckReport {
  findings: CheckFinding[];
  /** Findings the project's baseline covers, which the report leaves out. */
  known: number;
  /** Root-relative paths the tool refused to read because they lie outside the root. */
  refused: string[];
  /** How far the run looked (files, filtered, orphans, terms). */
  scope?: Record<string, unknown>;
}

/** The folder above `map` holding a `.git`, else the map's folder: dita-check's default root. */
function repositoryOf(map: string): string {
  const start = dirname(map);
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return start;
  }
}

export interface Invocation {
  args: string[];
  cwd: string;
  /** What the report's paths are relative to. Unset when dita-check will refuse the maps. */
  root?: string;
}

/**
 * The report does not say what its paths are relative to, so the root is worked out here by dita-check's own
 * rule and passed to it with `--root`. Maps in different repositories are left to dita-check to refuse.
 *
 * With maps listed in the config this is the run CI makes. `map`, the one the user is on, is checked alone when
 * the config does not list it: the CI run would say nothing about it.
 */
export function checkInvocation(
  config: DitaCheckConfig | undefined,
  map: string | undefined,
  workDir: string,
  caseSensitive: boolean = process.platform === 'linux',
): Invocation | undefined {
  const configured = config !== undefined && config.maps.length > 0 && (map === undefined || configEntry(config, map, caseSensitive) !== undefined);
  if (!configured && map === undefined) return undefined;
  const maps = configured ? config.maps.map((m) => m.map) : [resolve(map!)];
  let root = config?.root;
  if (root === undefined) {
    const roots = [...new Set(maps.map(repositoryOf))];
    if (roots.length === 1) root = roots[0];
  }
  const args = ['--json'];
  if (config) args.push('--config', config.file);
  if (root !== undefined) args.push('--root', root);
  if (!configured) args.push('--', maps[0]);
  return { args, cwd: config ? dirname(config.file) : workDir, root };
}

const SEVERITIES = new Set(['error', 'warning', 'info']);

/** Throws when the text is not a report of the shape `dita-check --json` documents. */
export function parseReport(stdout: string, root: string): CheckReport {
  const data = JSON.parse(stdout) as {
    findings?: unknown;
    baseline?: { known?: unknown };
    refused?: unknown;
    scope?: unknown;
  };
  if (!Array.isArray(data.findings)) throw new Error('the report has no "findings" list');
  const findings = data.findings.map((f: Record<string, unknown>): CheckFinding => {
    if (typeof f?.file !== 'string' || typeof f.line !== 'number' || typeof f.message !== 'string' || !SEVERITIES.has(f.severity as string)) {
      throw new Error('the report has a finding without a file, line, severity or message');
    }
    return {
      file: resolve(root, f.file),
      line: f.line,
      severity: f.severity as CheckFinding['severity'],
      category: String(f.category),
      message: f.message,
    };
  });
  const refused = Array.isArray(data.refused) ? data.refused.filter((p): p is string => typeof p === 'string') : [];
  const scope =
    typeof data.scope === 'object' && data.scope !== null && !Array.isArray(data.scope)
      ? (data.scope as Record<string, unknown>)
      : undefined;
  return {
    findings,
    known: typeof data.baseline?.known === 'number' ? data.baseline.known : 0,
    refused,
    ...(scope === undefined ? {} : { scope }),
  };
}

export interface RunHandle {
  result: Promise<CheckReport>;
  cancel(): void;
}

/** Exit code 0 (clean) and 1 (findings) both carry a report; anything else is a failure, said on stderr. */
export function runCheck(node: string, script: string, invocation: Invocation): RunHandle {
  const child = spawn(node, [script, ...invocation.args], { cwd: invocation.cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
  const result = new Promise<CheckReport>((done, fail) => {
    child.on('error', fail);
    child.on('close', (code) => {
      const stderr = Buffer.concat(err).toString('utf8').trim();
      if (code !== 0 && code !== 1) {
        fail(new Error(stderr || `dita-check ended with exit code ${code}`));
        return;
      }
      try {
        if (invocation.root === undefined) throw new Error(stderr || 'no root to read the report against');
        done(parseReport(Buffer.concat(out).toString('utf8'), invocation.root));
      } catch (e) {
        // Node itself exits 1 on an uncaught error, with no report: its stderr is the reason.
        fail(new Error(stderr || (e instanceof Error ? e.message : String(e))));
      }
    });
  });
  return { result, cancel: () => void child.kill() };
}
