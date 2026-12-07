import * as assert from 'assert';
import { latestOnly, readSourceFollow, SOURCE_FOLLOW_KEY, writeSourceFollow } from '../../editor/sourceFollow';
import type { StateStore } from '../../editor/perDocumentState';

const store = (): StateStore & { data: Record<string, unknown> } => {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: <T>(key: string, d: T) => (key in data ? (data[key] as T) : d),
    update: (key, value) => { data[key] = value; return Promise.resolve(); },
  };
};
const uri = (s: string) => ({ toString: () => s });

describe('source follow switch', () => {
  it('is on until turned off, per map', () => {
    const s = store();
    assert.strictEqual(readSourceFollow(s, uri('a')), true);
    writeSourceFollow(s, uri('a'), false);
    assert.strictEqual(readSourceFollow(s, uri('a')), false);
    assert.strictEqual(readSourceFollow(s, uri('b')), true);
    writeSourceFollow(s, uri('a'), true);
    assert.strictEqual(readSourceFollow(s, uri('a')), true);
  });

  it('reads a corrupt stored value as on', () => {
    const s = store();
    s.data[SOURCE_FOLLOW_KEY] = { a: 'no' };
    assert.strictEqual(readSourceFollow(s, uri('a')), true);
  });
});

describe('latestOnly', () => {
  const tick = () => new Promise<void>((r) => setImmediate(r));
  const controlled = () => {
    const started: string[] = [];
    const finish: Array<(err?: Error) => void> = [];
    const run = latestOnly((v: string) => {
      started.push(v);
      return new Promise<void>((resolve, reject) => finish.push((err) => (err ? reject(err) : resolve())));
    });
    return { started, finish, run };
  };

  it('runs one at a time and keeps only the newest waiting request', async () => {
    const { started, finish, run } = controlled();
    run('a');
    run('b');
    run('c');
    assert.deepStrictEqual(started, ['a']);
    finish[0]();
    await tick();
    assert.deepStrictEqual(started, ['a', 'c']);
    finish[1]();
    await tick();
    run('d');
    assert.deepStrictEqual(started, ['a', 'c', 'd']);
  });

  it('carries on after a failed run', async () => {
    const { started, finish, run } = controlled();
    const warn = console.warn;
    console.warn = () => undefined;
    try {
      run('a');
      run('b');
      finish[0](new Error('no'));
      await tick();
    } finally {
      console.warn = warn;
    }
    assert.deepStrictEqual(started, ['a', 'b']);
  });

  it('cancel drops the waiting request and leaves the handle inert', async () => {
    const { started, finish, run } = controlled();
    run('a');
    run('b');
    run.cancel();
    assert.deepStrictEqual(started, ['a'], 'the run already under way is not recalled');
    finish[0]();
    await tick();
    assert.deepStrictEqual(started, ['a'], 'the waiting request was dropped with the queue');
    run('c');
    await tick();
    assert.deepStrictEqual(started, ['a'], 'a cancelled handle starts nothing');
  });
});
