# @dita-viewer/core

A host-agnostic DITA engine for building DITA-powered applications: parsing, key and reference resolution,
conditional processing (profiling and DITAVAL, with flags), diagnostics, project analysis (completeness checks,
unreferenced resources, broken references, the reference graph), completion, and HTML rendering of topics, maps,
books and sites for preview and in-app display. It runs in Node and, through its portable entry, in a browser or
a worker.

It is the engine of the [VS Code DITA Viewer](https://github.com/aREversez/VS-Code-DITA-Viewer) (this package
lives in that repository, under `packages/core`) and of [obsidian-dita](https://github.com/aREversez/obsidian-dita),
the reference integration.

**What it is not.** It is not a DITA-OT replacement. It renders for reading and checks what an editor needs; it does
not aim at publishing-grade output (full specialization handling, chunking, PDF, and so on). What it supports, and
what it does not, is one table per feature in [COVERAGE.md](COVERAGE.md), each row tied to a test.

## Install

```sh
npm install @dita-viewer/core
```

The package ships CommonJS (`dist/`, with the type declarations) and ES modules (`dist-esm/`, for bundlers),
is tested on Node 20 and 22, and has one dependency (`sax`).

## Quickstart: Node

Render a map as one page, then run the completeness checks on it. The snippet writes its own tiny project to a
temporary folder so that it runs as it stands.

```ts run
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysisHostFromFileSystem, crawlMaps, DEFAULT_COMPLETENESS_OPTIONS, renderBookXml, runChecks } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';

const dir = mkdtempSync(join(tmpdir(), 'dita-'));
const mapPath = join(dir, 'guide.ditamap');
const mapXml = '<map class="- map/map "><title class="- topic/title ">Guide</title>' +
  '<topicref class="- map/topicref " href="intro.dita"/></map>';
writeFileSync(mapPath, mapXml);
writeFileSync(
  join(dir, 'intro.dita'),
  '<topic class="- topic/topic " id="intro"><title class="- topic/title ">Introduction</title>' +
    '<body class="- topic/body "><p class="- topic/p ">See <xref class="- topic/xref " href="gone.dita"/>.</p></body></topic>',
);

// 1. Render: the whole map on one page. `members` lists the topic files that were read.
const book = renderBookXml({ xml: mapXml, docDir: dir });
console.log(book.title, book.members.length, 'topic(s),', book.html.length, 'characters of HTML');

// 2. Check: crawl from the root map, then run the checks the crawl feeds.
const host = analysisHostFromFileSystem(nodePlatform);
const crawl = await crawlMaps([mapPath], host);
const issues = await runChecks(crawl, DEFAULT_COMPLETENESS_OPTIONS, { host });
for (const issue of issues) console.log(issue.severity, issue.category, issue.message);
if (!issues.some((i) => i.category === 'missing-reference')) throw new Error('expected the broken xref to be reported');
```

`renderMapXml` renders the outline of a map and `renderSiteXml` one topic at a time with a sidebar manifest;
`renderTopicXml` renders a single topic. The HTML they return is styled by `styles/dita-content.css`
(see [Styling](#styling)).

Elements need a `class` attribute, as in the snippet: core reads the DITA class hierarchy from `@class` and
does not load a DTD, so a topic without the attributes is reported by the `class-format` check. Documents that
carry a DOCTYPE the editor resolves get their classes from the DTD in the host, not here.

## Quickstart: browser

`@dita-viewer/core/portable` reaches no Node built-in. The rendering and checking functions read files
synchronously (see [I/O contract](#io-contract)), so a host whose file API is asynchronous loads the files it
needs first and hands them over as a memory file system.

```ts run
import { createEngine, createMemoryFileSystem, posixPath } from '@dita-viewer/core/portable';

const mapXml = '<map class="- map/map "><title class="- topic/title ">Guide</title>' +
  '<topicref class="- map/topicref " href="intro.dita"/></map>';
const files = {
  '/ws/guide.ditamap': mapXml,
  '/ws/intro.dita':
    '<topic class="- topic/topic " id="intro"><title class="- topic/title ">Introduction</title>' +
    '<body class="- topic/body "><p class="- topic/p ">Hello.</p></body></topic>',
};

const engine = createEngine({ fs: createMemoryFileSystem(files), path: posixPath });
const book = engine.renderBookXml({ xml: mapXml, docDir: '/ws' });
if (!book.html.includes('Introduction')) throw new Error('the topic was not rendered');
console.log(book.title, book.members);
```

The loader is the part that belongs to the page. This one reads a folder the user picked with
`<input type="file" webkitdirectory>` into the `files` object that `createMemoryFileSystem` takes:

```ts check
import type { MemoryFileContent } from '@dita-viewer/core/portable';

export async function loadFolder(input: HTMLInputElement): Promise<{ files: Record<string, MemoryFileContent>; root: string }> {
  const files: Record<string, MemoryFileContent> = {};
  let root = '';
  for (const file of Array.from(input.files ?? [])) {
    // webkitRelativePath is "folder/sub/a.dita"; keep it as an absolute POSIX path under /ws
    const path = '/ws/' + file.webkitRelativePath;
    root ||= '/ws/' + file.webkitRelativePath.split('/')[0];
    files[path] = /\.(dita|ditamap|xml|ditaval)$/i.test(file.name) ? await file.text() : new Uint8Array(await file.arrayBuffer());
  }
  return { files, root };
}
```

A bundle that uses `createEngine` contains the whole engine, because its methods are looked up by name and a bundler
cannot tell which ones are used. A host that only needs parsing, profiling or completion imports those pure
functions from the same entry and gets a much smaller bundle. The in-memory platform is POSIX-only (`/`, no drive
letters).

## Recipes

Each block is a program of its own and runs against the built package. They use an in-memory project, so they
need no files; on Node, `nodePlatform` makes the same calls read the disk.

**Choose the checks, and read the messages.** `CHECK_IDS` names the checks a host can switch on;
`optionsFromSettings` turns a list of them (and DITAVAL files for `useDitaval`) into the options `runChecks` takes.
An `Issue` carries a `category` from `ISSUE_CATEGORIES` and a code with arguments in `msg`; `formatMessage` renders
it in English, and `MESSAGE_TEMPLATES` holds the templates, for a host that words its own.

```ts run
import {
  analysisHostFromFileSystem, CHECK_IDS, crawlMaps, formatMessage, ISSUE_CATEGORIES, MESSAGE_TEMPLATES, optionsFromSettings, runChecks,
} from '@dita-viewer/core';
import { createMemoryFileSystem, posixPath } from '@dita-viewer/core/portable';

const files = {
  '/ws/guide.ditamap': '<map class="- map/map "><topicref class="- map/topicref " href="intro.dita"/></map>',
  '/ws/intro.dita':
    '<topic class="- topic/topic " id="intro"><title class="- topic/title ">Intro</title>' +
    '<body class="- topic/body "><p class="- topic/p ">See <xref class="- topic/xref " href="gone.dita"/>.</p></body></topic>',
};
const host = analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });

const enabled = CHECK_IDS.filter((id) => id !== 'reportUnreferencedLinks');
const crawl = await crawlMaps(['/ws/guide.ditamap'], host);
const issues = await runChecks(crawl, optionsFromSettings(enabled, []), { host });

for (const category of ISSUE_CATEGORIES) {
  for (const issue of issues.filter((i) => i.category === category)) {
    console.log(category, '|', formatMessage(issue.msg), '|', MESSAGE_TEMPLATES[issue.msg.code]);
  }
}
if (!issues.some((i) => i.category === 'missing-reference')) throw new Error('expected the broken xref to be reported');
```

**Run one check set over maps and DITAVAL groups.** `CHECK_PRESETS` holds the two shared starting points
(`oxygen`, the editor's defaults, and `build`, which adds the duplicate id and key checks); `resolveCheckOptions`
turns a preset plus explicit switches into the options `runChecks` takes, and refuses an unknown name.
`parseCheckDitaval` reads a DITAVAL strictly — a file that is not well-formed or not a `<val>` root throws,
naming the file, instead of silently filtering nothing. `runCheckSet` is the run the editor and the build tools
share: one crawl per DITAVAL group, duplicates kept only within a publication, one de-duplicated finding list.
[CHECK-PARITY.md](CHECK-PARITY.md) records what the products deliberately do differently and how parity is tested.

```ts run
import {
  analysisHostFromFileSystem, CHECK_PRESETS, parseCheckDitaval, resolveCheckOptions, runCheckSet,
} from '@dita-viewer/core';
import { createMemoryFileSystem, posixPath } from '@dita-viewer/core/portable';

const files = {
  '/ws/guide.ditamap':
    '<map class="- map/map "><topicref class="- map/topicref " href="intro.dita"/>' +
    '<topicref class="- map/topicref " href="hidden.dita" audience="internal"/></map>',
  '/ws/intro.dita': '<topic class="- topic/topic " id="intro"><title class="- topic/title ">Intro</title></topic>',
  '/ws/hidden.dita': '<topic class="- topic/topic " id="hidden"><title class="- topic/title ">Hidden</title></topic>',
  '/ws/hide.ditaval': '<val><prop action="exclude" att="audience" val="internal"/></val>',
};
const host = analysisHostFromFileSystem({ fs: createMemoryFileSystem(files), path: posixPath });

const config = { preset: 'build' as const, checks: { reportUnreferencedLinks: false } };
const options = resolveCheckOptions(config, []);
if (!options.checkDuplicateTopicIds || options.reportUnreferencedLinks) throw new Error('preset and override disagree');
if (CHECK_PRESETS.oxygen.checkDuplicateTopicIds) throw new Error('oxygen leaves duplicate ids off');

const filter = parseCheckDitaval(files['/ws/hide.ditaval'], 'hide.ditaval');
if (!filter.excludes({ audience: 'internal' })) throw new Error('the filter should exclude audience=internal');
try {
  parseCheckDitaval('<map/>', 'not-a.ditaval');
  throw new Error('a map is not a DITAVAL');
} catch (err) {
  if (!String(err).includes('not a DITAVAL file')) throw err;
}

const filtered = await runCheckSet(
  { maps: [{ map: '/ws/guide.ditamap', ditaval: '/ws/hide.ditaval' }], config, root: '/ws' },
  host,
);
if (filtered.runs.length !== 1) throw new Error('one DITAVAL group is one run');
if (!filtered.filesRead.includes('/ws/intro.dita') || filtered.filesRead.includes('/ws/hidden.dita')) {
  throw new Error('the filter should keep intro.dita and drop hidden.dita');
}
const plain = await runCheckSet({ maps: [{ map: '/ws/guide.ditamap' }], config, root: '/ws' }, host);
if (!plain.filesRead.includes('/ws/hidden.dita')) throw new Error('without a DITAVAL both topics are crawled');
```

**Fix broken references, and follow a rename.** `findBrokenRefs` reads one file's text and says which references
point nowhere; `proposeFixes` looks for the file each one probably meant in a `buildFileIndex` of the project's paths.
`computeRefEdits` goes the other way: given files that were renamed, it returns the text edits that keep every
reference to them working. Nothing is written; the edits are for the host to apply.

```ts run
import { buildFileIndex, computeRefEdits, findBrokenRefs, proposeFixes } from '@dita-viewer/core';
import { posixPath } from '@dita-viewer/core/portable';

const files = [
  { path: '/ws/guide.ditamap', text: '<map class="- map/map "><topicref class="- map/topicref " href="intro.dita"/></map>' },
  { path: '/ws/old/usage.dita', text: '<topic class="- topic/topic " id="u"><title class="- topic/title ">U</title></topic>' },
  {
    path: '/ws/intro.dita',
    text: '<topic class="- topic/topic " id="i"><title class="- topic/title ">I</title><body class="- topic/body ">' +
      '<p class="- topic/p "><xref class="- topic/xref " href="usage.dita"/></p></body></topic>',
  },
];
const known = new Set(files.map((f) => f.path));

// The xref says usage.dita; the file is in old/. Which file did the author mean?
const broken = findBrokenRefs({ file: files[2], exists: (p) => known.has(p), pathOps: posixPath });
const plan = proposeFixes({ broken, index: buildFileIndex([...known], posixPath), pathOps: posixPath });
if (broken.length !== 1 || plan.proposals.length !== 1) throw new Error('expected one broken reference and one proposal');
console.log(plan.proposals[0].kind, plan.proposals[0].candidates.length, 'candidate(s)');

// intro.dita is renamed: the map's href has to follow.
const edits = computeRefEdits({ renames: [{ oldPath: '/ws/intro.dita', newPath: '/ws/welcome.dita' }], files, pathOps: posixPath });
if (!edits.some((e) => e.path === '/ws/guide.ditamap')) throw new Error('expected an edit in the map');
console.log(edits.map((e) => `${e.path}: ${e.edits.length} edit(s)`).join('; '));
```

```ts run
import { buildFileIndex, findBrokenRefs, parseGitmodules, proposeFixes } from '@dita-viewer/core';
import { posixPath } from '@dita-viewer/core/portable';

// A .gitmodules file names its submodules; a missing target inside one is
// protected, so a same-named file of this repository is not preselected.
const protectedFolders = parseGitmodules('[submodule "vendor"]\n\tpath = vendor\n').map((p) => `/ws/${p}`);
const broken = findBrokenRefs({
  file: { path: '/ws/topic.dita', text: '<topic><body><xref href="vendor/gone.dita"/></body></topic>' },
  exists: () => false,
  pathOps: posixPath,
});
const plan = proposeFixes({
  broken,
  index: buildFileIndex(['/ws/other/gone.dita'], posixPath),
  pathOps: posixPath,
  protectedFolders,
});
if (!plan.proposals[0].protected || plan.proposals[0].preselect !== undefined) {
  throw new Error('expected the submodule target to be protected and not preselected');
}
```

**Resolve a topic against a chosen map.** `buildKeyMapForDocument` looks for maps in the folders above a topic. A host
that already knows the map (a CMS, a build for one product) passes it to `buildKeyMapFromMap`, and gives the renderer
that very Map: a copy of it loses the targets of `conkeyref` and `keyref`. A build that applies a DITAVAL also passes
`{ filter: parseDitavalFilter(xml) }`, so that a definition the build excludes does not supply the text of a key.

```ts run
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildKeyMapFromMap, renderTopicXml } from '@dita-viewer/core';

const dir = mkdtempSync(join(tmpdir(), 'dita-'));
const mapPath = join(dir, 'pro.ditamap');
writeFileSync(mapPath, '<map class="- map/map "><keydef class="+ map/topicref mapgroup-d/keydef " keys="notice" href="pro.dita"/></map>');
writeFileSync(
  join(dir, 'pro.dita'),
  '<topic class="- topic/topic " id="n"><title class="- topic/title ">N</title>' +
    '<body class="- topic/body "><p class="- topic/p " id="p1">Pro edition.</p></body></topic>',
);

const { html } = renderTopicXml({
  xml: '<topic class="- topic/topic " id="a"><title class="- topic/title ">A</title>' +
    '<body class="- topic/body "><p class="- topic/p " conkeyref="notice/p1"/>' +
    '<image class="- topic/image " href="logo.png"/></body></topic>',
  docDir: dir,
  keyMap: buildKeyMapFromMap(mapPath),
  headingLevel: 1,
  toResourceUrl: (absPath) => '/files/' + encodeURIComponent(absPath),
});
if (!html.includes('Pro edition.') || !html.includes('src="/files/')) throw new Error(html);
```

**Name files by their titles.** `makeCrawlTitleResolver` takes the result of `crawlMaps` and gives the title of a file
in that publication: keys filled in, content references resolved, the crawl's DITAVAL applied. Make one per crawl,
since a file can have another title in another publication.

```ts run
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysisHostFromFileSystem, crawlMaps, makeCrawlTitleResolver } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';

const mapPath = join(mkdtempSync(join(tmpdir(), 'dita-')), 'book.ditamap');
writeFileSync(
  mapPath,
  '<bookmap><booktitle><mainbooktitle><ph keyref="product"/> Guide</mainbooktitle></booktitle>' +
    '<frontmatter><keydef keys="product"><topicmeta><keywords><keyword>Solver</keyword></keywords></topicmeta></keydef></frontmatter></bookmap>',
);

const crawl = await crawlMaps([mapPath], analysisHostFromFileSystem(nodePlatform));
const titleOf = makeCrawlTitleResolver(crawl);
if (titleOf(mapPath) !== 'Solver Guide') throw new Error(titleOf(mapPath));
```

It reads through the file system of the active runtime, not through `host`, and inside the folders of `setReadRoots`
as they are when it is called.

**Read a topic as text.** `resolveTopicXml` gives the content as a tree instead of HTML, with references filled in.
Every node names the `file` and `sourceRange` it is written in, content that a reference brought in has `reusedAt`,
and `unresolved` lists what could not be filled in.

```ts run
import { resolveTopicXml, type ResolvedNode } from '@dita-viewer/core';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'dita-'));
writeFileSync(join(dir, 'lib.dita'), '<topic id="lib"><title>L</title><body><p id="p1">Shared text.</p></body></topic>');

const { root, unresolved } = resolveTopicXml({
  xml: '<topic id="a"><title>A</title><body><p>Own text.</p><p conref="lib.dita#lib/p1"/></body></topic>',
  docFile: join(dir, 'a.dita'),
});

// Text that is written in this topic. Reused text is read where it is written. An element with a conref is written
// here while its content is not, so test the text nodes: extractText would read the reused content too.
const ownText = (node: ResolvedNode): string =>
  node.reusedAt ? '' : node.type === 'text' ? (node.text ?? '') : node.children.map(ownText).join('');
const paragraphs: string[] = [];
const walk = (node: ResolvedNode): void => {
  if (node.tagName === 'p' && ownText(node)) paragraphs.push(ownText(node));
  node.children.forEach(walk);
};
walk(root!);
if (paragraphs.join('|') !== 'Own text.' || unresolved.length > 0) throw new Error(paragraphs.join('|'));
```

**Ask a DITAVAL.** `parseDitaval` reads the file; `isExcluded`, `ditavalAction` and `ditavalFlagFor` answer for the
values an element carries, and `createNodeEngine()` from `/node` is the engine on Node's file system for a host that
wants the engine's methods (and a state of its own) rather than the functions.

```ts run
import { ditavalAction, ditavalFlagFor, isExcluded, parseDitaval } from '@dita-viewer/core';
import { createNodeEngine } from '@dita-viewer/core/node';

const ditaval = parseDitaval(
  '<val><prop att="audience" val="admin" action="exclude"/>' +
    '<prop att="platform" val="linux" action="flag" color="blue"/></val>',
);
if (ditavalAction(ditaval, 'audience', 'admin') !== 'exclude') throw new Error('expected admin to be excluded');
if (!isExcluded({ audience: ['admin'] }, { ditaval })) throw new Error('expected the admin paragraph to be left out');
console.log('linux flag:', ditavalFlagFor(ditaval, { platform: ['linux'] })?.color);

const engine = createNodeEngine();
console.log('engine renders:', typeof engine.renderBookXml);
```

## Entry points

- `@dita-viewer/core` — as before. Loading it installs Node's `fs` and `path` as the default platform, so every function works with no setup.
- `@dita-viewer/core/portable` — for hosts without Node (a browser, a worker). No Node built-in is reachable from it. It exports what needs no platform at top level (parsing, profiling, completion, the language utilities) and `createEngine(platform)`, which gives the rest (rendering, key spaces, diagnostics, reference resolution) as methods. `createMemoryFileSystem(files)` and `posixPath` make a platform over files the host has already loaded; a host whose own file API is asynchronous loads what it needs first, because the engine reads synchronously (see [I/O contract](#io-contract)).
- `@dita-viewer/core/node` — `nodePlatform` and `createNodeEngine()`, an engine on Node's fs and path with state of its own.
- `@dita-viewer/core/internal` and `@dita-viewer/core/portable/internal` — the internal tier (the same two platforms as the root and `/portable`): the building blocks the VS Code extension uses. Not covered by the stability policy below.
A bundle that uses `createEngine` contains the whole engine, because its methods are looked up by name and a bundler cannot tell which ones are used; a host that only needs parsing, profiling or completion imports those pure functions and gets a much smaller bundle. Functions an engine hands out (the resolvers from `makeFileCache` and friends, a render context) stay bound to that engine, however late they are called.

Two engines never share source overlays, caches, read roots or counters. The in-memory platform is POSIX-only (`/`, no drive letters). `packages/core/DESIGN.md` has the design and the roadmap.

## I/O contract

Core never writes. How it reads depends on which part you call:

- **Synchronous: `Platform.fs` and everything built on it.** Parsing, rendering (`renderTopicXml`, `renderMapXml`,
  `renderSiteXml`, `renderBookXml`), key spaces, diagnostics and reference resolution read through
  `Platform.fs`, whose methods return values and throw, and they return values, not Promises. A host whose file
  API is asynchronous loads the files first and passes them to `createMemoryFileSystem`.
- **Promise-based: `AnalysisHost` and the project analysis.** `crawlMaps` and the other whole-project functions
  take an `AnalysisHost`, whose `readFile`, `exists` and folder listing return Promises and which may report
  cancellation. A host may also supply `isUtf8`, which the `non-utf8-file` check uses to test the bytes of a file
  whose text held U+FFFD; without it that check reports nothing. `analysisHostFromFileSystem(platform)` makes one
  from a synchronous platform.
- **The promise.** The synchronous methods stay synchronous for the whole 1.x line: a stable function that returns a
  value does not start returning a Promise, and `Platform.fs` does not become asynchronous. A host that cannot preload
  its files would need a new entry point next to the current ones, not a change to them. `AnalysisHost` stays
  Promise-based.

## Stability and versions

The package has two tiers. **Stable** names are the entry points a host calls, their input and result types, and
the engine factory; they are listed in `src/apiTiers.ts`, and everything the API report (`api/*.api.txt`) lists
under the root, `/portable` and `/node` entries is stable. **Internal** names are
exported from `@dita-viewer/core/internal` and `@dita-viewer/core/portable/internal`.

- Covered by the policy: the stable names of every entry, the entry paths in `exports`, the stylesheet paths, the token list of `TOKENS.md`, and the rendered HTML as far as the stylesheet selects it (class names and structure).
- Rendered HTML: the class names and structure that the stylesheet and `TOKENS.md` select on do not change except as a breaking change. Any other change to the output (text, attribute values, whitespace, new or removed markup the stylesheet does not select) is made only in a minor release, with an "Output" entry in [CHANGELOG.md](CHANGELOG.md), never in a patch release. A host that compares output byte for byte (golden files) should read that entry before moving a minor version.
- What a check reports: which findings a completeness check files (one added, removed or moved, a severity or category changed) is output too. It changes only in a minor release, with an "Output" entry in [CHANGELOG.md](CHANGELOG.md), never in a patch release; a host that keeps a baseline of findings should read that entry before moving a minor version.
- Lists that grow: `ISSUE_CATEGORIES` (and `IssueCategory`), `CHECK_IDS` and the codes of `MESSAGE_TEMPLATES` (`MsgCode`) may gain members in a minor release, and lose or rename one only as a breaking change. A host handles a member it does not know: a `Record<IssueCategory, ...>` written out in full stops compiling when a category is added, a `Partial<Record<...>>` or a default branch does not. An `Issue`'s `category`, code and arguments are the contract; its `message` is a convenience.
- Not covered: the two internal entries, the layout of `dist/`, deprecated names (they follow the rule below), names ending in `ForTesting`, and the wording of English messages (an `Issue`'s code and arguments are the contract, its `message` is a convenience).
- A breaking change to a stable name is made only in a major release and is listed under "Breaking" in [CHANGELOG.md](CHANGELOG.md). A removal or rename is preceded by a release that deprecates the name. A patch release changes no stable signature and adds no required field to an input type.
- A result type may gain fields. An input type, one a host builds, may gain optional fields only.
- A deprecation is a `@deprecated` tag, which TypeScript shows in the editor, and a CHANGELOG entry. Core never logs, so a consumer that does not use TypeScript sees nothing; read the CHANGELOG before moving a minor version.
- A deprecation lasts at least one minor release.
- The output rules above (rendered HTML, what a check reports) and the lists that grow are minor-release matters, not major: they are not breaking changes, so a small fix to a rendered text or a finding does not need a new major version.
- Import from `/internal` only with an exact version pin (`"@dita-viewer/core": "1.12.0"`), or accept that a minor release can break you.

Since 0.7.0 the internal names are exported by the internal entries only; CHANGELOG.md lists each one under "Breaking".

## Styling

`styles/dita-content.css` styles the HTML the renderers produce. It reads host tokens (`--dita-fg`, `--dita-bg`,
`--dita-link`, ...), which the host defines on the element that carries the content; every use has a fallback.
The token list and what each means is [styles/TOKENS.md](styles/TOKENS.md).

```js check
import { createRequire } from 'node:module';

const css = createRequire(import.meta.url).resolve('@dita-viewer/core/styles/dita-content.css');
console.log('load this file next to the rendered HTML:', css);
```

## More

- [API reference](https://areversez.github.io/VS-Code-DITA-Viewer/): every stable name with its summary, generated from the
  declarations at each release.
- [COVERAGE.md](COVERAGE.md): what is supported, partial, unsupported or out of scope, per DITA feature.
- [CHANGELOG.md](CHANGELOG.md): what changed in each release, and what is deprecated.
- [ARCHITECTURE.md](https://github.com/aREversez/VS-Code-DITA-Viewer/blob/main/packages/core/ARCHITECTURE.md): for maintainers (provenance, editing, builds, publishing);
  [DESIGN.md](https://github.com/aREversez/VS-Code-DITA-Viewer/blob/main/packages/core/DESIGN.md) is the design record and the roadmap.
- [obsidian-dita](https://github.com/aREversez/obsidian-dita) is a complete host built on the package from npm.
- Examples, each built and run in CI against a small sample project, using stable names only:
  [node-cli](https://github.com/aREversez/VS-Code-DITA-Viewer/tree/main/examples/node-cli) (render, check, unreferenced files and the reference graph on Node),
  [http-server](https://github.com/aREversez/VS-Code-DITA-Viewer/tree/main/examples/http-server) (a server on `node:http` with the read boundary, and a test that tries to escape it),
  [browser-app](https://github.com/aREversez/VS-Code-DITA-Viewer/tree/main/examples/browser-app) (a page that renders a folder the user picks, from `/portable`, in Chromium).

## For maintainers

Provenance of the files, how the package is edited next to the extension, the two builds and publishing are in
[ARCHITECTURE.md](https://github.com/aREversez/VS-Code-DITA-Viewer/blob/main/packages/core/ARCHITECTURE.md).
