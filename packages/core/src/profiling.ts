// Conditional processing: which profiled content a .ditaval file, or a hand
// picked set of values, leaves out of a preview.
//
// Host-neutral and DOM-free. The renderer
// already stamps every profiled element with `data-profile-keys`, a list of
// `attribute:value` pairs, and the stylesheet already hides anything carrying
// `.profile-filtered-out`. What was missing is the decision: does this
// element stay or go? That decision is here, so a host only has to read the
// attribute, ask `isExcluded`, and flip the class.
//
// The rules follow DITA-OT's filtering, which is what a .ditaval is written
// for:
//   - an element is judged attribute by attribute (audience, platform,
//     product, otherprops, deliveryTarget, props, and any attribute
//     generalised through `props="name(value ...)"`);
//   - for one attribute it is left out only when EVERY one of its values is
//     excluded -- `audience="internal admin"` stays if admin is not excluded;
//   - it is left out when ANY attribute leaves it out;
//   - a `<prop att="x" action=...>` with no `val` is the default for every
//     value of x that has no rule of its own; no rule at all means include.
// `flag`, `passthrough`, `<revprop>` and `<style-conflict>` never remove
// content. `flag` (with `<revprop>` and `<style-conflict>`) is read into
// DitavalFlag and resolved by ditavalFlagFor; `passthrough` is read and ignored.

import sax from 'sax';
import type { DitaNode } from './parser/domTypes';

/** attribute name -> its values, in document order. */
export type ProfileValues = Record<string, string[]>;

/** What a DITAVAL rule does to content that matches it: `include`, `exclude`, `flag` or `passthrough`. */
export type DitavalAction = 'include' | 'exclude' | 'flag' | 'passthrough';

/**
 * What a `flag` rule asks for, as far as a preview can show it (DITA 1.3.2 langRef/ditaval/ditaval-prop,
 * ditaval-startprop). Left out: `imageref` flags, `changebar` (print only) and DITA-OT's `add-outputclass`.
 */
export interface DitavalFlag {
  /** A color name or `#hex` value. */
  color?: string;
  backcolor?: string;
  /** Of bold, italics, underline, double-underline, overline. */
  style?: string[];
  /** The `<alt-text>` of a `<startflag>` / `<endflag>` that names no image, shown at the start / end of the element. */
  startText?: string;
  endText?: string;
}

/** One rule of a DITAVAL file: attribute, optional value and action. */
export interface DitavalRule {
  att: string;
  /** Absent for the attribute-wide default. */
  val?: string;
  action: DitavalAction;
  /** Only on `flag` rules that ask for something this reader keeps (see DitavalFlag). A `<revprop>` is a rule on `rev`. */
  flag?: DitavalFlag;
}

/** A parsed `.ditaval` file: its rules and the default action for attribute values it does not name. */
export interface Ditaval {
  rules: DitavalRule[];
  /**
   * The action of a `<prop>` with no `att`: the default for every value of every attribute the file
   * does not otherwise mention (DITA 1.3.2 langRef/ditaval/ditaval-prop; DITA-OT's DEFAULT key).
   */
  defaultAction?: DitavalAction;
  /** The `<style-conflict>` colors, used when two flags on one element ask for different colors. */
  styleConflict?: { color?: string; backcolor?: string };
  /** Set when the file was not well-formed; `rules` then holds what was read before the error. */
  error?: string;
}

/** Conditional processing for a render: a DITAVAL and the values the reader turned off by hand. */
export interface ProfileFilter {
  ditaval?: Ditaval;
  /** `attribute:value` pairs the reader turned off by hand. */
  hidden?: ReadonlySet<string>;
}

/**
 * The attributes the renderer records in data-profile-keys, in its order.
 * Kept in step with PROFILING_ATTRS in render/renderer.ts (not exported from
 * there); a test renders each one to catch drift.
 *
 * deliveryTarget joins the filter-atts group: DITA 1.3 added it to the
 * select-atts (it replaces the deprecated DITA 1.2 @print), and DITA-OT
 * filters on it exactly like the rest of the group, so an element carrying
 * it must show up highlighted, in the filter panel, and in .ditaval
 * filtering like any other profiling attribute.
 */
export const PROFILE_ATTRS = ['props', 'platform', 'product', 'audience', 'otherprops', 'deliveryTarget', 'base', 'importance', 'rev', 'status'] as const;

/**
 * Attributes a .ditaval never acts on: DITA-OT filters on audience, platform,
 * product, otherprops, props and their specialisations only. The rest are
 * still shown, and can still be turned off by hand.
 */
const NOT_DITAVAL_FILTERABLE = new Set(['base', 'importance', 'rev', 'status']);

const ACTIONS = new Set<string>(['include', 'exclude', 'flag', 'passthrough']);

