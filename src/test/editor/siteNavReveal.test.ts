import * as assert from 'assert';
import { getSiteNavClickHandlerScript, getSiteNavRevealScript } from '../../editor/ditaRenderUtils';

/**
 * "Locate in Map" into a map with hundreds of rows used to open the right page
 * and leave the sidebar scrolled to the top, the highlighted row far below the
 * fold; where the sidebar did scroll (a page switch), `scrollIntoView({block:
 * 'nearest'})` stopped at the scroll container's edge, under the sticky search
 * box. These tests cover the decision (rectangles in, scroll distance out), the
 * DOM glue (which scroller, what covers it), and that opening a page runs it.
 */

interface Rect { top: number; bottom: number; height: number }
const rect = (top: number, bottom: number): Rect => ({ top, bottom, height: bottom - top });

interface Reveal {
  siteNavRevealDelta(rowTop: number, rowBottom: number, viewTop: number, viewBottom: number, coverBottom: number): number;
  revealSiteNavRow(link: unknown): void;
}

interface FakeScroller {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  overflowY: string;
  parentElement: unknown;
  getBoundingClientRect(): Rect;
  querySelector(sel: string): unknown;
}

interface ScrollerOpts { scrollTop?: number; scrollHeight?: number; clientHeight?: number; rect?: Rect; coverBottom?: number }

/** A scrolling sidebar; with coverBottom, it has a sticky search box that reaches that far down. */
function makeScroller(o: ScrollerOpts = {}): FakeScroller {
  const r = o.rect ?? rect(0, 400);
  return {
    scrollTop: o.scrollTop ?? 0,
    scrollHeight: o.scrollHeight ?? 5000,
    clientHeight: o.clientHeight ?? 400,
    overflowY: 'auto',
    parentElement: null,
    getBoundingClientRect: () => r,
    querySelector: (sel) => (sel === '[role="search"]' && o.coverBottom !== undefined
      ? { overflowY: 'visible', position: 'sticky', getBoundingClientRect: () => rect(r.top, o.coverBottom as number) }
      : null),
  };
}

/** A link inside `scroller`, at viewport rect `row`, with the given fold ancestors to open. */
function makeLink(scroller: FakeScroller | null, row: Rect, opened: string[] = []) {
  const item = { id: 'item' };
  const link = {
    parentElement: scroller,
    getBoundingClientRect: () => row,
    closest: (sel: string) => (sel === '.site-nav-item' ? item : null),
    __opened: opened,
  };
  return { link, item };
}

function load(opened: unknown[] = []): Reveal {
  const win = {
    getComputedStyle: (el: { overflowY?: string; position?: string }) => ({ overflowY: el.overflowY ?? 'visible', position: el.position ?? 'static' }),
  };
  const factory = new Function(
    'window', 'expandSiteNavAncestorsOf',
    `${getSiteNavRevealScript()}\nreturn { siteNavRevealDelta: siteNavRevealDelta, revealSiteNavRow: revealSiteNavRow };`,
  ) as (w: unknown, e: unknown) => Reveal;
  return factory(win, (item: unknown) => { opened.push(item); });
}

describe('siteNavRevealDelta', () => {
  const { siteNavRevealDelta: delta } = load();

  it('does nothing for a row that is fully visible', () => {
    assert.strictEqual(delta(100, 124, 0, 400, 0), 0);
  });

  it('centres a row that is far below the fold (the large-map case: the sidebar used to stay at the top)', () => {
    // viewport 0..400, row at 3000..3024: its centre (3012) has to land on the viewport centre (200).
    assert.strictEqual(delta(3000, 3024, 0, 400, 0), 2812);
  });

  it('scrolls up for a row above the viewport', () => {
    assert.strictEqual(delta(-900, -876, 0, 400, 0), -1088);
  });

  it('treats a row under the sticky search box as hidden (what scrollIntoView nearest got wrong)', () => {
    // search box covers 0..60; the row at 20..44 is inside the viewport but not visible.
    assert.notStrictEqual(delta(20, 44, 0, 400, 60), 0);
    // centred in the part that is visible, 60..400 (centre 230): row centre 32 -> -198.
    assert.strictEqual(delta(20, 44, 0, 400, 60), -198);
  });

  it('leaves a row alone that sits just below the sticky box', () => {
    assert.strictEqual(delta(60, 84, 0, 400, 60), 0);
  });

  it('aligns a row taller than the visible part to its top', () => {
    assert.strictEqual(delta(500, 1000, 0, 400, 60), 440);
  });

  it('does nothing when the cover leaves no visible part', () => {
    assert.strictEqual(delta(500, 524, 0, 400, 400), 0);
  });
});

