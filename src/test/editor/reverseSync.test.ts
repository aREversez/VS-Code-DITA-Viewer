import * as assert from 'assert';
import {
  createFollowEchoGuard,
  FOLLOW_ECHO_MS,
  isTopicSourcePath,
  readReverseSync,
  resolveReverseTarget,
  REVERSE_SYNC_KEY,
  SyncPanel,
  trailingDebounce,
  writeReverseSync,
} from '../../editor/reverseSync';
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

describe('reverse sync switch', () => {
  it('is off until turned on, per map', () => {
    const s = store();
    assert.strictEqual(readReverseSync(s, uri('a')), false);
    writeReverseSync(s, uri('a'), true);
    assert.strictEqual(readReverseSync(s, uri('a')), true);
    assert.strictEqual(readReverseSync(s, uri('b')), false);
    writeReverseSync(s, uri('a'), false);
    assert.strictEqual(readReverseSync(s, uri('a')), false);
  });

  it('is stored apart from the source follow switch', () => {
    assert.notStrictEqual(REVERSE_SYNC_KEY, 'ditaViewer.sourceFollowByUri');
  });

  it('reads a corrupt stored value as off', () => {
    const s = store();
    s.data[REVERSE_SYNC_KEY] = { a: 'yes' };
    assert.strictEqual(readReverseSync(s, uri('a')), false);
  });
});

describe('isTopicSourcePath', () => {
  it('takes topics and nothing else', () => {
    assert.strictEqual(isTopicSourcePath('/w/a.dita'), true);
    assert.strictEqual(isTopicSourcePath('/w/A.DITA'), true);
    assert.strictEqual(isTopicSourcePath('/w/a.xml'), true);
    assert.strictEqual(isTopicSourcePath('/w/a.ditamap'), false);
    assert.strictEqual(isTopicSourcePath('/w/a.md'), false);
    assert.strictEqual(isTopicSourcePath('/w/a.dita.bak'), false);
  });
});

const panel = (id: string, over: Partial<SyncPanel> & { pages?: Record<string, string> } = {}): SyncPanel => {
  const { pages = { '/w/t.dita': '/w/t.dita' }, ...rest } = over;
  return {
    id,
    visible: true,
    enabled: true,
    inSiteMode: true,
    active: false,
    lastActive: 0,
    currentPage: '/w/other.dita',
    pageFor: (p) => pages[p],
    ...rest,
  };
};

describe('resolveReverseTarget', () => {
  it('moves a visible, enabled site panel whose map contains the file', () => {
    const p = panel('a');
    const r = resolveReverseTarget('/w/t.dita', [p]);
    assert.strictEqual(r?.panel.id, 'a');
    assert.strictEqual(r?.page, '/w/t.dita');
  });

  it('uses the manifest spelling of the page, not the editor path', () => {
    const p = panel('a', { pages: { '/W/T.dita': '/w/t.dita' } });
    assert.strictEqual(resolveReverseTarget('/W/T.dita', [p])?.page, '/w/t.dita');
  });

  it('leaves out hidden, disabled and non-site panels, and maps without the file', () => {
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [panel('a', { visible: false })]), undefined);
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [panel('a', { enabled: false })]), undefined);
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [panel('a', { inSiteMode: false })]), undefined);
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [panel('a', { pages: {} })]), undefined);
  });

  it('does nothing for a file that is not a topic', () => {
    const p = panel('a', { pages: { '/w/m.ditamap': '/w/m.ditamap' } });
    assert.strictEqual(resolveReverseTarget('/w/m.ditamap', [p]), undefined);
  });

  it('does nothing when the page is already on screen', () => {
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [panel('a', { currentPage: '/w/t.dita' })]), undefined);
  });

  it('does not try a second panel when the chosen one already shows the page', () => {
    const chosen = panel('a', { active: true, currentPage: '/w/t.dita' });
    const other = panel('b', { lastActive: 9 });
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [other, chosen]), undefined);
  });

  it('prefers the active panel, then the most recently active', () => {
    const old = panel('old', { lastActive: 1 });
    const recent = panel('recent', { lastActive: 5 });
    const active = panel('active', { active: true, lastActive: 2 });
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [old, recent])?.panel.id, 'recent');
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [recent, active, old])?.panel.id, 'active');
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [recent, old])?.panel.id, 'recent');
  });

  it('ignores a better-ranked panel that does not qualify', () => {
    const hiddenActive = panel('h', { active: true, visible: false });
    const plain = panel('p');
    assert.strictEqual(resolveReverseTarget('/w/t.dita', [hiddenActive, plain])?.panel.id, 'p');
  });
});

