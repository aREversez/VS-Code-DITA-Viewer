import * as assert from 'assert';
import { MementoLike, updateAndSettle } from '../../test-e2e/updateAndSettle';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * A memento that behaves the way VS Code's extension globalState was measured to
 * behave on the e2e runner: update() resolves with the new value already
 * readable, then ~40 ms later an earlier write's sync echo puts the old value
 * back, and ~260 ms after that the write lands and the new value returns. A page
 * rendered inside that window bakes in the OLD value, and the preview renders
 * once, so a poll for the new one can never succeed. Scaled down here.
 */
function revertingMemento(opts: { revertAfterMs: number; healAfterMs: number | undefined }): MementoLike & { calls: string[] } {
  const store = new Map<string, unknown>();
  const calls: string[] = [];
  return {
    calls,
    get<T>(key: string): T | undefined {
      return store.get(key) as T | undefined;
    },
    update(key: string, value: unknown): Thenable<void> {
      const old = store.get(key);
      calls.push(key);
      store.set(key, value);
      setTimeout(() => store.set(key, old), opts.revertAfterMs);
      if (opts.healAfterMs !== undefined) setTimeout(() => store.set(key, value), opts.healAfterMs);
      return Promise.resolve();
    },
  };
}

describe('updateAndSettle', () => {
  it('does not return while the written value is still going to be reverted', async () => {
    const m = revertingMemento({ revertAfterMs: 15, healAfterMs: 200 });
    await updateAndSettle(m, 'k', true, { stableMs: 60, intervalMs: 5, timeoutMs: 2000 });
    assert.strictEqual(m.get('k'), true, 'the value is there when the helper returns');
    await sleep(120); // past the revert; a helper that returned at once is caught here
    assert.strictEqual(m.get('k'), true, 'and it is still there afterwards, not reverted under the caller');
  });

  it('fails with the key named when the value never holds', async () => {
    const m = revertingMemento({ revertAfterMs: 10, healAfterMs: undefined });
    await assert.rejects(
      () => updateAndSettle(m, 'ditaViewer.tagTooltips', true, { stableMs: 60, intervalMs: 5, timeoutMs: 300 }),
      /ditaViewer\.tagTooltips/,
    );
  });

  it('settles on an object value by content, not identity', async () => {
    const m = revertingMemento({ revertAfterMs: 15, healAfterMs: 80 });
    await updateAndSettle(m, 'font', { size: 140, serif: true }, { stableMs: 40, intervalMs: 5, timeoutMs: 2000 });
    await sleep(60);
    assert.deepStrictEqual(m.get('font'), { size: 140, serif: true });
  });

  it('settles on undefined, which is how a test restores a key it found unset', async () => {
    const m = revertingMemento({ revertAfterMs: 10, healAfterMs: 50 });
    await m.update('k', 'before');
    await sleep(100);
    await updateAndSettle(m, 'k', undefined, { stableMs: 40, intervalMs: 5, timeoutMs: 2000 });
    await sleep(60);
    assert.strictEqual(m.get('k'), undefined);
  });

  it('re-issues the write when a late write puts the old value back for good', async () => {
    // The Locate in Map CI failure: the restore writes undefined, then a write
    // the test itself issued late (the panel saving its view on dispose) lands
    // with the old bucket, and no further write heals it. Waiting alone times
    // out; the helper must write again.
    const store = new Map<string, unknown>();
    const calls: string[] = [];
    const m: MementoLike = {
      get<T>(key: string): T | undefined {
        return store.get(key) as T | undefined;
      },
      update(key: string, value: unknown): Thenable<void> {
        calls.push(key);
        store.set(key, value);
        return Promise.resolve();
      },
    };
    await m.update('k', 'bucket');
    setTimeout(() => store.set('k', 'bucket'), 20); // the late competing write
    await updateAndSettle(m, 'k', undefined, { stableMs: 40, intervalMs: 5, timeoutMs: 2000, rewriteAfterMs: 100 });
    assert.strictEqual(m.get('k'), undefined, 'the restored value is there when the helper returns');
    assert.ok(calls.length >= 2, 'the helper had to write again, not just wait');
    await sleep(60);
    assert.strictEqual(m.get('k'), undefined, 'and it still holds afterwards');
  });

  it('does not rewrite while a revert is still going to heal on its own', async () => {
    const m = revertingMemento({ revertAfterMs: 10, healAfterMs: 60 });
    await updateAndSettle(m, 'k', true, { stableMs: 40, intervalMs: 5, timeoutMs: 2000, rewriteAfterMs: 300 });
    assert.strictEqual(m.get('k'), true);
    assert.deepStrictEqual(m.calls, ['k'], 'the heal was waited out; no extra write was made');
  });
});