describe('revealSiteNavRow', () => {
  it('scrolls the sidebar so a row far down the list ends up in view', () => {
    const sc = makeScroller();
    const { link } = makeLink(sc, rect(3000, 3024));
    load().revealSiteNavRow(link);
    assert.strictEqual(sc.scrollTop, 2812);
  });

  it('keeps a sticky search box from covering the row', () => {
    const sc = makeScroller({ coverBottom: 60, scrollTop: 500 });
    // inside the viewport (20..44) but under the search box (0..60): scrolled up so it is centred below it.
    const { link } = makeLink(sc, rect(20, 44));
    load().revealSiteNavRow(link);
    assert.strictEqual(sc.scrollTop, 500 - 198);
  });

  it('opens the collapsed branches above the row first', () => {
    const sc = makeScroller();
    const { link, item } = makeLink(sc, rect(100, 124));
    const opened: unknown[] = [];
    load(opened).revealSiteNavRow(link);
    assert.deepStrictEqual(opened, [item]);
  });

  it('leaves a sidebar that is not shown (zero height) alone', () => {
    const sc = makeScroller({ rect: rect(0, 0) });
    const { link } = makeLink(sc, rect(3000, 3024));
    load().revealSiteNavRow(link);
    assert.strictEqual(sc.scrollTop, 0);
  });

  it('skips an ancestor that does not overflow and scrolls the one that does (webhelp: .site-nav inside #wh_publication_toc)', () => {
    const outer = makeScroller();
    const inner = makeScroller({ scrollHeight: 400, clientHeight: 400 });
    inner.parentElement = outer;
    const { link } = makeLink(inner, rect(3000, 3024));
    load().revealSiteNavRow(link);
    assert.strictEqual(inner.scrollTop, 0);
    assert.strictEqual(outer.scrollTop, 2812);
  });

  it('does nothing, and does not throw, with no link or no scrolling ancestor', () => {
    const r = load();
    assert.doesNotThrow(() => r.revealSiteNavRow(null));
    assert.doesNotThrow(() => r.revealSiteNavRow(makeLink(null, rect(0, 10)).link));
  });
});

describe('opening a site page reveals its sidebar row', () => {
  interface L { classList: { contains(c: string): boolean; add(c: string): void; remove(c: string): void }; getAttribute(n: string): string | null; closest(sel: string): unknown }
  function setup(activeTarget: string | null) {
    const mk = (t: string, active: boolean): L => {
      const classes = new Set(['site-nav-link']);
      if (active) classes.add('active');
      const el: L = {
        classList: { contains: (c) => classes.has(c), add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
        getAttribute: (n) => (n === 'data-site-target' ? t : null),
        closest: (s) => (s === '.site-nav-link' ? el : null),
      };
      return el;
    };
    const links = ['/a', '/b', '/c'].map((t) => mk(t, t === activeTarget));
    const revealed: string[] = [];
    const timers: Array<() => void> = [];
    const document = {
      addEventListener: () => undefined,
      querySelectorAll: (sel: string) => (sel === '.site-nav-link' ? links : []),
      querySelector: (sel: string) => (sel === '.site-nav-link.active' ? links.find((l) => l.classList.contains('active')) ?? null : null),
      getElementById: () => null,
    };
    const vscode = { postMessage: () => undefined, getState: () => undefined, setState: () => undefined };
    const script = getSiteNavClickHandlerScript({ switchSitePageMsgType: 'switchSitePage' });
    const api = new Function(
      'document', 'window', 'vscode', 'setTimeout', 'revealSiteNavRow',
      `${script}\nreturn { fromHost: function(t) { showSitePageFromHost(t); } };`,
    )(document, { addEventListener: () => undefined }, vscode, (fn: () => void) => { timers.push(fn); return 0; },
      (l: L) => revealed.push(l.getAttribute('data-site-target') as string)) as { fromHost(t: string): void };
    const flush = () => { while (timers.length) timers.shift()!(); };
    return { api, flush, revealed };
  }

  it('on first load, scrolls to the row the page opened on', () => {
    const s = setup('/c');
    s.flush();
    assert.deepStrictEqual(s.revealed, ['/c']);
  });

  it('on a page that is not in the sidebar, reveals nothing', () => {
    const s = setup(null);
    s.flush();
    assert.deepStrictEqual(s.revealed, []);
  });

  it('on a page switch, reveals the row of the new page', () => {
    const s = setup('/a');
    s.flush();
    s.revealed.length = 0;
    s.api.fromHost('/b');
    assert.deepStrictEqual(s.revealed, ['/b']);
  });
});
