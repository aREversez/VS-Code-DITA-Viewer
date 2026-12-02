# @dita-viewer/core

A host-agnostic DITA processing engine: DITA parsing, key and reference resolution, conditional processing (profiling and DITAVAL, with flags), diagnostics, project analysis (completeness checks, unreferenced resources, broken references, the reference graph) and HTML rendering for preview and in-app display. It lives in the
[VS Code DITA Viewer](https://github.com/aREversez/VS-Code-DITA-Viewer)
repository, under `packages/core`, and is shared with
[obsidian-dita](https://github.com/aREversez/obsidian-dita), which installs it
from npm.

## Entry points

- `@dita-viewer/core` — as before. Loading it installs Node's `fs` and `path` as the default platform, so every function works with no setup.
- `@dita-viewer/core/portable` — for hosts without Node (a browser, a worker). No Node built-in is reachable from it. It exports what needs no platform at top level (parsing, profiling, completion, the language utilities) and `createEngine(platform)`, which gives the rest (rendering, key spaces, diagnostics, reference resolution) as methods. `createMemoryFileSystem(files)` and `posixPath` make a platform over files the host has already loaded; a host whose own file API is asynchronous loads what it needs first, because core reads synchronously and never writes.
- `@dita-viewer/core/node` — `nodePlatform` and `createNodeEngine()`, an engine on Node's fs and path with state of its own.
- `@dita-viewer/core/internal` and `@dita-viewer/core/portable/internal` — the internal tier (the same two platforms as the root and `/portable`): the building blocks the VS Code extension uses. Not covered by the stability policy below.

```ts skip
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

## For maintainers

Provenance of the files, how the package is edited next to the extension, the two builds and publishing are in
[ARCHITECTURE.md](ARCHITECTURE.md).
