import * as assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { hostPath } from '../../hostPath';
import { readSourceText } from '@dita-viewer/core/internal';
import {
  MapMembershipIndex,
  directReferences,
  topicMembership,
  traceRootMaps,
} from '../../editor/mapMembershipIndex';

const lower = (p: string): string => p.toLowerCase();

const map = (body: string, title = ''): string =>
  `<?xml version="1.0"?>\n<map>${title ? `<title>${title}</title>` : ''}${body}</map>`;

describe('traceRootMaps', () => {
  const parents = (relation: Record<string, string[]>) => (m: string) => relation[m] ?? [];

  it('keeps a map nothing references as its own root', () => {
    assert.deepStrictEqual(traceRootMaps(['a'], parents({}), lower), [{ root: 'a', via: ['a'] }]);
  });

  it('follows a chain of submaps to the top and remembers where the topic sat', () => {
    const roots = traceRootMaps(['leaf'], parents({ leaf: ['mid'], mid: ['top'] }), lower);
    assert.deepStrictEqual(roots, [{ root: 'top', via: ['leaf'] }]);
  });

  it('lists every root of a submap shared by two publications', () => {
    const roots = traceRootMaps(['sub'], parents({ sub: ['one', 'two'] }), lower);
    assert.deepStrictEqual(roots, [{ root: 'one', via: ['sub'] }, { root: 'two', via: ['sub'] }]);
  });

  it('merges two direct maps that meet at one root', () => {
    const roots = traceRootMaps(['x', 'y'], parents({ x: ['top'], y: ['top'] }), lower);
    assert.deepStrictEqual(roots, [{ root: 'top', via: ['x', 'y'] }]);
  });

  it('terminates on a cycle and falls back to the direct map', () => {
    const roots = traceRootMaps(['a'], parents({ a: ['b'], b: ['a'] }), lower);
    assert.deepStrictEqual(roots, [{ root: 'a', via: ['a'] }]);
  });

  it('finds the root above a cycle', () => {
    const roots = traceRootMaps(['a'], parents({ a: ['b'], b: ['a', 'top'] }), lower);
    assert.deepStrictEqual(roots, [{ root: 'top', via: ['a'] }]);
  });

  it('treats a map that references only itself as a root', () => {
    assert.deepStrictEqual(traceRootMaps(['a'], parents({ a: ['A'] }), lower), [{ root: 'a', via: ['a'] }]);
  });
});

