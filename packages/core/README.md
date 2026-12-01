# @dita-viewer/core

A host-agnostic DITA processing engine: DITA parsing, key and reference resolution, conditional processing (profiling and DITAVAL, with flags), diagnostics, project analysis (completeness checks, unreferenced resources, broken references, the reference graph) and HTML rendering for preview and in-app display. It lives in the
[VS Code DITA Viewer](https://github.com/aREversez/VS-Code-DITA-Viewer)
repository, under `packages/core`, and is shared with
[obsidian-dita](https://github.com/aREversez/obsidian-dita), which installs it
from npm.

## What is in it

| Path | Origin |
| --- | --- |
| `src/parser/`, `src/render/`, `src/editor/*.ts` | The extension's own parser, renderer and editor files. They were first copied from its `dev` at commit `596202d` into this package, and the extension deleted its copies when it switched to depend on it. Except `editor/topicRender.ts`, which is from the upstream change "move openHrefTarget out of topicRender" (it was identical before that, and the other files were checked identical to `dev` at `de5a237`). The 15 files in `parser/`, `render/` and `editor/` are exactly the transitive import closure of `renderTopicToHtml` and import nothing from `vscode`. |
| `src/language/ditaLanguageUtils.ts`, `src/language/referenceableFiles.ts` | The extension's files too (same commit): completion-context detection, tag-stack scanning, and the file walk behind `href` completion. Both are `vscode`-free. |
| `src/keyMapForDocument.ts`, `src/mapRender.ts`, `src/bookRender.ts`, `src/siteRender.ts`, `src/index.ts` | New here. The public API; the key-map lookup without the VS Code workspace features; `renderMapXml`, which sequences the copied map parser and renderer for a `.ditamap` outline; `renderBookXml` for the whole map on one page; and `renderSiteXml`, which renders one map topic at a time plus the sidebar manifest. |
| `src/profiling.ts` | New here. Conditional processing: read a `.ditaval`, read the profiling values of an element or of the renderer's `data-profile-keys`, decide whether an element stays (DITA-OT rules), list the values for a filter panel, and prune filtered entries from a parsed map. `renderBookXml` and `renderSiteXml` take it as `filter`. Informed by the VS Code viewer's `src/editor/ditaval.ts`, which only answers the exclusion question and is not a drop-in. |
| `src/index.ts` | New here. The public API. Besides the high-level `render*` functions it exports the parser and renderer entry points (`parseDita`, `parseDitamap`, `renderDocument`, ...) and the types they use, which is everything the VS Code viewer imports from the modules it copied; `test/publicApi.test.ts` pins that list. |
| `src/completion.ts`, `src/completionData.ts` | New here. Host-neutral completion engine (`complete(text, offset, env)`) and its tables: usual children per element (a ranking aid only, never a filter), enumerated attribute values, which attributes name files. |
| `styles/dita-content.css` | The topic-content, `.ditamap` outline-tree, and map page/site rules of the VS Code `media/styles.css`, with every `--vscode-*` replaced by a `--dita-*` host token. See the header comment for the complete list of differences. |
| `styles/TOKENS.md` | The contract between the stylesheet and a host. |
| `test/` | The upstream tests whose imports stay inside the 15 files (plus tests for completion, map rendering, book and site rendering), unchanged except for import paths. |

## Changing the shared files

This package is edited here. The extension imports it through the npm
workspace (`"@dita-viewer/core": "*"` links `packages/core`), so a change is in
the extension's next build with no release in between. obsidian-dita installs
a published version, so a change reaches it only after a release (see below).
The extension depends on the core as `*` on purpose: an exact version stops
matching the workspace after the first bump, and npm would then install the
published copy next to it.

The root scripts compile this package before anything that imports it
(`typecheck`, `build`, `test`, `test:visual`, `test:e2e`, `watch`), because the
extension reads its `dist/`. `npm run verify` also runs this package's own
tests. `npm run watch` compiles it once, at the start; after editing it while
watching, run `npm run build:core`.

The stylesheet is the same in both places apart from the host. The
extension's `media/styles.css` reads the same `--dita-*` tokens as
`styles/dita-content.css` in its content and outline rules, answered from VS
Code's theme in one `:root` block, and `src/test/media/hostTokens.test.ts`
fails when the set of tokens the two read drifts apart. What remains is that
the extension keeps its own copy of the rules; `dita-content.css` also holds the
Obsidian-only book and site rules the extension does not need.

## Entry points

- `@dita-viewer/core` — as before. Loading it installs Node's `fs` and `path` as the default platform, so every function works with no setup.
- `@dita-viewer/core/portable` — for hosts without Node (a browser, a worker). No Node built-in is reachable from it. It exports what needs no platform at top level (parsing, profiling, completion, the language utilities) and `createEngine(platform)`, which gives the rest (rendering, key spaces, diagnostics, reference resolution) as methods. `createMemoryFileSystem(files)` and `posixPath` make a platform over files the host has already loaded; a host whose own file API is asynchronous loads what it needs first, because core reads synchronously and never writes.
- `@dita-viewer/core/node` — `nodePlatform` and `createNodeEngine()`, an engine on Node's fs and path with state of its own.
- `@dita-viewer/core/internal` and `@dita-viewer/core/portable/internal` — the internal tier (the same two platforms as the root and `/portable`): the building blocks the VS Code extension uses. Not covered by the stability policy below.

```ts
import { createEngine, createMemoryFileSystem, posixPath } from '@dita-viewer/core/portable';

const engine = createEngine({ fs: createMemoryFileSystem({ '/ws/a.dita': xml }), path: posixPath });
const { html } = engine.renderTopicXml({ xml, docDir: '/ws', keyMap: new Map(), asWebviewUri: (p) => p, headingLevel: 1 });
```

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

## Two builds

`npm run build` writes `dist/` (CommonJS, with the type declarations) and
`dist-esm/` (the same modules as ES modules). `package.json` offers `dist-esm`
under the `module` condition of `exports`, which bundlers such as esbuild take
and Node ignores; Node, `require` and TypeScript get `dist/`. The point is size:
a bundler can leave out what the host does not import, which took about 43 KB
out of the extension's bundle (the site and book renderers, diagnostics and
completion, none of which it uses). `npm run check:core-pack` checks all three
paths: a Node `require`, a Node ES module `import`, and a bundler dropping the
modules it does not use. `dist-esm` is not meant for Node to load directly: its
relative imports have no file extensions.

## Publishing to npm

Releases are made by `.github/workflows/release-core.yml`, which publishes with
npm's OIDC trusted publishing: no npm token is stored anywhere.

```
# raise "version" in packages/core/package.json, commit, then:
git tag core-0.2.1                     # the tag must be core-<the version in package.json>
git push --follow-tags
```

One-time setup, on npmjs.com: open the package `@dita-viewer/core`, then
Settings, Trusted Publisher, GitHub Actions, and enter owner `aREversez`,
repository `VS-Code-DITA-Viewer`, workflow filename `release-core.yml`. It
must match exactly, and the `repository` field of `package.json` must name the
same repository, or npm refuses the provenance.

To publish by hand instead:

```
npm login                              # two-factor authentication is required
npm run verify
npm run check:core-pack                # packs, installs the tarball into an empty project, requires it, type-checks it
cd packages/core
npm publish                            # publishConfig makes it public; prepublishOnly builds first
```

A published version can never be reused, so run `check:core-pack` before every
release. Until the host-token and selector gaps are closed, keep the version at
`0.x`: the exported surface is allowed to change. obsidian-dita pins the exact
version it was built against.
