// The completeness check's DITAVAL filter (src/analysis/ditaval.ts) is built on
// the render-time reader of src/profiling.ts, plus one rule: an attribute that a
// <prop> names and the element writes directly is a profiling value, because
// `att` may name a props specialization, which is an attribute of its own name
// (DITA 1.3, langRef/ditaval/ditaval-prop). DESIGN.md 4.10 has the history: the
// two readers used to differ in the rows below, each pinned there with the answer
// DITA 1.3.2 supports, and the merge took the render reader's answer in all of them.
//
// What this file guards: the two answer the same on every valid file, the rule
// above included (the render path has it since step 8b-1: profileValuesOf takes
// the attribute names a file adds, ditavalProfileAttrs). The rows that still differ
// are files the spec calls invalid or leaves to the processor.

import * as assert from 'assert';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join } from 'path';
import { parseDitavalFilter } from '../../src/analysis/ditaval';
import { ditavalProfileAttrs, isExcluded, parseDitaval as parseRenderDitaval, profileValuesOf } from '../../src/profiling';

const exclude = (att: string, val?: string): string => `<prop att="${att}" ${val === undefined ? '' : `val="${val}" `}action="exclude"/>`;
const include = (att: string, val?: string): string => `<prop att="${att}" ${val === undefined ? '' : `val="${val}" `}action="include"/>`;
const val = (body: string): string => `<val>${body}</val>`;

/** The completeness reader's answer: is an element carrying these attributes filtered out? */
const completeness = (xml: string, attrs: Record<string, string>): boolean => parseDitavalFilter(xml).excludes(attrs);
/** The render-time reader's answer for the same element. */
const render = (xml: string, attrs: Record<string, string>): boolean => {
  const ditaval = parseRenderDitaval(xml);
  return isExcluded(profileValuesOf(attrs, ditavalProfileAttrs(ditaval)), { ditaval });
};

