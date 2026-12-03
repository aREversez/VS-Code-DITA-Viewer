// Start the built server on a free port, ask it for the sample, and try to read what it must not give out.
//
//   npm run verify
//
// The server's root is a COPY of ../sample inside a temporary folder, next to a folder it must never reach:
//
//   <tmp>/root/            the sample, plus leak.dita and link.dita
//   <tmp>/root-outside/    secret.dita, whose text is SECRET below ("root-outside" starts with "root" on purpose:
//                          a check that compares string prefixes lets it through)
//
// This is a kill test: it must fail when the server does not set the read roots, or does not ask
// `isPathInside`. leak.dita sits INSIDE the folder and pulls a paragraph of secret.dita in with a conref; the
// `path` guard never sees that, only `setReadRoots` stops it. Shown by mutation in the commit message.

import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGE_EXT } from '@dita-viewer/core';

const here = dirname(fileURLToPath(import.meta.url));
const server = join(here, 'dist', 'server.js');
if (!existsSync(server)) {
  console.error('dist/server.js is missing: run `npm run build` in examples/http-server first');
  process.exit(1);
}

const SECRET = 'TOP-SECRET-OUTSIDE';
const topic = (id, body) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${id}</title><body class="- topic/body ">${body}</body></topic>\n`;

const tmp = mkdtempSync(join(tmpdir(), 'dita-http-'));
const root = join(tmp, 'root');
const outside = join(tmp, 'root-outside');
cpSync(resolve(here, '..', 'sample'), root, { recursive: true });
mkdirSync(outside);
writeFileSync(join(outside, 'secret.dita'), topic('secret', `<p class="- topic/p " id="p1">${SECRET}</p>`));
writeFileSync(join(outside, 'secret.png'), SECRET);
writeFileSync(join(root, 'leak.dita'), topic('leak', '<p class="- topic/p " conref="../root-outside/secret.dita#secret/p1"/><p class="- topic/p ">own text</p>'));
let linked = true;
try {
  symlinkSync(join(outside, 'secret.dita'), join(root, 'link.dita'));
} catch {
  linked = false; // no right to make symlinks (Windows): that one probe is skipped, and says so
}

const child = spawn(process.execPath, [server, root], { stdio: ['ignore', 'pipe', 'inherit'] });
const failures = [];
const stop = () => {
  child.kill();
  rmSync(tmp, { recursive: true, force: true });
};

const base = await new Promise((ok, fail) => {
  let seen = '';
  // Cleared as soon as the server answers: a pending timer would keep this process alive for its full ten seconds.
  const timer = setTimeout(() => fail(new Error('server did not start within 10 s')), 10000);
  child.stdout.on('data', (d) => {
    seen += d;
    const m = /listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(seen);
    if (m) {
      clearTimeout(timer);
      ok(m[1]);
    }
  });
  child.on('exit', (code) => fail(new Error(`server exited with ${code} before it listened`)));
}).catch((e) => {
  console.error('http-server: ' + e.message);
  stop();
  process.exit(1);
});

let gets = 0;
async function get(path) {
  gets++;
  const r = await fetch(base + path, { redirect: 'manual' });
  return { status: r.status, type: r.headers.get('content-type') ?? '', body: await r.text() };
}
function expect(label, ok, detail) {
  if (!ok) failures.push(`${label}${detail ? `\n    ${detail}` : ''}`);
}

// ---- it works -------------------------------------------------------------------------------------------
let r = await get('/');
expect('GET / lists guide.ditamap', r.status === 200 && r.body.includes('guide.ditamap'), `status ${r.status}`);

r = await get('/topic?path=intro.dita');
expect('GET /topic renders intro.dita', r.status === 200 && r.body.includes('<h1') && r.body.includes('dita-content.css'), `status ${r.status}`);

r = await get('/check?map=guide.ditamap');
let report = [];
try {
  report = JSON.parse(r.body);
} catch {
  /* reported below */
}
const install = report.find?.((f) => f.file === 'install.dita');
expect('GET /check reports the broken reference of install.dita', r.status === 200 && install?.diagnostics?.some((d) => /troubleshooting/.test(d.message)), `status ${r.status}: ${r.body.slice(0, 200)}`);

r = await get('/file?path=images/overview.png');
expect('GET /file serves the sample image', r.status === 200 && r.type === 'image/png', `status ${r.status}, ${r.type}`);

// Every extension the filter admits must be served as an image, not as a download the browser will not show.
for (const ext of ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'tif', 'tiff', 'ico', 'emf'].filter((e) => IMAGE_EXT.test('x.' + e))) {
  writeFileSync(join(root, `probe.${ext}`), 'x');
  r = await get(`/file?path=probe.${ext}`);
  expect(`GET /file serves .${ext} as an image`, r.status === 200 && r.type.startsWith('image/'), `status ${r.status}, ${r.type}`);
}

r = await get('/dita-content.css');
expect('GET /dita-content.css is css', r.status === 200 && r.type.startsWith('text/css') && r.body.length > 1000, `status ${r.status}, ${r.type}`);

// A name that passes both guards but names nothing is a 404, not a 500 from an unguarded read.
r = await get('/file?path=no-such-image.png');
expect('GET /file for a missing image is 404', r.status === 404, `status ${r.status}`);

// ---- it refuses -----------------------------------------------------------------------------------------
const refused = [
  ['/topic?path=../root-outside/secret.dita', 'a ".." out of the folder'],
  ['/topic?path=..%2Froot-outside%2Fsecret.dita', 'the same, percent-encoded'],
  ['/topic?path=' + encodeURIComponent(join(outside, 'secret.dita')), 'an absolute path'],
  ['/check?map=../root-outside/secret.dita', 'a map outside the folder'],
  ['/file?path=../root-outside/secret.png', 'an image outside the folder'],
];
if (linked) refused.push(['/topic?path=link.dita', 'a symlink inside the folder that points out of it']);
else console.log('http-server: symlink probe skipped (this system does not let this user create one)');

for (const [path, what] of refused) {
  r = await get(path);
  expect(`${what} is refused`, r.status === 403 && !r.body.includes(SECRET), `GET ${path}: status ${r.status}`);
}

// The conref is inside the folder, its target is not. The page must render and must not hold the target.
r = await get('/topic?path=leak.dita');
expect('a conref out of the folder renders without the target text (setReadRoots)', r.status === 200 && r.body.includes('own text') && !r.body.includes(SECRET), `status ${r.status}, secret ${r.body.includes(SECRET) ? 'LEAKED' : 'absent'}, own text ${r.body.includes('own text') ? 'present' : 'missing'}`);

stop();
if (failures.length) {
  console.error(`http-server: ${failures.length} problem(s)`);
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log(`http-server: ${gets - refused.length} requests answered, ${refused.length + 1} attempts to read outside the folder refused`);