/** The key a hand-picked value is stored under. */
export function profileKey(att: string, value: string): string {
  return `${att}:${value}`;
}

const tokens = (s: string): string[] => s.split(/\s+/).filter(Boolean);

function add(out: ProfileValues, att: string, values: string[]): void {
  if (values.length === 0) return;
  (out[att] ??= []).push(...values);
}

/** `props` carries `name(value value)` groups for specialised attributes, plus bare values. */
function expandProps(raw: string, out: ProfileValues): void {
  const bare = raw.replace(/([^\s()]+)\(([^)]*)\)/g, (_m, name: string, values: string) => {
    add(out, name, tokens(values));
    return ' ';
  });
  add(out, 'props', tokens(bare));
}

/**
 * The attribute names a DITAVAL adds to the ten of PROFILE_ATTRS, in file order.
 * A `<prop att=...>` may name a specialization of props, which is an attribute of
 * its own name (DITA 1.3, langRef/ditaval/ditaval-prop), so a rule is taken at its
 * word: it filters whatever attribute it names. Pass the result to
 * profileValuesOf (and to the renderer, which stamps these names too).
 */
export function ditavalProfileAttrs(ditaval: Ditaval | undefined): string[] {
  const known = new Set<string>(PROFILE_ATTRS);
  const out: string[] = [];
  for (const rule of ditaval?.rules ?? []) {
    if (!known.has(rule.att) && !out.includes(rule.att)) out.push(rule.att);
  }
  return out;
}

/**
 * The profiling values an element's attributes carry. `extra` names further
 * attributes to read when an element writes them directly (see ditavalProfileAttrs).
 */
export function profileValuesOf(attrs: Readonly<Record<string, string>> | undefined, extra: readonly string[] = []): ProfileValues {
  const out: ProfileValues = {};
  if (!attrs) return out;
  for (const name of PROFILE_ATTRS) {
    const raw = attrs[name];
    if (!raw || !raw.trim()) continue;
    if (name === 'props') expandProps(raw, out);
    else add(out, name, tokens(raw));
  }
  const known = new Set<string>(PROFILE_ATTRS);
  for (const name of extra) {
    if (known.has(name)) continue;
    const raw = attrs[name];
    if (raw && raw.trim()) add(out, name, tokens(raw));
  }
  return out;
}

/**
 * The same values read back from a `data-profile-keys` attribute. The renderer
 * splits every attribute on whitespace, which cuts `props="platform(a b)"` in
 * two; joining an attribute's tokens again restores the original text.
 */
export function profileValuesOfKeys(keys: string | null | undefined, extra: readonly string[] = []): ProfileValues {
  const raw: Record<string, string[]> = {};
  for (const pair of (keys ?? '').split(',')) {
    const colon = pair.indexOf(':');
    if (colon <= 0) continue;
    let att: string;
    let value: string;
    try {
      att = decodeURIComponent(pair.slice(0, colon));
      value = decodeURIComponent(pair.slice(colon + 1));
    } catch {
      continue;
    }
    (raw[att] ??= []).push(value);
  }
  const attrs: Record<string, string> = {};
  for (const [att, values] of Object.entries(raw)) attrs[att] = values.join(' ');
  return profileValuesOf(attrs, extra);
}

const FLAG_STYLES = new Set(['bold', 'italics', 'underline', 'double-underline', 'overline']);
/** A color the spec allows (a name or #hex); anything else could not be put in a style attribute safely. */
const COLOR = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,30})$/;
const color = (raw: string | undefined): string | undefined => (raw !== undefined && COLOR.test(raw.trim()) ? raw.trim() : undefined);