describe('the completeness DITAVAL filter and the render-time reader', () => {
  describe('agree on ordinary filtering', () => {
    const cases: Array<[string, string, Record<string, string>, boolean]> = [
      ['an excluded audience value', val(exclude('audience', 'a')), { audience: 'a' }, true],
      ['an unmentioned value', val(exclude('audience', 'a')), { audience: 'b' }, false],
      ['a specialized attribute written directly', val(exclude('region', 'emea')), { region: 'emea' }, true],
      ['a specialized attribute written directly, another value', val(exclude('region', 'emea')), { region: 'apac' }, false],
      ['every value of a list excluded', val(exclude('audience', 'a') + exclude('audience', 'b')), { audience: 'a b' }, true],
      ['one value of a list kept', val(exclude('audience', 'a')), { audience: 'a b' }, false],
      ['values are case sensitive', val(exclude('audience', 'A')), { audience: 'a' }, false],
      ['platform, product, otherprops and deliveryTarget', val(exclude('platform', 'p') + exclude('product', 'q') + exclude('otherprops', 'o') + exclude('deliveryTarget', 'print')), { deliveryTarget: 'print' }, true],
      ['an attribute-wide default', val(exclude('audience')), { audience: 'a' }, true],
      ['an explicit include beats the default', val(exclude('audience') + include('audience', 'a')), { audience: 'a' }, false],
      ['bare values of props', val(exclude('props', 'x')), { props: 'x' }, true],
      ['a specialization written as props="name(value)"', val(exclude('region', 'emea')), { props: 'region(emea)' }, true],
      // DITA 1.3.2 langRef/ditaval/ditaval-prop and ditaval-val (its worked example), and DITA-OT's DEFAULT key.
      ['a prop with no att is the global default', val('<prop action="exclude"/>'), { audience: 'a' }, true],
      ['an include beats the global default', val('<prop action="exclude"/>' + include('audience', 'a')), { audience: 'a' }, false],
      ['an attribute default beats the global default', val('<prop action="exclude"/>' + include('audience')), { audience: 'a' }, false],
      ['the global default leaves an element without profiling values alone', val('<prop action="exclude"/>'), { id: 'x' }, false],
      ['no rules', val(''), { audience: 'a' }, false],
    ];
    for (const [name, xml, attrs, want] of cases) {
      it(name, () => {
        assert.strictEqual(completeness(xml, attrs), want, 'completeness reader');
        assert.strictEqual(render(xml, attrs), want, 'render reader');
      });
    }
  });

  describe('the rows where they used to differ now agree, except the specialized attribute', () => {
    // Each row: the completeness filter, the render reader, and why that answer is the one
    // DITA 1.3 supports (or why the spec leaves it open).
    const differences: Array<{ name: string; xml: string; attrs: Record<string, string>; completeness: boolean; render: boolean; why: string }> = [
      {
        name: 'a filter on rev',
        xml: val(exclude('rev', '1')),
        attrs: { rev: '1' },
        completeness: false,
        render: false,
        why: 'render is right: rev "can only be used for flagging" (langRef/ditaval/ditaval-revprop)',
      },
      {
        name: 'a filter on base, importance or status',
        xml: val(exclude('status', 'draft')),
        attrs: { status: 'draft' },
        completeness: false,
        render: false,
        why: 'render is right: a prop\'s att must be props, audience, platform, product, otherprops, deliveryTarget or a props specialization (ditaval-prop)',
      },
      {
        name: 'a bare value of props next to a specialization group',
        xml: val(exclude('props', 'x')),
        attrs: { props: 'region(emea) x' },
        completeness: true,
        render: true,
        why: 'render is right: region(emea) belongs to region, so props holds the bare value x only',
      },
      {
        name: 'a prop whose action is not include, exclude, flag or passthrough',
        xml: val(exclude('audience') + '<prop att="audience" val="a" action="bogus"/>'),
        attrs: { audience: 'a' },
        completeness: true,
        render: true,
        why: 'undefined by the spec (an invalid file); render skips the rule, completeness lets it override the default',
      },
      {
        name: 'val="" on a prop',
        xml: val('<prop att="audience" val="" action="exclude"/>'),
        attrs: { audience: 'a' },
        completeness: true,
        render: true,
        why: 'undefined by the spec; render reads an empty val as absent (the attribute default), completeness as a value no element carries',
      },
      {
        name: 'two defaults for one attribute',
        xml: val(exclude('audience') + include('audience')),
        attrs: { audience: 'a' },
        completeness: false,
        render: false,
        why: 'the spec calls it an error and leaves recovery to the processor; completeness keeps the first, render the last',
      },
      {
        name: 'a prop after a malformed spot in the file',
        xml: `<val>${include('audience', 'a')}<x></y>${exclude('audience', 'b')}</val>`,
        attrs: { audience: 'b' },
        completeness: false,
        render: false,
        why: 'undefined by the spec; render stops at the first error and reports it, completeness reads on',
      },
    ];
    for (const d of differences) {
      it(`${d.name}: completeness ${d.completeness}, render ${d.render}`, () => {
        assert.strictEqual(completeness(d.xml, d.attrs), d.completeness, `completeness reader (${d.why})`);
        assert.strictEqual(render(d.xml, d.attrs), d.render, `render reader (${d.why})`);
      });
    }
  });

  describe('over every .ditaval in test-dita-file', () => {
    let root = __dirname;
    while (!existsSync(join(root, 'test-dita-file'))) {
      const up = dirname(root);
      if (up === root) throw new Error('test-dita-file not found');
      root = up;
    }
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name.endsWith('.ditaval')) files.push(p);
      }
    };
    walk(join(root, 'test-dita-file'));

    it('finds the corpus files', () => {
      assert.ok(files.length >= 5, `found ${files.length}`);
    });

    it('agree on every element built from the file\'s own attributes and values', () => {
      const unexpected: string[] = [];
      for (const file of files) {
        const xml = readFileSync(file, 'utf8');
        const rules = [...xml.matchAll(/<prop\b[^>]*>/g)].map((m) => ({
          att: /\batt="([^"]*)"/.exec(m[0])?.[1],
          val: /\bval="([^"]*)"/.exec(m[0])?.[1],
        }));
        const atts = [...new Set(['audience', 'platform', 'product', 'otherprops', 'deliveryTarget', 'props', ...rules.map((r) => r.att ?? '')])].filter(Boolean);
        const vals = [...new Set([...rules.map((r) => r.val ?? ''), 'zzz'])].filter(Boolean);
        for (const att of atts) {
          for (const v of vals) {
            for (const value of [v, `${v} zzz`, vals.slice(0, 2).join(' ')]) {
              const attrs = { [att]: value };
              if (completeness(xml, attrs) !== render(xml, attrs)) {
                unexpected.push(`${file}: ${JSON.stringify(attrs)}`);
              }
            }
          }
        }
      }
      assert.deepStrictEqual(unexpected, []);
    });
  });
});
