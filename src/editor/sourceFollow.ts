// "Source follows page" (scripts/locate-in-map-plan.md 4.5): switching pages in
// site view brings that topic's source up in the text editor. The switch and
// the ordering rule, free of vscode so both are unit-tested.

import { readForDocument, StateStore, writeForDocument } from './perDocumentState';

/** Per map document; stored only once the reader has touched the switch. */
export const SOURCE_FOLLOW_KEY = 'ditaViewer.sourceFollowByUri';

/** On unless this map's reader turned it off. */
export function readSourceFollow(store: StateStore, uri: { toString(): string }): boolean {
  return readForDocument<unknown>(store, SOURCE_FOLLOW_KEY, uri) !== false;
}

export function writeSourceFollow(store: StateStore, uri: { toString(): string }, value: boolean): void {
  writeForDocument(store, SOURCE_FOLLOW_KEY, uri, value);
}

/**
 * Opening an editor takes time, and pages can be clicked faster than that. One
 * open runs at a time and only the newest request waiting behind it is kept,
 * so a slow earlier one can never land on top of a later one.
 *
 * `cancel` drops the waiting request and leaves the handle inert, so a follow
 * queued behind a slow open does not land after the panel is gone (see
 * MapViewerProvider's panel dispose). A run already under way cannot be
 * recalled; only what has not started yet. Once cancelled, the handle stays
 * cancelled.
 */
export function latestOnly<T>(run: (value: T) => Promise<void>): ((value: T) => void) & { cancel(): void } {
  let busy = false;
  let waiting: { value: T } | undefined;
  let cancelled = false;
  const drain = async (value: T): Promise<void> => {
    busy = true;
    try {
      await run(value);
    } catch (err) {
      console.warn('Could not follow the page:', err instanceof Error ? err.message : err);
    }
    const next = waiting;
    waiting = undefined;
    if (cancelled) {
      busy = false;
      return;
    }
    if (next) void drain(next.value);
    else busy = false;
  };
  const enqueue = (value: T): void => {
    if (cancelled) return;
    if (busy) waiting = { value };
    else void drain(value);
  };
  return Object.assign(enqueue, {
    cancel(): void {
      cancelled = true;
      waiting = undefined;
    },
  });
}