/** Read a .ditaval. Never throws: a broken file yields the rules before the break, and `error`. */
export function parseDitaval(xml: string): Ditaval {
  const rules: DitavalRule[] = [];
  let defaultAction: DitavalAction | undefined;
  let styleConflict: Ditaval['styleConflict'];
  let error: string | undefined;
  // The flag rule being read, the flag end whose `<alt-text>` comes next, and the text read so far.
  let open: DitavalRule | undefined;
  let end: 'startText' | 'endText' | undefined;
  let hasImage = false;
  let alt: string | undefined;
  const parser = sax.parser(true, { trim: true });
  const startFlag = (rule: DitavalRule, a: Record<string, string>): void => {
    if (rule.action !== 'flag') return;
    const flag: DitavalFlag = {};
    const fg = color(a.color);
    const bg = color(a.backcolor);
    if (fg) flag.color = fg;
    if (bg) flag.backcolor = bg;
    const style = tokens(a.style ?? '').filter((t, i, all) => FLAG_STYLES.has(t) && all.indexOf(t) === i);
    if (style.length > 0) flag.style = style;
    rule.flag = flag;
    open = rule;
  };
  parser.onopentag = (node) => {
    const a = node.attributes as Record<string, string>;
    if (node.name === 'prop' || node.name === 'revprop') {
      if (!a.action || !ACTIONS.has(a.action)) return;
      if (node.name === 'revprop') {
        // A revprop is a flag on rev (DITA-OT: readProp gives it att REV). Its actions are include, passthrough and
        // flag, so only flag changes anything here; with no val it is the default for any rev value (ditaval-revprop).
        if (a.action !== 'flag') return;
        const rule: DitavalRule = { att: 'rev', action: 'flag' };
        if (a.val) rule.val = a.val;
        rules.push(rule);
        startFlag(rule, a);
        return;
      }
      if (!a.att) {
        // No att: the default for every value, val or no val (DITA-OT keys it DEFAULT); the last one wins.
        defaultAction = a.action as DitavalAction;
        return;
      }
      const rule: DitavalRule = { att: a.att, action: a.action as DitavalAction };
      if (a.val !== undefined && a.val !== '') rule.val = a.val;
      rules.push(rule);
      startFlag(rule, a);
    } else if (node.name === 'style-conflict') {
      const fg = color(a['foreground-conflict-color']);
      const bg = color(a['background-conflict-color']);
      styleConflict = {};
      if (fg) styleConflict.color = fg;
      if (bg) styleConflict.backcolor = bg;
    } else if (open && (node.name === 'startflag' || node.name === 'endflag')) {
      end = node.name === 'startflag' ? 'startText' : 'endText';
      hasImage = !!a.imageref;
      alt = undefined;
    } else if (end && node.name === 'alt-text') {
      alt = '';
    }
  };
  parser.ontext = (t) => {
    if (alt !== undefined) alt += t;
  };
  parser.onclosetag = (name) => {
    if ((name === 'startflag' || name === 'endflag') && open && end) {
      const text = (alt ?? '').trim();
      if (!hasImage && text && open.flag) open.flag[end] = text;
      end = undefined;
      alt = undefined;
    } else if (name === 'prop' || name === 'revprop') {
      // A flag that asks for nothing this reader keeps is a plain rule.
      if (open?.flag && Object.keys(open.flag).length === 0) delete open.flag;
      open = undefined;
    }
  };
  parser.onerror = (e) => {
    error ??= e.message.split('\n')[0];
    // Stop at the first error: what follows it cannot be trusted.
    parser.error = null as unknown as Error;
    parser.onopentag = undefined as unknown as typeof parser.onopentag;
  };
  try {
    parser.write(xml).close();
  } catch (e) {
    error ??= e instanceof Error ? e.message : String(e);
  }
  const out: Ditaval = { rules };
  if (defaultAction !== undefined) out.defaultAction = defaultAction;
  if (styleConflict !== undefined) out.styleConflict = styleConflict;
  if (error !== undefined) out.error = error;
  return out;
}

/**
 * What a .ditaval says to do with one value of one attribute: the rule for that value, else the default
 * for the attribute, else the file's global default, else `include`.
 */
export function ditavalAction(ditaval: Ditaval | undefined, att: string, value: string): DitavalAction {
  if (!ditaval || NOT_DITAVAL_FILTERABLE.has(att)) return 'include';
  let fallback: DitavalAction = ditaval.defaultAction ?? 'include';
  for (const rule of ditaval.rules) {
    if (rule.att !== att) continue;
    if (rule.val === value) return rule.action;
    if (rule.val === undefined) fallback = rule.action;
  }
  return fallback;
}

/**
 * The flag an element carries under a .ditaval: for every value of every attribute it has (rev included, which
 * no include/exclude rule reads), the `flag` rule of that value, else the attribute's own `flag` rule; the
 * flags of all of them are united (DITA-OT: FilterUtils.getFlags / extCheckFlag). Deviation: DITA-OT writes one
 * wrapper per flag; this is one merged flag. Two colors that differ become the `<style-conflict>` color when
 * the file names one (checkConflict), else the first in file order; style tokens and start/end texts are united.
 * `base`, `importance` and `status` are never read. Nothing when no rule flags the element.
 */
