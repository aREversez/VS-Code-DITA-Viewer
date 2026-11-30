import { strict as assert } from 'assert';
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { renderBookXml } from '../src/bookRender';
import { renderSiteXml } from '../src/siteRender';
import { collectText, renderTopicXml } from '../src/editor/topicRender';
import { parseDita, parseDitamap, preprocessEntities } from '../src/parser/ditaParser';
import {
  PROFILE_ATTRS,
  ditavalAction,
  ditavalFlagFor,
  ditavalProfileAttrs,
  isEmptyFilter,
  isExcluded,
  parseDitaval,
  profileGroups,
  profileKey,
  profileValuesOf,
  profileValuesOfKeys,
  pruneExcluded,
} from '../src/profiling';
import type { ProfileFilter } from '../src/profiling';

const ditaval = (body: string): ProfileFilter => ({ ditaval: parseDitaval(`<val>${body}</val>`) });
const hidden = (...pairs: string[]): ProfileFilter => ({ hidden: new Set(pairs) });

describe('parseDitaval', () => {
  it('reads include, exclude, flag and passthrough rules, with and without a value', () => {
    const d = parseDitaval(
      '<val><prop att="audience" val="a" action="exclude"/><prop att="audience" val="b" action="include"/>' +
        '<prop att="platform" action="exclude"/><prop att="product" val="p" action="flag"/>' +
        '<prop att="otherprops" val="o" action="passthrough"/></val>',
    );
    assert.equal(d.error, undefined);
    assert.deepEqual(d.rules, [
      { att: 'audience', val: 'a', action: 'exclude' },
      { att: 'audience', val: 'b', action: 'include' },
      { att: 'platform', action: 'exclude' },
      { att: 'product', val: 'p', action: 'flag' },
      { att: 'otherprops', val: 'o', action: 'passthrough' },
    ]);
  });

  it('ignores props that name no action or a bad one', () => {
    const d = parseDitaval('<val><prop att="audience" val="y"/><prop action="shred"/><prop att="audience" val="z" action="shred"/></val>');
    assert.deepEqual(d.rules, []);
    assert.equal(d.defaultAction, undefined);
    assert.equal(d.error, undefined);
  });

  // DITA 1.3.2 langRef/ditaval/ditaval-prop: "A prop element with no att attribute specified sets a
  // default action for every prop element"; DITA-OT keeps it under one DEFAULT key (DitaValReader.readProp,
  // att == null), whatever val says, and the last one wins.
  it('reads a prop with no att as the global default, apart from the rules', () => {
    const d = parseDitaval('<val><prop action="exclude"/><prop att="audience" val="a" action="include"/></val>');
    assert.deepEqual(d.rules, [{ att: 'audience', val: 'a', action: 'include' }]);
    assert.equal(d.defaultAction, 'exclude');
  });

  it('ignores the val of a prop with no att, and lets the last one win', () => {
    assert.equal(parseDitaval('<val><prop val="x" action="exclude"/></val>').defaultAction, 'exclude');
    assert.equal(parseDitaval('<val><prop action="exclude"/><prop action="include"/></val>').defaultAction, 'include');
  });

  it('keeps the rules before a well-formedness error and reports it, without throwing', () => {
    const d = parseDitaval('<val><prop att="audience" val="a" action="exclude"/><prop att="audience" val="b" action="exclude"></val>');
    assert.ok(d.error, 'an error is reported');
    assert.deepEqual(d.rules[0], { att: 'audience', val: 'a', action: 'exclude' });
    assert.ok(!d.rules.some((r) => r.val === 'later'));
  });

  it('survives text that is not XML at all', () => {
    const d = parseDitaval('not xml');
    assert.deepEqual(d.rules, []);
  });

  it('reads the fixture style: comments and a prolog', () => {
    const d = parseDitaval('<?xml version="1.0" encoding="UTF-8"?>\n<val>\n<!-- 注释 -->\n<prop att="audience" val="internal" action="exclude"/>\n</val>');
    assert.equal(d.rules.length, 1);
  });
});

