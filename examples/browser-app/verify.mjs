// Open the built page in Chromium, pick ../sample through the page's own folder input, and check that the page
// rendered the map and that no Node module came with it.
//
//   npm run build && npm run verify      (needs Playwright's Chromium: `npx playwright install chromium`)
//
// jsdom would not do: what is checked here is that the bundle runs in a browser engine at all, which is the point
// of /portable. Playwright's setInputFiles on a `webkitdirectory` input fills `webkitRelativePath` the way a user's
// pick does, so loadFolder in src/app.ts is the code under test, not a stand-in for it.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createStaticServer } from './static-server.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const sample = resolve(here, '..', 'sample');
const bundle = join(here, 'dist', 'app.js');
if (!existsSync(bundle)) {
  console.error('dist/app.js is missing: run `npm run build` in examples/browser-app first');
  process.exit(1);
}

const failures = [];
const expect = (ok, what) => {
  if (!ok) failures.push(what);
};

// 1. The bundle itself: no Node built-in, no CommonJS require left in it.
const code = readFileSync(bundle, 'utf8');
expect(!/\brequire\(\s*["'](?:node:)?(?:fs|path|os|url|child_process|module|worker_threads)["']/.test(code), 'dist/app.js requires a Node built-in');
expect(!/from\s*["']node:/.test(code) && !/\bprocess\.(?:platform|versions|cwd)\b/.test(code), 'dist/app.js refers to node: or the process object');

const server = createStaticServer();
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const empty = mkdtempSync(join(tmpdir(), 'dita-empty-'));
writeFileSync(join(empty, 'notes.txt'), 'no map here');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000); // a missing element is a failure to report, not a reason to wait half a minute
  const problems = [];
  const requests = [];
  page.on('console', (m) => m.type() === 'error' && problems.push('console error: ' + m.text()));
  page.on('pageerror', (e) => problems.push('page error: ' + e.message));
  page.on('requestfailed', (r) => problems.push('request failed: ' + r.url()));
  page.on('request', (r) => requests.push(r.url()));

  await page.goto(origin + '/');
  const status = page.locator('#status');
  const settled = () => page.waitForFunction(() => { const t = document.getElementById('status')?.textContent ?? ''; return t !== '' && t !== 'Loading…'; });

  // 2. The sample, through the page's loader.
  await page.setInputFiles('#picker', sample);
  await settled();
  expect((await status.textContent()) === 'Sample Guide: 3 topic(s)', `status was "${await status.textContent()}"`);
  expect((await page.locator('#out h1.dita-book-title').textContent()) === 'Sample Guide', 'the book title is not in the page');
  const titles = await page.locator('#out h1.topictitle1').allTextContents();
  expect(JSON.stringify(titles) === JSON.stringify(['Introduction', 'Installation', 'Usage']), `topic titles were ${JSON.stringify(titles)}`);
  // The keyref in intro.dita resolved, so the key map was built from the memory file system.
  expect((await page.locator('#out a.xref[data-dita-book-xref$="/usage.dita"]').count()) === 1, 'the keyref to usage.dita did not resolve');
  // The image came from bytes in memory, as a blob URL, and the browser decoded it. showMap returns before the
  // image has loaded (the status text is already final), so wait for the decode: reading naturalWidth right after
  // `settled()` fails now and then (width 0).
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  const images = await page.evaluate(() => [...document.images].map((i) => ({ src: i.src.slice(0, 5), width: i.naturalWidth })));
  expect(images.length === 1 && images[0].src === 'blob:' && images[0].width > 0, `images were ${JSON.stringify(images)}`);
  // The stylesheet applies: core's CSS gives the book title its own size, not the browser's default h1.
  const sized = await page.evaluate(() => getComputedStyle(document.querySelector('#out h1.topictitle1')).fontSize);
  expect(/px$/.test(sized), 'no computed style on a topic title');

  // 3. A folder with no map says so on the page instead of failing silently.
  await page.setInputFiles('#picker', empty);
  await page.waitForFunction(() => document.getElementById('status')?.dataset.error === 'true');
  expect(/no \.ditamap/.test((await status.textContent()) ?? ''), `status for an empty folder was "${await status.textContent()}"`);

  // 3b. Picking the sample again recovers: the error colour goes with the error. (`settled()` would return at once
  // here, since the error text is already on the page, so wait for the success text itself.)
  await page.setInputFiles('#picker', sample);
  await page.waitForFunction(() => document.getElementById('status')?.textContent === 'Sample Guide: 3 topic(s)');
  expect(await page.evaluate(() => document.getElementById('status')?.dataset.error === undefined), 'the error mark stayed on the status after a good pick');
  expect((await page.locator('#out h1.dita-book-title').count()) === 1, 'the book is not back on the page after the empty folder');

  // 4. Nothing but this server and the page's own blobs was asked for: no Node module, no CDN.
  const foreign = requests.filter((u) => !u.startsWith(origin + '/') && !u.startsWith('blob:' + origin));
  expect(foreign.length === 0, `requests outside the page: ${foreign.join(', ')}`);
  expect(requests.every((u) => !/node_modules|\/node:|\/fs(?:\.js)?$/.test(u)), 'a request asked for a Node module');
  failures.push(...problems);
} catch (err) {
  failures.push('stopped early: ' + String(err instanceof Error ? err.message : err).split('\n')[0]);
} finally {
  await browser.close();
  server.close();
  rmSync(empty, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`browser-app: ${failures.length} problem(s)`);
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log('browser-app: the sample renders in Chromium from /portable, with no Node module');
