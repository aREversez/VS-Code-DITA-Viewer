import * as assert from 'assert';
import { renderSiteNavTreeHtml, DocsiteNavEntry } from '../../editor/ditaRenderUtils';

/**
 * A branch the reader folded stays folded in the saved state even when the page
 * they are on lives inside it: the page is shown open, but the marker
 * `nav-auto-expanded` tells reportSiteNavCollapseState to keep reporting it as
 * collapsed. The script adds the marker when it reveals a row in the page; the
 * server render has to do the same for a branch it forces open, or the next
 * chevron click overwrites the saved choice.
 */
const manifest: DocsiteNavEntry[] = [
  { id: 'grp:0', title: 'Part', depth: 0, isGroup: true },
  { id: '/w/a.dita', absPath: '/w/a.dita', title: 'Alpha', depth: 1 },
  { id: 'grp:1', title: 'Other', depth: 0, isGroup: true },
  { id: '/w/b.dita', absPath: '/w/b.dita', title: 'Beta', depth: 1 },
] as DocsiteNavEntry[];

const li = (html: string, id: string): string =>
  (html.match(new RegExp(`<li [^>]*data-nav-id="${id.replace(/[./]/g, '\\$&')}"[^>]*>`)) ?? [''])[0];

describe('sidebar render: a folded branch forced open to show the active page', () => {
  const collapsed = new Set(['grp:0', 'grp:1']);

  it('is open, and marked auto-expanded so its saved collapsed state survives', () => {
    const html = renderSiteNavTreeHtml(manifest, '/w/a.dita', undefined, collapsed, true);
    assert.doesNotMatch(li(html, 'grp:0'), /\bcollapsed\b/);
    assert.match(li(html, 'grp:0'), /nav-auto-expanded/);
  });

  it('leaves a folded branch that does not hold the page folded and unmarked', () => {
    const html = renderSiteNavTreeHtml(manifest, '/w/a.dita', undefined, collapsed, true);
    assert.match(li(html, 'grp:1'), /\bcollapsed\b/);
    assert.doesNotMatch(li(html, 'grp:1'), /nav-auto-expanded/);
  });

  it('does not mark a branch that was open anyway', () => {
    const html = renderSiteNavTreeHtml(manifest, '/w/a.dita', undefined, new Set(), true);
    assert.doesNotMatch(html, /nav-auto-expanded/);
  });

  it('marks nothing when the active page is not revealed (book mode)', () => {
    const html = renderSiteNavTreeHtml(manifest, '/w/a.dita', undefined, collapsed, false);
    assert.doesNotMatch(html, /nav-auto-expanded/);
    assert.match(li(html, 'grp:0'), /\bcollapsed\b/);
  });
});