describe('ditavalAction', () => {
  const d = parseDitaval(
    '<val><prop att="audience" action="exclude"/><prop att="audience" val="admin" action="include"/><prop att="status" val="draft" action="exclude"/></val>',
  );

  it('prefers the rule for the value, then the attribute default, then include', () => {
    assert.equal(ditavalAction(d, 'audience', 'admin'), 'include');
    assert.equal(ditavalAction(d, 'audience', 'guest'), 'exclude');
    assert.equal(ditavalAction(d, 'platform', 'linux'), 'include');
    assert.equal(ditavalAction(undefined, 'audience', 'guest'), 'include');
  });

  it('never acts on attributes DITA-OT does not filter on', () => {
    assert.equal(ditavalAction(d, 'status', 'draft'), 'include');
  });
});

// The worked example of DITA 1.3.2 langRef/ditaval/ditaval-val: a global default of exclude, then include
// for a few values. "any property value not otherwise defined in this file evaluates to exclude."
describe('the global default of a .ditaval (a prop with no att)', () => {
  const spec = ditaval(
    '<prop action="exclude"/><prop action="include" att="audience" val="everybody"/><prop action="include" att="audience" val="novice"/>' +
      '<prop action="include" att="product" val="productA"/><prop action="include" att="product" val="productB"/>',
  );

  it('excludes a value the file does not mention, on any filterable attribute', () => {
    assert.equal(ditavalAction(spec.ditaval, 'audience', 'expert'), 'exclude');
    assert.equal(ditavalAction(spec.ditaval, 'platform', 'linux'), 'exclude');
    assert.equal(ditavalAction(spec.ditaval, 'region', 'emea'), 'exclude');
  });

  it('keeps a value the file includes, and one an attribute default includes', () => {
    assert.equal(ditavalAction(spec.ditaval, 'audience', 'novice'), 'include');
    const withAttDefault = parseDitaval('<val><prop action="exclude"/><prop att="platform" action="include"/></val>');
    assert.equal(ditavalAction(withAttDefault, 'platform', 'linux'), 'include');
  });

  it('never reaches the attributes a .ditaval does not act on', () => {
    for (const att of ['base', 'importance', 'rev', 'status']) assert.equal(ditavalAction(spec.ditaval, att, 'x'), 'include', att);
  });

  it('removes an element all of whose values are unmentioned, and keeps one with any included value', () => {
    assert.equal(isExcluded({ audience: ['expert'] }, spec), true);
    assert.equal(isExcluded({ audience: ['expert', 'novice'] }, spec), false);
    assert.equal(isExcluded({ audience: ['novice'], platform: ['linux'] }, spec), true, 'platform has no included value');
    assert.equal(isExcluded({ audience: ['everybody'], product: ['productA'] }, spec), false);
  });

  it('leaves an element with no profiling values alone', () => {
    assert.equal(isExcluded({}, spec), false);
    assert.equal(isExcluded(profileValuesOf({ id: 'x', outputclass: 'y' }), spec), false);
  });

  it('is a filter that acts, though it has no exclude rule', () => {
    assert.equal(isEmptyFilter(spec), false);
    assert.equal(isEmptyFilter({ ditaval: parseDitaval('<val><prop action="exclude"/></val>') }), false);
  });

  it('a default of include, flag or passthrough removes nothing', () => {
    for (const action of ['include', 'flag', 'passthrough']) {
      const f = ditaval(`<prop action="${action}"/>`);
      assert.equal(isEmptyFilter(f), true, action);
      assert.equal(isExcluded({ audience: ['a'] }, f), false, action);
    }
  });

  it('hand-picked values still combine with it', () => {
    const both: ProfileFilter = { ditaval: spec.ditaval, hidden: new Set([profileKey('audience', 'novice')]) };
    assert.equal(isExcluded({ audience: ['novice'] }, both), true);
  });

  it('prunes a topicref carrying only unmentioned values, with its children', () => {
    const root = parseDitamap(
      preprocessEntities(
        '<map><topicref href="a.dita"/><topicref href="b.dita" audience="expert"><topicref href="b1.dita"/></topicref>' +
          '<topicref href="c.dita" audience="novice"/></map>',
      ),
    ).root;
    assert.equal(pruneExcluded(root, spec), 1);
    const hrefs: string[] = [];
    const walk = (n: typeof root): void => {
      if (n.attributes?.href) hrefs.push(n.attributes.href);
      n.children.forEach(walk);
    };
    walk(root);
    assert.deepEqual(hrefs, ['a.dita', 'c.dita']);
  });
});

