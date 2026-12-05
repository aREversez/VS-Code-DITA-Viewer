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
 */
export function latestOnly<T>(run: (value: T) => Promise<void>): (value: T) => void {
  let busy = false;
  let waiting: { value: T } | undefined;
  const drain = async (value: T): Promise<void> => {
    busy = true;
    try {
      await run(value);
    } catch (err) {
      console.warn('Could not follow the page:', err instanceof Error ? err.message : err);
    }
    const next = waiting;
    waiting = undefined;
    if (next) void drain(next.value);
    else busy = false;
  };
  return (value) => {
    if (busy) waiting = { value };
    else void drain(value);
  };
}
