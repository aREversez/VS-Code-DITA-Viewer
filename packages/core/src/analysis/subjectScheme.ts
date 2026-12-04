// Subject schemes: which values a map's `<subjectScheme>` submaps allow for an attribute. The crawl hands
// every map's tree to a collector; the enumerations are resolved once all maps are read, because a scheme
// can add subjects to another one's (`<subjectdef keyref>`).

import type { SubjectEnumeration } from './mapCrawlTypes';
import { XNode, classOf } from './mapXmlScan';

const isA = (n: XNode, name: string): boolean => n.tag === name || classOf(n).includes(` subjectScheme/${name} `);

export const isSubjectDef = (n: XNode): boolean => isA(n, 'subjectdef');

/** Elements that group subjects without leaving the hierarchy. */
const HIERARCHY_GROUPS = ['subjectHead', 'topicgroup', 'hasNarrower', 'hasKind', 'hasPart', 'hasInstance'];

const tokens = (v: string | undefined): string[] => (v ?? '').trim().split(/\s+/).filter(Boolean);

/** The names a `<subjectdef>` stands for: the keys it defines and the one it refers to. */
const subjectNames = (n: XNode): string[] => [...tokens(n.attrs['keys']), ...tokens(n.attrs['keyref'])];

interface PendingEnumeration {
  file: string;
  line: number;
  attribute: string;
  element?: string;
  subjects: string[];
}

export function createSubjectSchemeCollector(excluded: (n: XNode) => boolean) {
  const defined = new Set<string>();
  const narrower = new Map<string, Set<string>>();
  const pending: PendingEnumeration[] = [];

  /** The subjects directly below an element, looking through the hierarchy groups. */
  const children = (n: XNode): XNode[] =>
    n.children.filter((c) => !excluded(c)).flatMap((c) =>
      isSubjectDef(c) ? [c] : HIERARCHY_GROUPS.some((g) => isA(c, g)) ? children(c) : []);

  function visit(n: XNode, file: string): void {
    if (excluded(n)) return;
    if (isA(n, 'enumerationdef')) {
      const parts = n.children.filter((c) => !excluded(c));
      const attribute = parts.find((c) => isA(c, 'attributedef'))?.attrs['name'];
      const subjects = parts.filter(isSubjectDef).flatMap(subjectNames);
      if (attribute && subjects.length) {
        const element = parts.find((c) => isA(c, 'elementdef'))?.attrs['name'];
        pending.push({ file, line: n.line, attribute, element, subjects });
      }
      return; // the subjects here are named, not placed in the hierarchy
    }
    // Relationships between subjects are not part of the hierarchy of values.
    if (isA(n, 'relatedSubjects') || isA(n, 'subjectRelTable')) return;
    if (isSubjectDef(n)) {
      for (const key of tokens(n.attrs['keys'])) defined.add(key);
      const below = children(n).flatMap(subjectNames);
      for (const name of subjectNames(n)) {
        let set = narrower.get(name);
        if (!set) narrower.set(name, (set = new Set()));
        for (const b of below) set.add(b);
      }
    }
    for (const c of n.children) visit(c, file);
  }

  function resolve(): SubjectEnumeration[] {
    const unknown = new Set(pending.filter((p) => p.subjects.some((s) => !defined.has(s))).map((p) => p.attribute));
    return pending.filter((p) => !unknown.has(p.attribute)).map(({ subjects, ...where }) => {
      const values = new Set<string>();
      const seen = new Set<string>();
      const descend = (name: string): void => {
        if (seen.has(name)) return;
        seen.add(name);
        for (const child of narrower.get(name) ?? []) {
          values.add(child);
          descend(child);
        }
      };
      subjects.forEach(descend);
      return { ...where, values: [...values] };
    });
  }

  return { visit, resolve };
}