describe('profileValuesOf', () => {
  it('splits every attribute on whitespace and ignores empty ones', () => {
    assert.deepEqual(profileValuesOf({ audience: ' a  b ', platform: 'linux', product: '  ' }), {
      audience: ['a', 'b'],
      platform: ['linux'],
    });
    assert.deepEqual(profileValuesOf(undefined), {});
    assert.deepEqual(profileValuesOf({ id: 'x', outputclass: 'y' }), {});
  });

  it('expands props="name(value ...)" into the specialised attribute and keeps bare values on props', () => {
    assert.deepEqual(profileValuesOf({ props: 'audience(admin guest) platform(linux) internal-only' }), {
      audience: ['admin', 'guest'],
      platform: ['linux'],
      props: ['internal-only'],
    });
  });

  it('adds generalised values to the attribute they specialise', () => {
    // Order within an attribute carries no meaning; only the set of values does.
    assert.deepEqual(profileValuesOf({ audience: 'a', props: 'audience(b)' }).audience.sort(), ['a', 'b']);
  });
});

describe('profileValuesOfKeys', () => {
  it('reads what the renderer writes, in the renderer\'s own encoding', () => {
    assert.deepEqual(profileValuesOfKeys('audience:admin,audience:a%20b,platform:linux'), {
      audience: ['admin', 'a', 'b'],
      platform: ['linux'],
    });
    assert.deepEqual(profileValuesOfKeys(null), {});
    assert.deepEqual(profileValuesOfKeys(''), {});
    assert.deepEqual(profileValuesOfKeys('broken,%E0%A4%A:x,:x'), {});
  });

  it('rejoins a props group the renderer split on its inner space', () => {
    assert.deepEqual(profileValuesOfKeys('props:audience(admin,props:guest)'), { audience: ['admin', 'guest'] });
  });

  // The renderer is a verbatim copy and cannot export its attribute list, so
  // this is what keeps PROFILE_ATTRS honest.
  it('agrees with the real renderer for every profiling attribute, including a split props group', () => {
    const attrs: Record<string, string> = {
      platform: 'linux mac',
      product: 'pro',
      audience: 'admin',
      otherprops: 'beta',
      deliveryTarget: 'pdf',
      base: 'core',
      importance: 'high',
      rev: '2',
      status: 'changed',
      props: 'region(emea apac) plain',
    };
    const attrText = Object.entries(attrs)
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
    const { html } = renderTopicXml({
      xml: `<topic id="t"><title>T</title><body><p ${attrText}>text</p></body></topic>`,
      docDir: __dirname,
      keyMap: new Map(),
      asWebviewUri: (p) => p,
      headingLevel: 1,
    });
    const match = /data-profile-keys="([^"]*)"/.exec(html);
    assert.ok(match, 'the profiled paragraph carries data-profile-keys');
    const fromHtml = profileValuesOfKeys(match[1].replace(/&amp;/g, '&'));
    assert.deepEqual(fromHtml, profileValuesOf(attrs));
    for (const name of PROFILE_ATTRS) {
      assert.ok(name in attrs || name === 'props', `${name} is exercised`);
    }
    assert.ok(Object.keys(fromHtml).length >= PROFILE_ATTRS.length, 'every attribute produced values');
  });
});

