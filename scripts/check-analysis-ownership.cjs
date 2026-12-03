// Ownership check for the project analysis (packages/core/DESIGN.md 4.8, item 1).
//
// The crawler, the completeness checks, the unreferenced-resource search, the broken-reference finder and
// the DITAVAL / profiling reader live in @dita-viewer/core. The extension picks, shows and applies; it must
// not grow a second copy. This fails when a file under src/ (tests excepted):
//   - imports `sax` (the only XML reader the extension may use is the one in core, behind its API);
//   - is named after a module of the 4.2 table that moved to core (mapCrawl, mapChecks, ditaval, ...);
//   - declares its own copy of core's profiling attribute list or DITAVAL reader.
// What it cannot see: a reader written without a name above (it checks the usual ways, not intent). The
// webview filter script keeps its own copy of the DITAVAL lookup on purpose (it runs in a page that cannot
// import core); the extension test "agrees with the core" pins that copy instead.
//
// Usage: node scripts/check-analysis-ownership.cjs
// (CHECK_OWNERSHIP_ROOT=<dir> checks another tree with the same src/ layout; the test uses it.)
const fs = require('fs');
const path = require('path');

const ROOT = process.env.CHECK_OWNERSHIP_ROOT ? path.resolve(process.env.CHECK_OWNERSHIP_ROOT) : path.resolve(__dirname, '..');
const SKIP_DIR = /(^|\/)(test|test-e2e|test-visual|node_modules|dist|dist-test)(\/|$)/;

/** Modules the 4.2 table moved to core; a file or folder of the same name in src/ is a copy come back. */
const MOVED = ['mapCrawl', 'mapCrawlTypes', 'mapChecks', 'mapCheckMessages', 'mapXmlScan', 'ditaClass', 'ditaval', 'unreferencedResources', 'mapReferenceTools', 'brokenRefs', 'refRenameEdits'];

const RULES = [
  { re: /from\s+['"]sax['"]|require\(\s*['"]sax['"]\s*\)|import\(\s*['"]sax['"]\s*\)/, why: 'imports sax: XML is read by core' },
  { re: /\b(?:const|let|var)\s+PROFILING_ATTRS\b|\b(?:const|let|var)\s+PROFILE_ATTRS\b/, why: 'declares its own profiling attribute list: use PROFILE_ATTRS from core' },
  { re: /\bfunction\s+(?:parseDitaval|parseDitavalRules|parseDitavalFilter|ditavalAction)\b|\b(?:const|let)\s+(?:parseDitaval|parseDitavalRules|parseDitavalFilter|ditavalAction)\s*=/, why: 'implements a DITAVAL reader or lookup: use the one in core' },
  { re: /['"]<prop\b|<prop\s+att=|['"]passthrough['"]\s*[,)\]]/, why: 'reads DITAVAL <prop> elements itself' },
];

// The webview filter script is a string the page runs; it may not import core, so it carries a copy of the
// lookup (see above). Only that file is exempt from the last two rules.
const WEBVIEW_COPY = 'src/editor/webview/profilingFilterScript.ts';

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).split(path.sep).join('/');
    if (SKIP_DIR.test(rel)) continue;
    if (entry.isDirectory()) {
      if (MOVED.includes(entry.name)) out.push({ rel, why: 'a folder of a module that moved to core' });
      walk(full, out);
    } else if (/\.ts$/.test(entry.name) && !/\.d\.ts$/.test(entry.name)) {
      const stem = entry.name.replace(/\.ts$/, '');
      if (MOVED.includes(stem)) out.push({ rel, why: 'a module that moved to core' });
      // Comment lines say what a DITAVAL looks like without reading one, so they are not looked at.
      const text = fs
        .readFileSync(full, 'utf8')
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
        .join('\n');
      RULES.forEach((rule, i) => {
        if (rel === WEBVIEW_COPY && i >= 2) return;
        if (rule.re.test(text)) out.push({ rel, why: rule.why });
      });
    }
  }
}

const found = [];
walk(path.join(ROOT, 'src'), found);
if (found.length > 0) {
  console.error('Analysis ownership: the extension carries logic that belongs to @dita-viewer/core:');
  for (const f of found) console.error(`  ${f.rel}: ${f.why}`);
  process.exit(1);
}
console.log('Analysis ownership: ok');