describe('follow echo guard', () => {
  let t = 0;
  const guard = () => createFollowEchoGuard(() => t);
  beforeEach(() => { t = 1000; });

  it('knows nothing about a file it was never told of', () => {
    assert.strictEqual(guard().isEcho('/w/a.dita'), false);
  });

  it('click A, click B, A\'s source opens late: the open of A is an echo, a real switch to B is not', () => {
    const g = guard();
    // A's open starts and is slow; B's waits behind it (latestOnly) and has not begun.
    g.begin('/w/a.dita');
    t += 400;
    assert.strictEqual(g.isEcho('/w/a.dita'), true, 'A\'s source becoming active while its open runs');
    assert.strictEqual(g.isEcho('/w/b.dita'), false, 'B has not started');
    g.end('/w/a.dita');
    g.begin('/w/b.dita');
    // A's editor event arrives just after its open finished.
    assert.strictEqual(g.isEcho('/w/a.dita'), true);
    g.end('/w/b.dita');
    assert.strictEqual(g.isEcho('/w/b.dita'), true);
  });

  it('forgets a file whose window has passed without being asked about it again', () => {
    const g = guard();
    for (const f of ['a', 'b', 'c']) {
      g.begin(`/w/${f}.dita`);
      g.end(`/w/${f}.dita`);
    }
    assert.strictEqual(g.remembered(), 3);
    t += FOLLOW_ECHO_MS + 1;
    // Nobody ever asks about a, b or c again; the next follow to end sweeps them.
    g.begin('/w/d.dita');
    g.end('/w/d.dita');
    assert.strictEqual(g.remembered(), 1, 'only the file that just ended is still inside its window');
  });

  it('stops being an echo once the window has passed', () => {
    const g = guard();
    g.begin('/w/a.dita');
    g.end('/w/a.dita');
    t += FOLLOW_ECHO_MS - 1;
    assert.strictEqual(g.isEcho('/w/a.dita'), true);
    t += 2;
    assert.strictEqual(g.isEcho('/w/a.dita'), false);
    assert.strictEqual(g.isEcho('/w/a.dita'), false, 'and stays so');
  });

  it('counts overlapping opens of the same file', () => {
    const g = guard();
    g.begin('/w/a.dita');
    g.begin('/w/a.dita');
    g.end('/w/a.dita');
    t += FOLLOW_ECHO_MS + 5;
    assert.strictEqual(g.isEcho('/w/a.dita'), true, 'one open still runs');
    g.end('/w/a.dita');
    t += FOLLOW_ECHO_MS + 5;
    assert.strictEqual(g.isEcho('/w/a.dita'), false);
  });
});

describe('trailingDebounce', () => {
  const fake = () => {
    let next = 1;
    const timers = new Map<number, () => void>();
    return {
      timers,
      scheduler: {
        set: (fn: () => void) => { timers.set(next, fn); return next++; },
        clear: (h: unknown) => { timers.delete(h as number); },
      },
      fire: () => { const fns = [...timers.values()]; timers.clear(); fns.forEach((f) => f()); },
    };
  };

  it('runs once, with the last value of a burst', () => {
    const f = fake();
    const seen: string[] = [];
    const d = trailingDebounce((v: string) => seen.push(v), 150, f.scheduler);
    d('a'); d('b'); d('c');
    assert.deepStrictEqual(seen, []);
    f.fire();
    assert.deepStrictEqual(seen, ['c']);
    f.fire();
    assert.deepStrictEqual(seen, ['c']);
  });

  it('cancel drops what is waiting', () => {
    const f = fake();
    const seen: string[] = [];
    const d = trailingDebounce((v: string) => seen.push(v), 150, f.scheduler);
    d('a');
    d.cancel();
    f.fire();
    assert.deepStrictEqual(seen, []);
  });
});