describe('isExcluded', () => {
  it('leaves everything when there is no filter or the filter removes nothing', () => {
    assert.equal(isExcluded({ audience: ['a'] }, undefined), false);
    assert.equal(isExcluded({ audience: ['a'] }, {}), false);
    assert.equal(isExcluded({ audience: ['a'] }, ditaval('<prop att="audience" val="a" action="flag"/>')), false);
    assert.equal(isEmptyFilter(undefined), true);
    assert.equal(isEmptyFilter(ditaval('<prop att="audience" val="a" action="include"/>')), true);
    assert.equal(isEmptyFilter(hidden('audience:a')), false);
  });

  it('removes an element whose only value is excluded', () => {
    assert.equal(isExcluded({ audience: ['internal'] }, ditaval('<prop att="audience" val="internal" action="exclude"/>')), true);
  });

  it('keeps an element that has any value which is not excluded', () => {
    const f = ditaval('<prop att="audience" val="internal" action="exclude"/>');
    assert.equal(isExcluded({ audience: ['internal', 'admin'] }, f), false);
  });

  it('applies the attribute default to values without a rule of their own', () => {
    const f = ditaval('<prop att="audience" action="exclude"/><prop att="audience" val="admin" action="include"/>');
    assert.equal(isExcluded({ audience: ['guest'] }, f), true);
    assert.equal(isExcluded({ audience: ['guest', 'admin'] }, f), false);
  });

  it('removes an element when any one attribute removes it', () => {
    const f = ditaval('<prop att="platform" val="windows" action="exclude"/><prop att="audience" val="admin" action="include"/>');
    assert.equal(isExcluded({ platform: ['windows'], audience: ['admin'] }, f), true);
    assert.equal(isExcluded({ platform: ['linux'], audience: ['admin'] }, f), false);
  });

  it('does not touch an element with no value for the filtered attribute', () => {
    assert.equal(isExcluded({}, ditaval('<prop att="audience" action="exclude"/>')), false);
    assert.equal(isExcluded({ platform: ['x'] }, ditaval('<prop att="audience" action="exclude"/>')), false);
  });

  it('filters through a generalised attribute and through bare props values', () => {
    const f = ditaval('<prop att="region" val="emea" action="exclude"/><prop att="props" val="internal-only" action="exclude"/>');
    assert.equal(isExcluded(profileValuesOf({ props: 'region(emea)' }), f), true);
    assert.equal(isExcluded(profileValuesOf({ props: 'region(emea apac)' }), f), false);
    assert.equal(isExcluded(profileValuesOf({ props: 'internal-only' }), f), true);
  });

  it('combines hand-picked values with the file, and lets them reach attributes the file ignores', () => {
    const both: ProfileFilter = {
      ditaval: parseDitaval('<val><prop att="audience" val="a" action="exclude"/></val>'),
      hidden: new Set([profileKey('status', 'draft')]),
    };
    assert.equal(isExcluded({ audience: ['a'] }, both), true);
    assert.equal(isExcluded({ status: ['draft'] }, both), true);
    assert.equal(isExcluded({ status: ['draft', 'final'] }, both), false);
    assert.equal(isExcluded({ audience: ['b'] }, both), false);
  });

  it('applies the same all-values rule to hand-picked values', () => {
    const f = hidden('audience:a');
    assert.equal(isExcluded({ audience: ['a'] }, f), true);
    assert.equal(isExcluded({ audience: ['a', 'b'] }, f), false);
  });
});

describe('profileGroups', () => {
  it('collects every attribute and value once, sorted', () => {
    const groups = profileGroups([
      { platform: ['mac', 'linux'], audience: ['b'] },
      { audience: ['a', 'b'] },
      {},
    ]);
    assert.deepEqual(groups, [
      { att: 'audience', values: ['a', 'b'] },
      { att: 'platform', values: ['linux', 'mac'] },
    ]);
  });

  it('keeps values that are turned off even when nothing carries them any more', () => {
    const groups = profileGroups([{ audience: ['a'] }], ['audience:gone', 'platform:linux', 'nocolon']);
    assert.deepEqual(groups, [
      { att: 'audience', values: ['a', 'gone'] },
      { att: 'platform', values: ['linux'] },
    ]);
  });
});

describe('pruneExcluded', () => {
  const parse = (xml: string) => parseDitamap(preprocessEntities(xml)).root;
  const hrefs = (root: ReturnType<typeof parse>): string[] => {
    const out: string[] = [];
    const walk = (n: typeof root): void => {
      if (n.attributes?.href) out.push(n.attributes.href);
      n.children.forEach(walk);
    };
    walk(root);
    return out;
  };
  const f = ditaval('<prop att="audience" val="internal" action="exclude"/>');

  it('drops a filtered topicref together with its sub-topicrefs', () => {
    const root = parse(
      '<map><topicref href="a.dita"/><topicref href="b.dita" audience="internal"><topicref href="b1.dita"/></topicref><topicref href="c.dita"/></map>',
    );
    assert.equal(pruneExcluded(root, f), 1);
    assert.deepEqual(hrefs(root), ['a.dita', 'c.dita']);
  });

  it('keeps a child that has its own attribute value which is not excluded', () => {
    const root = parse(
      '<map><topicref href="p.dita" audience="admin"><topicref href="k.dita"/><topicref href="x.dita" audience="internal"/></topicref></map>',
    );
    pruneExcluded(root, f);
    assert.deepEqual(hrefs(root), ['p.dita', 'k.dita']);
  });

  it('changes nothing without an active filter', () => {
    const root = parse('<map><topicref href="a.dita" audience="internal"/></map>');
    assert.equal(pruneExcluded(root, undefined), 0);
    assert.equal(pruneExcluded(root, {}), 0);
    assert.deepEqual(hrefs(root), ['a.dita']);
  });
});

