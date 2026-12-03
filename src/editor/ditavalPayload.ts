// What the Filter panel needs to know about a .ditaval: its name and its rules.
//
// Pure of the vscode module, so it is unit-tested in plain mocha. The host reads
// the file and parses it with the core's parseDitaval (the one the Obsidian
// plugin uses too), then hands the webview this plain, JSON-safe shape; the
// webview decides per attribute value, with the same rules as the core's
// ditavalAction (see profilingFilterScript.ts).

import { readFileSync } from 'fs';
import { basename } from 'path';
import { parseDitaval } from '@dita-viewer/core';
import { ditavalProfileAttrs } from '@dita-viewer/core/internal';
import type { Ditaval, DitavalAction, DitavalFlag } from '@dita-viewer/core';

export interface DitavalRulePayload {
  att: string;
  /** Absent for the attribute-wide default. */
  val?: string;
  action: DitavalAction;
  /** On a `flag` rule that asks for something a preview can draw. */
  flag?: DitavalFlag;
}

/** Why a chosen .ditaval is not in force. */
export type DitavalProblem =
  | { kind: 'missing' }
  | { kind: 'unreadable'; detail: string }
  | { kind: 'malformed'; detail: string };

export interface DitavalPayload {
  /** Absolute path, kept by the host; the webview only displays the name. */
  path: string;
  name: string;
  /** Empty when the file did not read cleanly: a broken filter is not applied. */
  rules: DitavalRulePayload[];
  /** The action of a `<prop>` with no `att`: the default for every value the file does not mention. */
  defaultAction?: DitavalAction;
  /** The `<style-conflict>` colors, for two flags that ask for different ones. */
  styleConflict?: Ditaval['styleConflict'];
  problem?: DitavalProblem;
}

/** Read and parse a .ditaval. Never throws. */
export function readDitaval(absPath: string): DitavalPayload {
  const name = basename(absPath);
  let text: string;
  try {
    text = readFileSync(absPath, 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return { path: absPath, name, rules: [], problem: { kind: 'missing' } };
    return { path: absPath, name, rules: [], problem: { kind: 'unreadable', detail: e instanceof Error ? e.message : String(e) } };
  }
  const parsed = parseDitaval(text.replace(/^﻿/, ''));
  if (parsed.error !== undefined) {
    return { path: absPath, name, rules: [], problem: { kind: 'malformed', detail: parsed.error } };
  }
  const payload: DitavalPayload = {
    path: absPath,
    name,
    rules: parsed.rules.map((r) => ({ att: r.att, ...(r.val === undefined ? {} : { val: r.val }), action: r.action, ...(r.flag ? { flag: r.flag } : {}) })),
  };
  if (parsed.defaultAction !== undefined) payload.defaultAction = parsed.defaultAction;
  if (parsed.styleConflict !== undefined) payload.styleConflict = parsed.styleConflict;
  return payload;
}

/**
 * The attribute names a filter's rules add to the ten profiling attributes: a
 * <prop att="region"> names a props specialization, which an element writes as an
 * attribute of its own name. The renderer stamps those names too (so the
 * webview's filter can see them), and the stamp has to be made for the names in
 * force. Empty for no filter or one that did not read.
 */
export function extraProfilingAttrsOf(rules: readonly DitavalRulePayload[] | null | undefined): string[] {
  return rules ? ditavalProfileAttrs({ rules: [...rules] }) : [];
}
