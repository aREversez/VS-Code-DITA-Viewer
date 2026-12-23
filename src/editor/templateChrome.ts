/**
 * The page chrome a template can add around a docsite/book page: a header
 * (logo, title, tagline, banner image, links) and a footer (logo, text,
 * links), plus the wrapper that lays them out around the sidebar and the
 * content pane. Pure -- the webview-URI mapping is injected -- so it is unit
 * tested, including that nothing a template says can become markup.
 */
import { parseDitamap, preprocessEntities, getMapTitleText, pruneExcluded } from '@dita-viewer/core';
import type { ProfileFilter } from '@dita-viewer/core';
import type { SiteTemplate, TemplateDom, TemplateFooter, TemplateHeader, TemplateLink } from './siteTemplates';
import { buildWebhelpShell, escapeAttribute, escapeText } from './webhelpShell';

// escapeText / escapeAttribute live in webhelpShell.ts (the webhelp shell
// needs them too, and webhelpShell must not depend back on this module).

/** {title} and {year} only; anything else in braces is left as written. */
export function fillPlaceholders(text: string, ctx: { title: string; year: number }): string {
  return text.replace(/\{(title|year)\}/g, (_m, key: string) => (key === 'title' ? ctx.title : String(ctx.year)));
}

/** A URL made safe to sit inside url("...") in an inline style: quotes and parentheses encoded. */
export function cssUrlSafe(uri: string): string {
  return uri.replace(/["'()\\\s<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
}

function renderLinks(links: readonly TemplateLink[]): string {
  if (links.length === 0) return '';
  const items = links.map((l) => `<a class="tpl-link" href="${escapeAttribute(l.href)}" rel="noopener noreferrer">${escapeText(l.label)}</a>`);
  return `<nav class="tpl-links">${items.join('')}</nav>`;
}

export function renderTemplateHeader(h: TemplateHeader, ctx: { title: string; year: number }, toUri: (abs: string) => string): string {
  const logo = h.logo ? `<img class="tpl-logo" src="${escapeAttribute(toUri(h.logo))}" alt="">` : '';
  const title = h.title !== undefined ? h.title : '{title}';
  const titleHtml = title ? `<span class="tpl-title"${title.includes('{title}') ? ' data-map-title' : ''}>${escapeText(fillPlaceholders(title, ctx))}</span>` : '';
  const tagline = h.tagline ? `<span class="tpl-tagline">${escapeText(fillPlaceholders(h.tagline, ctx))}</span>` : '';
  const style = h.banner ? ` style="background-image:url(&quot;${escapeAttribute(cssUrlSafe(toUri(h.banner)))}&quot;)"` : '';
  const cls = h.banner ? 'tpl-header tpl-header--banner' : 'tpl-header';
  return `<header class="${cls}"${style}><div class="tpl-brand">${logo}<span class="tpl-brand-text">${titleHtml}${tagline}</span></div>${renderLinks(h.links)}</header>`;
}

export function renderTemplateFooter(f: TemplateFooter, ctx: { title: string; year: number }, toUri: (abs: string) => string): string {
  const logo = f.logo ? `<img class="tpl-logo tpl-logo--footer" src="${escapeAttribute(toUri(f.logo))}" alt="">` : '';
  const text = f.text ? `<span class="tpl-footer-text"${f.text.includes('{title}') ? ' data-map-title' : ''}>${escapeText(fillPlaceholders(f.text, ctx))}</span>` : '';
  return `<footer class="tpl-footer"><div class="tpl-footer-brand">${logo}${text}</div>${renderLinks(f.links)}</footer>`;
}

/**
 * The map's own title: a bookmap's main book title, else the first <title>,
 * else the file name. Read from the parsed map, with the same rule the
 * outline heading uses (getMapTitleText), so a title carried by a keyref --
 * <title keyref="k"/> or <ph keyref="k"/> inside it -- shows the key's value
 * instead of nothing. Without a resolver, or when the key does not resolve,
 * there is no text and the file name stands in, as it always did.
 */
export function mapTitleFromXml(xml: string, fileName: string, resolveKey?: (key: string) => string | undefined, filter?: ProfileFilter): string {
  try {
    const root = parseDitamap(preprocessEntities(xml)).root;
    pruneExcluded(root, filter);
    const parsed = getMapTitleText(root, resolveKey);
    if (parsed) return parsed.replace(/\s+/g, ' ');
    // The scan below reads the text as written, excluded or not.
    if (filter) return fileName;
  } catch {
    // Unparseable while being typed: the tolerant scan below still finds a plain title.
  }
  return mapTitleFromText(xml, fileName);
}

function mapTitleFromText(xml: string, fileName: string): string {
  const inner = (tag: string): string | undefined => {
    const m = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i').exec(xml);
    if (!m) return undefined;
    const text = m[1]
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]*>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
    return text || undefined;
  };
  return inner('mainbooktitle') ?? inner('title') ?? fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');
}

export interface ShellParts {
  sidebarHtml: string;
  resizerHtml: string;
  contentRootHtml: string;
  /** The on-this-page outline column (site-book-templates-plan.md item 4), when the template opted in. Sits inside .site-frame, after the content pane. */
  outlineHtml?: string;
  headerHtml?: string;
  footerHtml?: string;
  /**
   * Which DOM the shell lays out. 'own' (default) is route A's markup
   * (.site-frame, headerHtml/footerHtml from the template); 'webhelp' hands
   * the parts to webhelpShell.ts, which emits the WebHelp-style hook skeleton
   * and ignores headerHtml/footerHtml (see webhelp-compat-plan.md §2.1).
   */
  dom?: TemplateDom;
  /** webhelp mode only: the publication title text (.wh_publication_title). */
  publicationTitle?: string;
  /** webhelp mode only: resolved webview URI of the brand logo (.wh_logo), when the template has one. */
  logoUri?: string;
  /** webhelp mode only: site mode's landing page, for the `wh_main_page` body token (webhelpShell.ts). */
  mainPage?: boolean;
}

/**
 * The body's children for a docsite/book page. A page WITH a sidebar is laid
 * out as a column: [top bar, added by the toolbar script] / header (template)
 * / .site-frame (sidebar, resizer, content, optional outline, as a row) / footer
 * (template), marked with the site-shell body class. A page without a sidebar
 * (a book with an empty map) keeps the three parts as plain siblings, exactly
 * as before -- outlineHtml is ignored in that case, the same way header/footer
 * are: a shell-less page has nowhere to put a fourth column either.
 */
export function wrapShell(p: ShellParts): { bodyClass: string; html: string } {
  if (p.dom === 'webhelp') {
    return buildWebhelpShell({
      sidebarHtml: p.sidebarHtml,
      resizerHtml: p.resizerHtml,
      contentRootHtml: p.contentRootHtml,
      outlineHtml: p.outlineHtml,
      publicationTitle: p.publicationTitle,
      logoUri: p.logoUri,
      mainPage: p.mainPage,
    });
  }
  const core = `${p.sidebarHtml}\n${p.resizerHtml}\n${p.contentRootHtml}${p.outlineHtml ? `\n${p.outlineHtml}` : ''}`;
  if (p.sidebarHtml === '') return { bodyClass: '', html: core };
  return {
    bodyClass: ' site-shell',
    html: `${p.headerHtml ?? ''}\n<div class="site-frame">\n${core}\n</div>\n${p.footerHtml ?? ''}`,
  };
}

/** Header and footer HTML for a template, or undefined for parts it does not have. */
export function renderChrome(
  t: SiteTemplate | undefined,
  ctx: { title: string; year: number },
  toUri: (abs: string) => string,
): { headerHtml?: string; footerHtml?: string } {
  if (!t) return {};
  return {
    headerHtml: t.header ? renderTemplateHeader(t.header, ctx, toUri) : undefined,
    footerHtml: t.footer ? renderTemplateFooter(t.footer, ctx, toUri) : undefined,
  };
}