describe('map views with a filter', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dita-profiling-'));
  mkdirSync(join(dir, 'topics'));
  const topic = (id: string): string => `<topic id="${id}"><title>T-${id}</title><body><p>text ${id}</p></body></topic>`;
  for (const id of ['one', 'two', 'three']) writeFileSync(join(dir, 'topics', `${id}.dita`), topic(id));
  const xml =
    '<map><title>Guide</title><topicref href="topics/one.dita"/>' +
    '<topicref href="topics/two.dita" audience="internal"/><topicref href="topics/three.dita"/></map>';
  const filter = ditaval('<prop att="audience" val="internal" action="exclude"/>');

  it('book view leaves out the filtered topic and does not list it as a member', () => {
    const all = renderBookXml({ xml, docDir: dir });
    const some = renderBookXml({ xml, docDir: dir, filter });
    assert.equal(all.members.length, 3);
    assert.equal(some.members.length, 2);
    assert.match(all.html, /T-two/);
    assert.doesNotMatch(some.html, /T-two/);
    assert.match(some.html, /T-one/);
    assert.match(some.html, /T-three/);
  });

  it('site view drops the filtered topic from the sidebar and from page order', () => {
    const r = renderSiteXml({ xml, docDir: dir, filter });
    assert.deepEqual(
      r.entries.map((e) => e.title),
      ['T-one', 'T-three'],
    );
    assert.equal(r.members.length, 2);
  });

  it('site view falls back to the first kept topic when the current page was filtered out', () => {
    const two = join(dir, 'topics', 'two.dita');
    const r = renderSiteXml({ xml, docDir: dir, filter, current: two });
    assert.equal(r.current, join(dir, 'topics', 'one.dita'));
  });
});

// Step 8a. The single-topic preview does not filter in the renderer: it stamps
// data-profile-keys and the webview (profilingFilterScript.ts) hides what
// isExcluded says to hide, as the Obsidian preview does. Book and site view
// filter in the host with pruneExcluded. This pins that the two routes keep the
// same elements for the same topic and the same filter, so the topic preview
// needs no filter of its own in the render (and none in its cache key).
describe('single-topic preview filter', () => {
  const topic =
    '<topic id="t"><title>T</title><body>' +
    '<p audience="admin">m1</p><p audience="admin user">m2</p><p platform="linux">m3</p>' +
    '<p platform="windows">m4</p><p props="region(eu)">m5</p><p product="pro" audience="user">m6</p>' +
    '<p status="draft">m7</p><p>m8</p><ul><li platform="linux windows">m9</li></ul><p region="emea">m10</p><p region="apac">m11</p></body></topic>';
  const markers = (text: string): string[] => text.match(/m\d+/g) ?? [];
  const filters: Array<[string, ProfileFilter]> = [
    ['exclude one audience', ditaval('<prop att="audience" val="admin" action="exclude"/>')],
    ['exclude a platform by default, keep linux', ditaval('<prop att="platform" action="exclude"/><prop att="platform" val="linux" action="include"/>')],
    ['exclude a generalised attribute', ditaval('<prop att="region" val="eu" action="exclude"/>')],
    ['two attributes', ditaval('<prop att="audience" val="user" action="exclude"/><prop att="product" val="pro" action="exclude"/>')],
    ['a value the file never acts on', ditaval('<prop att="status" val="draft" action="exclude"/>')],
    ['by hand', hidden('platform:windows', 'status:draft')],
    ['flag only', ditaval('<prop att="audience" val="admin" action="flag"/>')],
    ['a specialization written as its own attribute', ditaval('<prop att="region" val="emea" action="exclude"/>')],
  ];
  for (const [name, filter] of filters) {
    it(`${name}: what the stamps say to hide is what pruneExcluded removes`, () => {
      const extra = ditavalProfileAttrs(filter.ditaval);
      const { html } = renderTopicXml({ xml: topic, docDir: __dirname, keyMap: new Map(), asWebviewUri: (p) => p, headingLevel: 1, extraProfilingAttrs: extra });
      // Each profiled element is `<tag data-profile-keys="..." ...>mN<span class="profiling-label">`.
      const stamped = [...html.matchAll(/data-profile-keys="([^"]*)"[^>]*>(m\d+)/g)];
      const hiddenByStamps = new Set(stamped.filter(([, keys]) => isExcluded(profileValuesOfKeys(keys, extra), filter)).map(([, , m]) => m));
      const all = markers(html.replace(/<[^>]*>/g, ' '));
      const keptByStamps = all.filter((m) => !hiddenByStamps.has(m));
      const doc = parseDita(preprocessEntities(topic));
      pruneExcluded(doc.root, filter);
      assert.deepEqual(keptByStamps, markers(collectText(doc.root)));
    });
  }
  it('the table removes something, or the comparison would be empty', () => {
    const doc = parseDita(preprocessEntities(topic));
    assert.ok(pruneExcluded(doc.root, filters[0][1]) > 0);
  });
});