export function ditavalFlagFor(ditaval: Ditaval | undefined, values: ProfileValues): DitavalFlag | undefined {
  if (!ditaval) return undefined;
  const found: DitavalFlag[] = [];
  for (const [att, list] of Object.entries(values)) {
    if (att !== 'rev' && NOT_DITAVAL_FILTERABLE.has(att)) continue;
    for (const value of list) {
      let own: DitavalRule | undefined;
      let fallback: DitavalRule | undefined;
      for (const rule of ditaval.rules) {
        if (rule.att !== att) continue;
        if (rule.val === value) own ??= rule;
        else if (rule.val === undefined) fallback = rule;
      }
      const rule = own ?? fallback;
      if (rule?.action === 'flag' && rule.flag) found.push(rule.flag);
    }
  }
  if (found.length === 0) return undefined;
  const pick = (get: (f: DitavalFlag) => string | undefined, conflict: string | undefined): string | undefined => {
    const all = [...new Set(found.map(get).filter((c): c is string => c !== undefined))];
    return all.length > 1 && conflict !== undefined ? conflict : all[0];
  };
  const out: DitavalFlag = {};
  const fg = pick((f) => f.color, ditaval.styleConflict?.color);
  const bg = pick((f) => f.backcolor, ditaval.styleConflict?.backcolor);
  if (fg) out.color = fg;
  if (bg) out.backcolor = bg;
  const style = [...new Set(found.flatMap((f) => f.style ?? []))];
  if (style.length > 0) out.style = style;
  const texts = (get: (f: DitavalFlag) => string | undefined): string | undefined => {
    const all = [...new Set(found.map(get).filter((t): t is string => t !== undefined))];
    return all.length > 0 ? all.join(' ') : undefined;
  };
  const startText = texts((f) => f.startText);
  const endText = texts((f) => f.endText);
  if (startText) out.startText = startText;
  if (endText) out.endText = endText;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** True when the filter would remove nothing, so a host can skip the work. */
export function isEmptyFilter(filter: ProfileFilter | undefined): boolean {
  if (!filter) return true;
  const ditavalActs = (filter.ditaval?.rules.some((r) => r.action === 'exclude') ?? false) || filter.ditaval?.defaultAction === 'exclude';
  return !ditavalActs && (filter.hidden?.size ?? 0) === 0;
}

/** Is a value left out, by the file or by hand? */
export function isValueExcluded(filter: ProfileFilter, att: string, value: string): boolean {
  return filter.hidden?.has(profileKey(att, value)) === true || ditavalAction(filter.ditaval, att, value) === 'exclude';
}

/** Would an element carrying these profiling values be left out? */
export function isExcluded(values: ProfileValues, filter: ProfileFilter | undefined): boolean {
  if (isEmptyFilter(filter)) return false;
  const f = filter as ProfileFilter;
  for (const [att, list] of Object.entries(values)) {
    if (list.length > 0 && list.every((v) => isValueExcluded(f, att, v))) return true;
  }
  return false;
}

/** One profiling attribute and the values it takes in a set of files, for a filter panel. */
export interface ProfileGroup {
  att: string;
  values: string[];
}

/**
 * The attributes and values to offer in a filter panel: everything the given
 * elements carry, plus every value already turned off by hand. The second part
 * matters in book and site view, where hiding a value can remove the only
 * element that carried it; without it the box could never be ticked again.
 */
export function profileGroups(valueSets: Iterable<ProfileValues>, hidden: Iterable<string> = []): ProfileGroup[] {
  const byAtt = new Map<string, Set<string>>();
  const put = (att: string, value: string): void => {
    let set = byAtt.get(att);
    if (!set) byAtt.set(att, (set = new Set()));
    set.add(value);
  };
  for (const values of valueSets) {
    for (const [att, list] of Object.entries(values)) for (const v of list) put(att, v);
  }
  for (const key of hidden) {
    const colon = key.indexOf(':');
    if (colon > 0) put(key.slice(0, colon), key.slice(colon + 1));
  }
  return [...byAtt.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([att, set]) => ({ att, values: [...set].sort((a, b) => a.localeCompare(b)) }));
}

/** True when the filter leaves out this element itself, going by its own attributes. */
export function excludesElement(node: DitaNode, filter: ProfileFilter | undefined): boolean {
  if (isEmptyFilter(filter)) return false;
  return isExcluded(profileValuesOf(node.attributes, ditavalProfileAttrs(filter?.ditaval)), filter);
}

/**
 * Remove from a parsed map every element the filter leaves out, with
 * everything below it: a topicref filtered out takes its sub-topics with it.
 * The element's own attributes decide. An element that merely inherits an
 * attribute cannot be left out when its parent was kept, because the parent
 * was judged on the very same values. Returns how many elements were removed.
 */
export function pruneExcluded(root: DitaNode, filter: ProfileFilter | undefined): number {
  if (isEmptyFilter(filter)) return 0;
  const extra = ditavalProfileAttrs(filter?.ditaval);
  let removed = 0;
  const walk = (node: DitaNode): void => {
    const kept: DitaNode[] = [];
    for (const child of node.children ?? []) {
      if (child.type === 'element' && isExcluded(profileValuesOf(child.attributes, extra), filter)) {
        removed++;
        continue;
      }
      walk(child);
      kept.push(child);
    }
    node.children = kept;
  };
  walk(root);
  return removed;
}
