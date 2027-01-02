/**
 * What the e2e suite needs from a `vscode.Memento`: this much, so the helper
 * below has no `vscode` import and its behaviour can be unit-tested.
 */
export interface MementoLike {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
}

export interface SettleOptions {
  /** How long the value has to read back as written, without a break. */
  stableMs?: number;
  /** Give up after this long; a value that never holds is a stuck test, not a slow one. */
  timeoutMs?: number;
  intervalMs?: number;
  /**
   * Re-issue the write after the value has read back wrong for this long.
   * Must sit above the echo/heal delays (~300 ms measured, slower on CI) so a
   * revert that is going to heal on its own is waited out, not fought.
   */
  rewriteAfterMs?: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Mementos hold JSON, so comparing the serialised form is the comparison
// that matters, and it covers the object values (font prefs, width map).
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * `await memento.update(k, v)` and then wait until `get(k)` keeps returning `v`.
 *
 * `update()` resolving does not mean the value is settled. Measured on the e2e
 * host: right after `update()` resolves `get()` returns the new value, then
 * ~40 ms later the echo of an EARLIER write (the previous test's `finally`
 * restoring another key, ~30 ms before) puts the old value back, and ~260 ms
 * after that the write lands and the new value returns. The previews read the
 * memento once, when they render, and never again, so a preview opened inside
 * that window carries the old value for good -- a poll for the new one waits
 * forever, whatever its timeout (this was the tag-tooltip test's "Timed out
 * waiting for the preview to render", on CI and locally about one run in two).
 * Waiting for the value to hold, rather than for update() to resolve, is what
 * makes "set a preference, then open a preview that reads it" a test and not a
 * race. Use it for the restore in a `finally` too: that write's echo is what
 * hits the next test.
 *
 * Waiting alone is not enough for one more case, seen on CI in Locate in Map's
 * `after each`: a write issued LATE by the test itself (the panel saving its
 * view as it disposes, after the tab was closed) lands after the restore's
 * `update(key, undefined)`, and its echo carries the whole store as it was --
 * the remembered-map bucket included. That echo is the last word, so nothing
 * heals the value back; a passive poll times out with the bucket still there.
 * When the wrong value persists past `rewriteAfterMs`, the write is therefore
 * re-issued: by then the test's own writes are done, and the rewrite (and its
 * echo) carries the intended value for good.
 */
export async function updateAndSettle(memento: MementoLike, key: string, value: unknown, opts: SettleOptions = {}): Promise<void> {
  const { stableMs = 500, timeoutMs = 10000, intervalMs = 20, rewriteAfterMs = 1500 } = opts;
  await memento.update(key, value);
  const start = Date.now();
  let stableSince: number | undefined;
  let wrongSince: number | undefined;
  for (;;) {
    const now = Date.now();
    if (same(memento.get(key), value)) {
      stableSince ??= now;
      wrongSince = undefined;
      if (now - stableSince >= stableMs) return;
    } else {
      stableSince = undefined;
      wrongSince ??= now;
      // A late competing write can put the old value back for good (see the
      // doc comment). Past the grace period, waiting cannot recover: write
      // again, and give that write its own grace period before the next one.
      if (now - wrongSince >= rewriteAfterMs) {
        await memento.update(key, value);
        wrongSince = now;
      }
    }
    if (now - start > timeoutMs) {
      throw new Error(
        `The memento never held ${key}=${JSON.stringify(value)} for ${stableMs}ms (last read: ${JSON.stringify(memento.get(key))}), ` +
          'so a preview opened now could not be trusted to render it.',
      );
    }
    await sleep(intervalMs);
  }
}
