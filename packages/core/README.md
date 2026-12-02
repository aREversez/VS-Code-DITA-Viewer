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

`@dita-viewer/core/portable` reaches no Node built-in. Core reads files synchronously and never writes, so a host
whose file API is asynchronous loads the files it needs first and hands them over as a memory file system.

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

## Entry points

- `@dita-viewer/core` — as before. Loading it installs Node's `fs` and `path` as the default platform, so every function works with no setup.
- `@dita-viewer/core/portable` — for hosts without Node (a browser, a worker). No Node built-in is reachable from it. It exports what needs no platform at top level (parsing, profiling, completion, the language utilities) and `createEngine(platform)`, which gives the rest (rendering, key spaces, diagnostics, reference resolution) as methods. `createMemoryFileSystem(files)` and `posixPath` make a platform over files the host has already loaded; a host whose own file API is asynchronous loads what it needs first, because core reads synchronously and never writes.
- `@dita-viewer/core/node` — `nodePlatform` and `createNodeEngine()`, an engine on Node's fs and path with state of its own.
- `@dita-viewer/core/internal` and `@dita-viewer/core/portable/internal` — the internal tier (the same two platforms as the root and `/portable`): the building blocks the VS Code extension uses. Not covered by the stability policy below.
A bundle that uses `createEngine` contains the whole engine, because its methods are looked up by name and a bundler cannot tell which ones are used; a host that only needs parsing, profiling or completion imports those pure functions and gets a much smaller bundle. Functions an engine hands out (the resolvers from `makeFileCache` and friends, a render context) stay bound to that engine, however late they are called.

Two engines never share source overlays, caches, read roots or counters. The in-memory platform is POSIX-only (`/`, no drive letters). `packages/core/DESIGN.md` has the design and the roadmap.

## Stability and versions

The package has two tiers. **Stable** names are the entry points a host calls, their input and result types, and
the engine factory; they are listed in `src/apiTiers.ts`, and everything the API report (`api/*.api.txt`) lists
under the root, `/portable` and `/node` entries that is not tagged `@deprecated` is stable. **Internal** names are
exported from `@dita-viewer/core/internal` and `@dita-viewer/core/portable/internal`.

- Covered by the policy: the stable names of every entry, the entry paths in `exports`, the stylesheet paths, the token list of `TOKENS.md`, and the rendered HTML as far as the stylesheet selects it (class names and structure).
- Not covered: the two internal entries, the layout of `dist/`, deprecated names (they follow the rule below), names ending in `ForTesting`, and the wording of English messages (an `Issue`'s code and arguments are the contract, its `message` is a convenience).
- While the version is 0.x, a breaking change to a stable name is made only in a minor release and is listed under "Breaking" in [CHANGELOG.md](CHANGELOG.md). A removal or rename is preceded by a release that deprecates the name. A patch release changes no stable signature and adds no required field to an input type.
- A result type may gain fields. An input type, one a host builds, may gain optional fields only.
- A deprecation is a `@deprecated` tag, which TypeScript shows in the editor, and a CHANGELOG entry. Core never logs, so a consumer that does not use TypeScript sees nothing; read the CHANGELOG before moving a minor version.
- After 1.0 "minor" in these lines becomes "major", and a deprecation lasts at least one minor release.
- Import from `/internal` only with an exact version pin (`"@dita-viewer/core": "0.6.0"`), or accept that a minor release can break you.

Until 0.7.0 the internal names are still exported from the root and `/portable`, tagged `@deprecated`; the fix is to move the import to the internal entry.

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

## For maintainers

Provenance of the files, how the package is edited next to the extension, the two builds and publishing are in
[ARCHITECTURE.md](https://github.com/aREversez/VS-Code-DITA-Viewer/blob/main/packages/core/ARCHITECTURE.md).
