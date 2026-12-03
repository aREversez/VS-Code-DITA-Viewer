// check:docs-site — every internal link of the generated documentation site resolves (DESIGN.md 5.6).
//
//   npm run check:docs-site                    builds the site (docs:api), then checks it
//   node scripts/check-docs-site.mjs [dir]     check a built site (default: site)
//
// Reads every .html file below the directory and checks each href and src that is not an absolute URL:
//   - the file it names exists (a directory means its index.html),
//   - a #fragment names an id or name in the target page (a bare #fragment: in the same page).
// A fragment into the hierarchy page is not checked, because that page makes its anchors with a script.
// Absolute links (http:, https:, mailto:, ...) are counted and not followed: a check that needs the network
// fails for a reason that is not the change. The TypeDoc site loads its search index and navigation from
// assets/*.js with a script, so those are files whose existence is checked but whose content is not read.
//
// Also fails if the site has no index.html, or no page for the changelog and the coverage table, which the
// README links to.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.html')) out.push(p);
  }
  return out;
}

// Decodes the HTML character/entity references that can appear in href/src
// attribute values (&amp;, &quot;, &#39;, &#x27;, ...). TypeDoc emits some of
// them, so a link must be read literally rather than split at an un-decoded
// entity and reported as "no such file". Done in a single pass so a value such
// as &amp;quot; decodes to &quot; (not further to "), which is the safe, literal
// reading of the attribute text.
const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0',
};
function decodeHtmlEntity(text) {
  return text.replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g, (_, entity) => {
    if (entity.startsWith('#')) {
      const code = entity.startsWith('#x')
        ? parseInt(entity.slice(2), 16)
        : Number(entity.slice(1));
      return Number.isNaN(code) ? entity : String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? entity;
  });
}

const idsCache = new Map();
function idsOf(file) {
  if (!idsCache.has(file)) {
    const text = readFileSync(file, 'utf8');
    const ids = new Set();
    for (const m of text.matchAll(/\s(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) ids.add(m[1] ?? m[2]);
    idsCache.set(file, ids);
  }
  return idsCache.get(file);
}

// TypeDoc's hierarchy page is built in the browser from assets/hierarchy.js, and its anchors (the pages link to
// hierarchy.html#<type name>) exist only after that script has run, so there is nothing to look up in the file.
function buildsAnchorsAtRuntime(file) {
  return readFileSync(file, 'utf8').includes('id="tsd-hierarchy-script"');
}

/** { problems, pages, links, external } for a built site. */
export function checkSite(siteDir) {
  const root = resolve(siteDir);
  const problems = [];
  if (!existsSync(join(root, 'index.html'))) problems.push('the site has no index.html');
  for (const page of ['documents/CHANGELOG.html', 'documents/COVERAGE.html']) {
    if (!existsSync(join(root, ...page.split('/')))) problems.push(`the site has no ${page}`);
  }
  const pages = walk(root);
  let links = 0;
  let external = 0;
  for (const file of pages) {
    const text = readFileSync(file, 'utf8');
    const from = relative(root, file).split(sep).join('/');
    for (const m of text.matchAll(/\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const raw = decodeHtmlEntity(m[1] ?? m[2]).trim();
      if (raw === '' || raw === '#') continue;
      if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith('//')) {
        external++;
        continue;
      }
      links++;
      const hash = raw.indexOf('#');
      const pathPart = (hash >= 0 ? raw.slice(0, hash) : raw).split('?')[0];
      const fragment = hash >= 0 ? decodeURIComponent(raw.slice(hash + 1)) : '';
      let target = file;
      if (pathPart !== '') {
        target = resolve(dirname(file), decodeURIComponent(pathPart));
        if (!target.startsWith(root)) {
          problems.push(`${from}: ${raw} leaves the site`);
          continue;
        }
        if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
        if (!existsSync(target)) {
          problems.push(`${from}: ${raw} -> no such file`);
          continue;
        }
      }
      if (fragment !== '' && target.endsWith('.html') && !buildsAnchorsAtRuntime(target) && !idsOf(target).has(fragment)) {
        problems.push(`${from}: ${raw} -> no #${fragment} in ${relative(root, target).split(sep).join('/')}`);
      }
    }
  }
  return { problems, pages: pages.length, links, external };
}

function main(argv) {
  const dir = resolve(argv[0] ?? join(here, '..', 'site'));
  if (!existsSync(dir)) {
    console.error(`check-docs-site: ${dir} does not exist. Run npm run docs:api first.`);
    return 2;
  }
  const r = checkSite(dir);
  if (r.problems.length) {
    console.error(`check-docs-site: ${r.problems.length} problem${r.problems.length === 1 ? '' : 's'}:`);
    for (const p of r.problems.slice(0, 60)) console.error(`  ${p}`);
    if (r.problems.length > 60) console.error(`  ... and ${r.problems.length - 60} more`);
    return 1;
  }
  console.log(`check-docs-site: ok (${r.pages} pages, ${r.links} internal links resolve, ${r.external} external not followed).`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exit(main(process.argv.slice(2)));