// Step 8b-1. `att` of a <prop> may name a props specialization, which is an
// attribute of its own name (DITA 1.3 langRef/ditaval/ditaval-prop). The
// attributes the render reader knows are the ten of PROFILE_ATTRS, so the names a
// filter file adds are handed to profileValuesOf, and pruneExcluded takes them
// from the filter itself.
describe('a props specialization written as its own attribute', () => {
  const f = ditaval('<prop att="region" val="emea" action="exclude"/>');

  it('ditavalProfileAttrs lists the names a file adds to the ten known ones', () => {
    assert.deepEqual(ditavalProfileAttrs(undefined), []);
    assert.deepEqual(ditavalProfileAttrs(f.ditaval), ['region']);
    assert.deepEqual(
      ditavalProfileAttrs(ditaval('<prop att="audience" action="exclude"/><prop att="region" action="flag"/><prop att="region" val="x" action="exclude"/><prop att="status" action="exclude"/><prop att="lang" action="exclude"/>').ditaval),
      ['region', 'lang'],
    );
  });

  it('profileValuesOf reads a named attribute written directly, and only a named one', () => {
    assert.deepEqual(profileValuesOf({ region: 'emea apac', audience: 'a' }, ['region']), { audience: ['a'], region: ['emea', 'apac'] });
    assert.deepEqual(profileValuesOf({ region: 'emea' }), {});
    assert.deepEqual(profileValuesOf({ region: 'emea' }, ['lang']), {});
    // a name the ten already cover is not read twice
    assert.deepEqual(profileValuesOf({ audience: 'a' }, ['audience']), { audience: ['a'] });
  });

  it('adds to the values a props group of the same name gives', () => {
    assert.deepEqual(profileValuesOf({ props: 'region(eu)', region: 'emea' }, ['region']), { region: ['eu', 'emea'] });
  });

  it('pruneExcluded removes an element whose directly-written attribute the file excludes', () => {
    const doc = parseDita(preprocessEntities('<topic id="t"><title>T</title><body><p region="emea">m1</p><p region="apac">m2</p><p>m3</p><p region="emea apac">m4</p></body></topic>'));
    assert.strictEqual(pruneExcluded(doc.root, f), 1);
    assert.deepEqual(collectText(doc.root).match(/m\d/g), ['m2', 'm3', 'm4']);
  });

  it('pruneExcluded on a map drops a topicref that carries it', () => {
    const root = parseDitamap(preprocessEntities('<map><topicref href="a.dita" region="emea"/><topicref href="b.dita"/></map>')).root;
    assert.strictEqual(pruneExcluded(root, f), 1);
    assert.deepEqual(root.children.filter((c) => c.type === 'element').map((c) => c.attributes?.href), ['b.dita']);
  });
});

