// "Preview follows source" (scripts/locate-in-map-plan.md section 9): switching
// to another topic in the text editor moves a site preview that shows that
// topic's map onto the page. The switch, the responder rule and the echo guard,
// free of vscode so the timing and the choice are unit-tested.

import { readForDocument, StateStore, writeForDocument } from './perDocumentState';

/** Per map document; stored only once the reader has touched the switch. */
export const REVERSE_SYNC_KEY = 'ditaViewer.sourceSyncByUri';

/** Off unless this map's reader turned it on (9.6): a tab switch must not move a page being read. */
export function readReverseSync(store: StateStore, uri: { toString(): string }): boolean {
  return readForDocument<unknown>(store, REVERSE_SYNC_KEY, uri) === true;
}

export function writeReverseSync(store: StateStore, uri: { toString(): string }, value: boolean): void {
  writeForDocument(store, REVERSE_SYNC_KEY, uri, value);
}

/** Pages a site preview can show are topics; maps and everything else never trigger a move (9.2). */
export function isTopicSourcePath(fsPath: string): boolean {
  return /\.(dita|xml)$/i.test(fsPath);
}

/** What the responder rule needs to know about one open map panel. */
export interface SyncPanel {
  /** Stable identity, returned back to the caller. */
  id: string;
  visible: boolean;
  /** The panel's reverse-sync switch. */
  enabled: boolean;
  inSiteMode: boolean;
  /** `webviewPanel.active`. */
  active: boolean;
  /** Increases every time the panel becomes the active one; 0 when it never was. */
  lastActive: number;
  /** The page on screen, as stored in the manifest's spelling. */
  currentPage: string | undefined;
  /** The page of this panel's manifest for an editor file, or undefined when the map does not contain it. */
  pageFor(editorPath: string): string | undefined;
}

export interface ReverseTarget {
  panel: SyncPanel;
  page: string;
}

/**
 * Which panel moves, and to what (9.5). Only a visible panel in site mode with
 * the switch on whose manifest contains the file qualifies. Of several, the
 * active one, else the most recently active.
 *
 * The chosen panel already showing the page ends it: no other panel is tried,
 * because moving a second map the reader did not have in focus is the surprise
 * 9.5 exists to avoid. Compares the pages as spelled in the manifest, so a
 * topic used several times in one map does not hop between its occurrences.
 */
export function resolveReverseTarget(editorPath: string, panels: readonly SyncPanel[]): ReverseTarget | undefined {
  if (!isTopicSourcePath(editorPath)) return undefined;
  let best: ReverseTarget | undefined;
  for (const panel of panels) {
    if (!panel.visible || !panel.enabled || !panel.inSiteMode) continue;
    const page = panel.pageFor(editorPath);
    if (page === undefined) continue;
    if (!best || outranks(panel, best.panel)) best = { panel, page };
  }
  if (!best || best.panel.currentPage === best.page) return undefined;
  return best;
}

function outranks(a: SyncPanel, b: SyncPanel): boolean {
  if (a.active !== b.active) return a.active;
  return a.lastActive > b.lastActive;
}

/**
 * The race the host-side rule "the reverse path never calls followSource" does
 * not cover (9.3): the reader clicks page A, then page B before A's source has
 * opened. When A's source finally becomes the active editor, a plain reverse
 * sync sees "editor on A, preview on B" and pulls the preview back.
 *
 * The host notes every follow it starts, and the end of each one; an editor
 * change for a file whose follow is still running, or ended within the window,
 * is that follow's own echo. Keyed by the caller's path spelling.
 */
export interface FollowEchoGuard {
  begin(path: string): void;
  end(path: string): void;
  isEcho(path: string): boolean;
  /** How many files the guard still holds (running or inside their window); for tests and diagnostics. */
  remembered(): number;
}

export const FOLLOW_ECHO_MS = 1000;

export function createFollowEchoGuard(now: () => number = Date.now): FollowEchoGuard {
  const running = new Map<string, number>();
  const settledUntil = new Map<string, number>();
  return {
    begin(path) {
      running.set(path, (running.get(path) ?? 0) + 1);
    },
    end(path) {
      const n = (running.get(path) ?? 0) - 1;
      if (n > 0) running.set(path, n);
      else running.delete(path);
      const t = now();
      // A file nobody asks about again would otherwise stay for the whole session.
      for (const [file, until] of settledUntil) if (until <= t) settledUntil.delete(file);
      settledUntil.set(path, t + FOLLOW_ECHO_MS);
    },
    remembered() {
      return new Set([...running.keys(), ...settledUntil.keys()]).size;
    },
    isEcho(path) {
      if (running.has(path)) return true;
      const until = settledUntil.get(path);
      if (until === undefined) return false;
      if (now() < until) return true;
      settledUntil.delete(path);
      return false;
    },
  };
}

/** Ctrl+Tab cycling fires one editor change per tab passed; only the last one counts (9.2). */
export const REVERSE_SYNC_DEBOUNCE_MS = 150;

export interface DebounceScheduler {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export function trailingDebounce<T>(
  run: (value: T) => void,
  ms: number,
  scheduler: DebounceScheduler = { set: (fn, d) => setTimeout(fn, d), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
): ((value: T) => void) & { cancel(): void } {
  let handle: unknown;
  const cancel = (): void => {
    if (handle !== undefined) scheduler.clear(handle);
    handle = undefined;
  };
  return Object.assign(
    (value: T): void => {
      cancel();
      handle = scheduler.set(() => {
        handle = undefined;
        run(value);
      }, ms);
    },
    { cancel },
  );
}