describe('MapMembershipIndex', () => {
  let dir: string;
  let parsed: string[];

  const file = (name: string, content: string): string => {
    const path = join(dir, name);
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, content);
    return path;
  };
  const index = (pathOps = hostPath): MapMembershipIndex =>
    new MapMembershipIndex({ resolveKeyFor: (p) => { parsed.push(p); return () => undefined; } }, pathOps);
  const rootsOf = (i: MapMembershipIndex, paths: string[], topic: string): string[] =>
    topicMembership(i.load(paths), topic, i.key).roots.map((r) => r.root);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-membership-'));
    parsed = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reports direct references with the map title, and a submap as referenced by its parent', () => {
    const sub = file('sub.ditamap', map('<topicref href="t.dita" navtitle="In sub"/>'));
    const top = file('top.ditamap', map('<mapref href="sub.ditamap"/>', 'Top'));
    const i = index();
    const maps = i.load([top, sub]);
    assert.deepStrictEqual(directReferences(maps, sub, i.key), [{ mapPath: top, mapTitle: 'Top', entryTitle: 'sub.ditamap' }]);
    assert.deepStrictEqual(directReferences(maps, join(dir, 't.dita'), i.key), [{ mapPath: sub, mapTitle: 'sub.ditamap', entryTitle: 'In sub' }]);
  });

  it('traces a topic reached through a submap to the root map, with hrefs relative to each map', () => {
    const topic = join(dir, 'topics', 'a b.dita');
    const sub = file('maps/sub.ditamap', map('<topicref href="../topics/a%20b.dita#id"/>'));
    const top = file('top.ditamap', map('<topicref href="maps/sub.ditamap" format="ditamap"/>'));
    const i = index();
    const m = topicMembership(i.load([sub, top]), topic, i.key);
    assert.deepStrictEqual(m.roots, [{ root: top, via: [sub] }]);
    assert.ok(m.contains(top) && m.contains(sub));
    assert.ok(m.encloses(top, sub) && !m.encloses(sub, top));
  });

  it('does not count resource-only references, direct or through a submap, as showing the topic', () => {
    const topic = join(dir, 't.dita');
    const keys = file('keys.ditamap', map('<keydef keys="k" href="t.dita"/>'));
    const pages = file('pages.ditamap', map('<topicref href="t.dita"/>'));
    const viaKeydef = file('kd.ditamap', map('<keydef keys="m" href="pages.ditamap" format="ditamap"/>'));
    const viaRole = file('role.ditamap', map('<mapref href="pages.ditamap" processing-role="resource-only"/>'));
    const i = index();
    const m = topicMembership(i.load([keys, viaKeydef, viaRole]), topic, i.key);
    assert.deepStrictEqual(m.roots, []);
    assert.ok(m.referenced);
    assert.deepStrictEqual(rootsOf(i, [keys, pages, viaKeydef, viaRole], topic), [pages]);
    assert.strictEqual(directReferences(i.load([keys]), topic, i.key).length, 1, 'the reference command still lists it');
  });

  it('matches paths that differ only in case and separators where the file system ignores case', () => {
    const top = file('top.ditamap', map('<topicref href="Topics\\Intro.dita"/>'));
    const insensitive = index({ ...hostPath, caseSensitive: false });
    assert.deepStrictEqual(rootsOf(insensitive, [top], join(dir, 'topics', 'intro.dita')), [top]);
    const sensitive = index({ ...hostPath, caseSensitive: true });
    assert.deepStrictEqual(rootsOf(sensitive, [top], join(dir, 'topics', 'intro.dita')), []);
  });

  it('reads each map once, and again only after it changes', () => {
    const a = file('a.ditamap', map('<topicref href="t.dita"/>'));
    const b = file('b.ditamap', map(''));
    const i = index();
    i.load([a, b]);
    i.load([a, b]);
    assert.deepStrictEqual(parsed, [a, b]);
    writeFileSync(b, map('<topicref href="t.dita"/>'));
    i.changed(b);
    assert.deepStrictEqual(rootsOf(i, [a, b], join(dir, 't.dita')), [a, b]);
    assert.deepStrictEqual(parsed, [a, b, b]);
  });

  it('ignores a change to a file no map was built from', () => {
    const a = file('a.ditamap', map('<topicref href="t.dita"/>'));
    const i = index();
    i.load([a]);
    i.changed(join(dir, 't.dita'));
    i.load([a]);
    assert.deepStrictEqual(parsed, [a]);
  });

  it('forgets a map that is no longer listed', () => {
    const a = file('a.ditamap', map(''));
    const i = index();
    i.load([a]);
    i.load([]);
    i.load([a]);
    assert.deepStrictEqual(parsed, [a, a]);
  });

  it('re-reads the maps at and below a folder where a new ditamap appears, and only those', () => {
    const above = file('above.ditamap', map(''));
    const below = file('x/y/below.ditamap', map(''));
    const i = index();
    i.load([above, below]);
    i.created(join(dir, 'x', 'new.ditamap'));
    i.load([above, below]);
    assert.deepStrictEqual(parsed, [above, below, below]);
    i.created(join(dir, 'x', 'new.dita'));
    i.load([above, below]);
    assert.strictEqual(parsed.length, 3, 'a new topic changes no map');
  });

  it('drops a deleted map and everything under a deleted folder', () => {
    const a = file('a.ditamap', map(''));
    const b = file('x/b.ditamap', map(''));
    const i = index();
    i.load([a, b]);
    i.deleted(join(dir, 'x'));
    i.load([a, b]);
    assert.deepStrictEqual(parsed, [a, b, b]);
    i.deleted(a);
    i.load([a, b]);
    assert.deepStrictEqual(parsed, [a, b, b, a]);
  });

  it('keeps an unparsable map out until it changes', () => {
    const bad = file('bad.ditamap', '<map><topicref');
    const i = index();
    assert.deepStrictEqual(i.load([bad]), []);
    writeFileSync(bad, map('<topicref href="t.dita"/>'));
    assert.deepStrictEqual(i.load([bad]), [], 'not retried without an event');
    i.changed(bad);
    assert.strictEqual(i.load([bad]).length, 1);
  });

  it('clear and forget make the next load read again', () => {
    const a = file('a.ditamap', map(''));
    const i = index();
    i.load([a]);
    i.clear();
    i.load([a]);
    i.forget(a);
    i.load([a]);
    assert.deepStrictEqual(parsed, [a, a, a]);
  });

  it('forgetUnwatched re-reads the maps built from a source no watcher covers, and only those', () => {
    const plain = file('plain.ditamap', map(''));
    const exotic = file('exotic.ditamap', map(''));
    file('keys.xml', map('')); // the folder watcher hears nothing about .xml
    const i = new MapMembershipIndex({
      resolveKeyFor: (p) => {
        parsed.push(p);
        if (p === exotic) readSourceText(join(dir, 'keys.xml')); // its key space was built from the unwatched file
        return () => undefined;
      },
    });
    i.load([plain, exotic]);
    i.forgetUnwatched(() => true);
    i.load([plain, exotic]);
    assert.deepStrictEqual(parsed, [plain, exotic], 'every source watched: nothing re-read');
    i.forgetUnwatched((s) => /\.ditamap$/i.test(s));
    i.load([plain, exotic]);
    assert.deepStrictEqual(parsed, [plain, exotic, exotic], 'keys.xml is outside the watcher, so the map built from it is re-read');
  });
});