// DITA 1.3.2 langRef/ditaval: flag, revprop, style-conflict, startflag, endflag. DITA-OT: DitaValReader.readFlag /
// readFlagImage / readStyleConflict, FilterUtils.getFlags / extCheckFlag / checkConflict; HTML5 htmlflag.xsl.
describe('flags of a .ditaval', () => {
  const flags = (body: string) => parseDitaval(`<val>${body}</val>`);

  describe('reading', () => {
    it('reads color, backcolor and style of a flag prop', () => {
      const d = flags('<prop att="platform" val="linux" action="flag" color="red" backcolor="#00F" style="bold underline"/>');
      assert.deepEqual(d.rules, [
        { att: 'platform', val: 'linux', action: 'flag', flag: { color: 'red', backcolor: '#00F', style: ['bold', 'underline'] } },
      ]);
    });

    it('keeps a flag rule with no details as a plain rule', () => {
      assert.deepEqual(flags('<prop att="platform" val="linux" action="flag"/>').rules, [{ att: 'platform', val: 'linux', action: 'flag' }]);
    });

    it('carries no flag details on an action that is not flag', () => {
      assert.deepEqual(flags('<prop att="audience" val="a" action="include" color="red"/>').rules, [{ att: 'audience', val: 'a', action: 'include' }]);
    });

    // The values reach an inline style and a class name in a host, so only what the spec allows is taken.
    it('drops a style token the spec does not list and a color that is not a name or a hex value', () => {
      const d = flags('<prop att="audience" val="a" action="flag" color="red;x:y" backcolor="url(x)" style="bold shout italics"/>');
      assert.deepEqual(d.rules[0].flag, { style: ['bold', 'italics'] });
    });

    it('reads the text of a startflag and an endflag that name no image', () => {
      const d = flags(
        '<prop att="audience" val="a" action="flag"><startflag><alt-text>START</alt-text></startflag><endflag><alt-text>END</alt-text></endflag></prop>',
      );
      assert.deepEqual(d.rules[0].flag, { startText: 'START', endText: 'END' });
    });

    it('does not read a startflag that names an image (images are not rendered)', () => {
      const d = flags('<prop att="audience" val="a" action="flag"><startflag imageref="x.png"><alt-text>IMG</alt-text></startflag></prop>');
      assert.deepEqual(d.rules, [{ att: 'audience', val: 'a', action: 'flag' }]);
    });

    it('reads a revprop as a flag rule on rev', () => {
      const d = flags('<revprop val="r2" action="flag" color="green"><startflag><alt-text>NEW</alt-text></startflag></revprop>');
      assert.deepEqual(d.rules, [{ att: 'rev', val: 'r2', action: 'flag', flag: { color: 'green', startText: 'NEW' } }]);
    });

    // DITA 1.3.2 langRef/ditaval/ditaval-revprop: "If the val attribute is absent, then the revprop element
    // declares a default behavior for any value in the rev attribute"; DITA-OT: readProp keys it (REV, null).
    it('reads a revprop with no val as the flag for any rev value', () => {
      assert.deepEqual(flags('<revprop action="flag" color="red"/>').rules, [{ att: 'rev', action: 'flag', flag: { color: 'red' } }]);
    });

    // Allowed actions of a revprop are include, passthrough and flag (no exclude): the others change nothing here.
    it('ignores a revprop whose action is not flag', () => {
      assert.deepEqual(flags('<revprop val="r" action="exclude"/><revprop val="r" action="include" color="red"/>').rules, []);
    });

    it('reads style-conflict', () => {
      assert.deepEqual(flags('<style-conflict foreground-conflict-color="red" background-conflict-color="#ccc"/>').styleConflict, {
        color: 'red',
        backcolor: '#ccc',
      });
      assert.equal(flags('<prop att="audience" val="a" action="exclude"/>').styleConflict, undefined);
    });
  });

  describe('ditavalFlagFor', () => {
    const FLAGS =
      '<prop att="platform" val="linux" action="flag" color="red" style="bold"><startflag><alt-text>LINUX</alt-text></startflag></prop>' +
      '<prop att="platform" val="mac" action="flag" color="blue" backcolor="yellow" style="italics"/>' +
      '<prop att="audience" action="flag" style="underline"><endflag><alt-text>END</alt-text></endflag></prop>' +
      '<revprop val="r2" action="flag" backcolor="green"/>';
    const flag = (body: string, values: Record<string, string[]>) => ditavalFlagFor(flags(body), values);

    it('is nothing for no file, no flags, or an element no rule names', () => {
      assert.equal(ditavalFlagFor(undefined, { platform: ['linux'] }), undefined);
      assert.equal(flag(FLAGS, {}), undefined);
      assert.equal(flag(FLAGS, { platform: ['win'] }), undefined);
      assert.equal(flag('<prop att="platform" val="linux" action="exclude"/>', { platform: ['linux'] }), undefined);
    });

    it('takes the flag of the value, the way DITA-OT\'s flag filter does', () => {
      assert.deepEqual(flag(FLAGS, { platform: ['linux'] }), { color: 'red', style: ['bold'], startText: 'LINUX' });
    });

    it('takes the attribute default for a value with no rule of its own, and the value\'s own rule over it', () => {
      assert.deepEqual(flag(FLAGS, { audience: ['admin'] }), { style: ['underline'], endText: 'END' });
      const both = '<prop att="audience" action="flag" color="red"/><prop att="audience" val="a" action="flag" color="blue"/>';
      assert.deepEqual(flag(both, { audience: ['a'] }), { color: 'blue' });
    });

    it('does not flag by a value whose own rule is include, exclude or passthrough, even with a flag default', () => {
      const body = '<prop att="audience" action="flag" color="red"/><prop att="audience" val="a" action="include"/>';
      assert.equal(flag(body, { audience: ['a'] }), undefined);
    });

    it('unites the flags of every value and every attribute the element carries', () => {
      assert.deepEqual(flag(FLAGS, { platform: ['linux', 'mac'], audience: ['x'], rev: ['r2'] }), {
        color: 'red',
        backcolor: 'yellow',
        style: ['bold', 'italics', 'underline'],
        startText: 'LINUX',
        endText: 'END',
      });
    });

    it('flags any rev value by a revprop with no val, and a value\'s own revprop wins over it', () => {
      const body = '<revprop action="flag" color="red"/><revprop val="r2" action="flag" color="blue"/>';
      assert.deepEqual(flag(body, { rev: ['r1'] }), { color: 'red' });
      assert.deepEqual(flag(body, { rev: ['r2'] }), { color: 'blue' });
    });

    it('reads rev, which no include/exclude rule touches', () => {
      assert.deepEqual(flag(FLAGS, { rev: ['r2'] }), { backcolor: 'green' });
    });

    it('does not read base, importance or status', () => {
      assert.equal(flag('<prop att="status" val="new" action="flag" color="red"/>', { status: ['new'] }), undefined);
    });

    it('reads a props specialization by the name the rule gives', () => {
      assert.deepEqual(flag('<prop att="region" val="eu" action="flag" color="red"/>', { region: ['eu'] }), { color: 'red' });
    });

    describe('style-conflict (FilterUtils.checkConflict)', () => {
      const two = '<prop att="platform" val="linux" action="flag" color="red" backcolor="#111"/><prop att="platform" val="mac" action="flag" color="blue" backcolor="#222"/>';
      const values = { platform: ['linux', 'mac'] };

      it('uses the conflict color when two flags disagree', () => {
        const f = flag(two + '<style-conflict foreground-conflict-color="black" background-conflict-color="gray"/>', values);
        assert.deepEqual(f, { color: 'black', backcolor: 'gray' });
      });

      it('leaves two flags that agree alone', () => {
        const same = '<prop att="platform" val="linux" action="flag" color="red"/><prop att="platform" val="mac" action="flag" color="red"/>';
        assert.deepEqual(flag(same + '<style-conflict foreground-conflict-color="black"/>', values), { color: 'red' });
      });

      it('takes the first in file order when they disagree and no conflict color is set', () => {
        assert.deepEqual(flag(two, values), { color: 'red', backcolor: '#111' });
      });

      it('judges color and backcolor apart', () => {
        const f = flag(two + '<style-conflict background-conflict-color="gray"/>', values);
        assert.deepEqual(f, { color: 'red', backcolor: 'gray' });
      });
    });
  });
});
