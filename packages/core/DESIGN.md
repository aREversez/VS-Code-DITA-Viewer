# @dita-viewer/core — Design: toward a host-agnostic DITA engine

Status: draft 1 · 2026-11-26 · Phase 1 implemented 2026-11-27 · measured at `e739149` (core 0.3.0)
Phase 1 is designed in full (section 3). Phase 2 is designed in section 4; step 1, step 2 (2a to 2c), step 3 (3a, 3b), step 4, step 5 and step 6 (6a, 6b) are implemented; the 4.9 decisions were taken as recommended. Phase 3 is roadmap only (section 1) and is meant to be designed later.

## 0. How to use this document

For the maintainer: section 1 is the plan, section 3 is what to build first.

For an agent asked to **plan Phase N (N = 2 or 3)**:

1. Read section 1 (roadmap, principles, decisions) and section 2 (working agreements) in full.
2. Re-measure the "Current state" facts with the commands in Appendix A. The numbers in this file were true on the date above and will have drifted.
3. Read the inputs listed in the Phase N brief (1.4 or 1.5).
4. Append a `## Phase N design` section to this file, following the structure of section 3: goals and non-goals, interfaces, mechanism, patch sequence (one patch per step), acceptance tests, risks and open questions. Update the status table in 1.3.
5. Do not start Phase N until Phase N−1's exit criteria are verified, and do not start implementing before the maintainer has accepted the design section.

For an agent asked to **implement Phase 1**: follow section 3.6 step by step. One step is one patch.

## 1. Roadmap

### 1.1 Where we are going

Today `@dita-viewer/core` is the shared rendering dependency of two products (the VS Code DITA Viewer extension and obsidian-dita). The direction is:

> A reusable, host-agnostic DITA processing engine for building DITA-powered applications.

Precise scope, to be used in the README and the npm description once Phase 1 is done: DITA parsing, key and reference resolution, conditional processing (profiling and DITAVAL), diagnostics, and HTML rendering for preview and in-app display.

Explicit non-goal: core is **not a DITA-OT replacement**. It does not aim at publishing-grade output (full specialization handling, chunking, PDF, etc.). Every capability claim must be backed by a coverage table (Phase 2) so users can tell what is and is not supported.

### 1.2 Principles

1. **No big-bang refactor.** Every step is a minimal patch on the live `dev` HEAD. After every step both consumers (the extension through the workspace, obsidian-dita through a pinned npm version) keep working with no source change on their side.
2. **Claims follow capabilities.** Do not change the npm description, README tagline or announcements to "host-agnostic" until the Phase 1 exit criteria are verified.
3. **Additive and backward compatible.** Existing exports keep their names and signatures. New surface is added next to them; tiering and removal are a Phase 3 decision.
4. **Synchronous I/O stays.** The render pipeline is synchronous end to end. Browser hosts preload files into memory instead of core going async (see 3.8 for why).
5. **Stay in the monorepo** until the triggers in 1.6 are met.
6. **Every phase ends with a release** (minor bump while on 0.x) and verifiable exit criteria. A phase is not done on "looks right".

### 1.3 Phases at a glance

| Phase | Goal | Status | Exit criteria (summary) |
| --- | --- | --- | --- |
| 1. Decouple | Core runs with no Node built-ins and no process-wide state, behind injected I/O | Done: released as `core-0.4.0` | Portable entry bundles for the browser; Node and in-memory platforms render byte-identical HTML; two engines in one process do not interact; both consumers unchanged. Details in 3.7. |
| 2. Capabilities | Fill in the DITA semantics hosts need, as host-neutral functions that return structured data | Done except the release (4.8 item 8): steps 1 to 9 implemented, criteria 1 to 7 checked in "Step 9 as built"; the version bump and tag are the maintainer's | Each capability is an engine function with fixture tests; a coverage table says supported / partial / unsupported; host features (e.g. the VS Code map checks) contain no DITA logic of their own. |
| 3. Ecosystem | An outside developer can use core without reading the extension's source | Roadmap only | Consumer-facing README and API reference; stable API tier separated from internals; three examples run in CI; semver policy written down. |

Order matters: Phase 2 features are written against the engine interfaces from Phase 1, and Phase 3 documents an API that Phase 2 has finished changing.

### 1.4 Phase 2 brief (capabilities)

Goal: close the gaps between "renders what the extension needs" and "a reliable DITA library", exposing results as data (diagnostics, graphs, lists), never as UI.

Inputs to read before designing: section 3 of this file (the engine and platform interfaces); `src/diagnostics.ts`, `src/profiling.ts`, `src/editor/keySpace.ts`, `src/editor/refResolvers.ts`, `src/render/mapTypeMap.ts`; `CHANGELOG.md` of the extension for the recent rendering history; the maintainer's open feature requests in the extension (below).

Candidate work items (not a commitment; the design must triage them):

- **Project analysis in core.** Find unreferenced resources (start from chosen maps, default the active one; target folders; include/exclude filters; images are the main case), and validate-and-check-completeness (duplicate topic IDs, references outside the map folder, broken keyref/conref/href, map cycles). These are pending features of the VS Code extension; the logic belongs here, the host only chooses how to show the findings (the maintainer wants native places such as the Problems panel, not a new sidebar view, and not a copy of Oxygen's dialogs). Output should be compatible with `DitaDiagnostic`.
- **Reference-resolution gaps.** Known: the renderer has no keyref-to-href fallback for `topic/xref` and `topic/image`, so a key that only defines an href renders nothing. Verify against the current code, then audit conref ranges, mapref, conkeyref and key scopes against the DITA 1.3 spec and record the result in the coverage table.
- **Profiling and DITAVAL.** `renderBookXml` and `renderSiteXml` accept a `filter`; check whether single-topic rendering should as well, and whether DITAVAL `flag` and `rev` handling is complete.
- **Reference graph.** Expose the resolved key space and the file-to-file reference graph as data, so other applications (search index, link checker, publishing pipelines) can build on it.
- **Validation scope decision.** Decide explicitly whether structural validation (DTD/RNG-level) is in scope. The likely answer is no: keep the lightweight checks that exist and say so in the coverage table.
- **Library hygiene.** Replace the `console.warn` in `collectDitamapFilesRecursive` with an injected warning sink; decide whether imagemap ids should be reproducible (3.8; the per-runtime counter stays as it is unless a host needs that).

Exit criteria: each capability has an engine-level function, tests on fixtures, and a row in the coverage table; the extension's corresponding feature calls core and holds no duplicate logic; release as a minor version.

### 1.5 Phase 3 brief (ecosystem)

Goal: make core usable by people who never open the extension's source.

Inputs to read before designing: the Phase 1 and Phase 2 designs and their final APIs; `src/index.ts` and `test/publicApi.test.ts`; `packages/core/README.md`; `scripts/check-core-pack.mjs`; the obsidian-dita repository as the reference consumer.

Candidate work items:

- **API tiering.** `index.ts` exports about 125 runtime symbols, shaped by what the extension imports (it includes internals such as `BASE_TYPE_RENDERERS`, `HOST_TOKENS`, `setTopicRenderCacheBudgetForTesting`). Split into a small stable tier (render, parse, profiling, diagnostics, engine) and an `/internal` subpath. Do it while the version is still 0.x. Write the semver policy and the criteria for 1.0.
- **Documentation.** Rewrite `packages/core/README.md` for consumers (quickstart first). Move the provenance material (which files were copied from which commit) into `ARCHITECTURE.md` for maintainers. Generate an API reference. Publish the coverage table from Phase 2.
- **Examples** in `examples/`, as workspace packages built and run in CI so they cannot rot:
  1. Node.js CLI that renders and checks a local DITA project (Node platform).
  2. Web application that renders DITA in the browser (portable entry plus an in-memory file system preloaded from the user's files). Phase 1 only proves the bundle builds; this example proves the whole flow.
  3. Custom plugin: obsidian-dita is the real reference integration, linked from the docs; add a minimal non-editor integration (for example a small HTTP server) so the docs show a host that is neither VS Code nor Obsidian.
- **Decisions to take at the start of Phase 3, not before:** the package name and scope (`@dita-viewer/core` carries a product name that may not fit a general engine; renaming costs more than splitting the repository, so decide before promoting it), whether the triggers for a separate repository are met (1.6), and readiness for 1.0.

Exit criteria: a developer can follow the README to render a map in Node and in a browser; the examples run in CI; the stable tier and the semver policy are documented.

### 1.6 Decisions

Made:

- Direction and three-phase structure as in 1.1–1.3 (maintainer, 2026-11-26).
- Core stays in this repository for now. Revisit when **two or more** of these hold: a third-party consumer or contributor exists; the API is tiered and near 1.0; core changes no longer need paired extension changes (on 2026-11-26, 20 of the last 200 commits touched both and 20 touched core alone; core has lived in this repository since 2026-10-25); the docs and examples need their own site. If it is split later: `git filter-repo --subdirectory-filter packages/core` to keep history, update `repository`/`homepage`/`bugs` in `package.json`, redo the npm trusted-publisher setup (owner, repository and workflow filename must match exactly), switch the extension from the workspace `*` to a real version range, and have the extension take `dita-content.css` from core instead of keeping its own copy (which removes the need for the `hostTokens` drift test).
- I/O stays synchronous (see 3.8).
- The release that ends Phase 1 is `core-0.4.0` (additive public API grows; the repository's convention is that a growing API is a minor bump).

Deferred: package name and scope (Phase 3); async I/O (only if a real host cannot preload files; would need its own design); validation scope (Phase 2).

## 2. Working agreements (all phases)

These come from how the maintainer works; they apply to anyone implementing a step.

- Deliver each step as a `git format-patch` / `git am`-compatible patch, author `aREversez` (the GitHub noreply address already used by the repository's commits), with a thorough explanatory commit message. One step, one patch; when two things are requested, two patches that apply cleanly in order.
- Verify on a **fresh clone of the actual remote `dev` HEAD**, not a local working copy. The live HEAD moves between rounds: fetch before every step.
- Verification before handoff: `npm run verify` (it covers typecheck, lint, build, the extension tests and `test:core`), `npm run check:core-pack`, and a `git am --check` dry run of the patch.
- Touch only the files a step needs. Do not modify unrelated code. If a step cannot be done without touching something else, say so and split it.
- Do not trade one problem for another: a step that fixes X and breaks Y is rejected and redone.
- A change to core reaches the extension at its next build through the workspace; it reaches obsidian-dita only after a release. Releases follow `.github/workflows/release-core.yml` (tag `core-<version>` after the version in `packages/core/package.json` is raised; the tag must match it).

## 3. Phase 1 design — Decouple

### 3.1 Goals and non-goals

Goals:

- **G1.** Everything in `packages/core/src` except `src/node/` is free of Node built-in imports (`fs`, `path`, `os`, ...) and of `Buffer` and `process`.
- **G2.** All file access goes through one injected `FileSystem`, and all path arithmetic through one injected `PathOps`.
- **G3.** All process-wide mutable state (source overlays, render caches, read roots, counters) belongs to an engine instance. Two engines in one process do not see each other.
- **G4.** Zero breaking change. The existing top-level API keeps working with the same behaviour. The extension builds with no change under `src/`; obsidian-dita can move to the next core release with no source change.
- **G5.** Ship the pieces needed to use core off Node: a portable entry point, a Node platform, an in-memory file system and a portable (POSIX) path implementation.

Non-goals: async I/O; Windows drive-letter handling in the portable path; API tiering or removal of exports (Phase 3); new features (Phase 2); moving the repository.

### 3.2 Current coupling (measured, see Appendix A)

- **14 direct `fs` calls in 6 files.** `existsSync` (topicRender, renderContext, refResolvers ×2, pathContainment), `readFileSync` (sourceText), `statSync` (refResolvers, sourceText, siteRender; only `mtimeMs` and `size` are used), `readdirSync` with entry types (topicRender), `realpathSync` (pathContainment), and `openSync`/`readSync`/`closeSync` to read the first 64 KB of an image (refResolvers). A seventh file, `diagnostics.ts`, imports `existsSync` only as the default of its already injectable `fileExists` option.
- **`path` is used throughout**: about 95 call sites (`join` 43, `resolve` 26, `dirname` 9, `isAbsolute` 8, `relative` 4, `normalize` 4, `extname` 1, plus `sep` once) in 13 files.
- **`Buffer`**: the image-header readers use `Buffer` methods (`readUInt32BE`, `toString('ascii')`, ...); `topicRender` uses `Buffer.byteLength`. **`process.platform`** is used twice to decide whether to lower-case paths (win32 only).
- **Process-wide state**: source overlays, the overlay revision counter and the read-tracking recorder (`sourceText.ts`); the topic render cache and its byte budget (`topicRender.ts`); the image-dimension cache (`refResolvers.ts`); the read roots (`pathContainment.ts`); and `imagemapSequence`, a counter that makes imagemap ids depend on how many imagemaps were rendered earlier in the process (`baseTypeMap.ts`). Two `WeakMap`s in `keySpace.ts` are keyed by `Map` identity and are harmless; leave them.
- **Existing injection seams**: `fileExists` (`diagnostics.ts`), `FileReader` (`refResolvers.ts`, used by `expandDitamapRefs` and friends, defaulting to `readSourceText`) and `ReadDir` (`referenceableFiles.ts`, **allowed to be async**; the extension passes `vscode.workspace.fs`). Both are kept as they are. `ReadDir` is the completion walk's own concern and stays outside the new `FileSystem`.
- The language and completion modules, the parser and the renderer proper are already free of host dependencies, except for the sites listed above.

### 3.3 Interfaces

New file `src/platform.ts`; all types are exported from both entry points.

```ts
import type { WalkEntry } from './language/referenceableFiles';

export interface FileStat {
  readonly size: number;
  readonly mtimeMs: number;
}

/** Synchronous, read-only. Core never writes. */
export interface FileSystem {
  /** UTF-8 text. Throws when missing or unreadable (the readFileSync contract callers already handle). */
  readText(path: string): string;
  /** At most `maxBytes` from the start of the file; used only to read image headers. Throws when unreadable. */
  readHead(path: string, maxBytes: number): Uint8Array;
  exists(path: string): boolean;
  /** undefined when the path cannot be statted. */
  stat(path: string): FileStat | undefined;
  /** Throws when the directory is unreadable. */
  readDir(path: string): WalkEntry[];
  /** Symlink resolution for isPathInside. Optional: when absent a path is its own real path. */
  realPath?(path: string): string;
}

export interface PathOps {
  readonly sep: string;
  /** Replaces `process.platform === 'win32'` lower-casing: false means keys are lower-cased. */
  readonly caseSensitive: boolean;
  resolve(...segments: string[]): string;
  join(...segments: string[]): string;
  dirname(path: string): string;
  relative(from: string, to: string): string;
  isAbsolute(path: string): boolean;
  normalize(path: string): string;
  extname(path: string): string;
}

export interface Platform {
  readonly fs: FileSystem;
  readonly path: PathOps;
}
```

Provided implementations:

| Name | Where | Notes |
| --- | --- | --- |
| `nodePlatform` | `@dita-viewer/core/node` | Wraps `fs` and `path` (platform flavour of `path`). `caseSensitive` is `process.platform !== 'win32'`, which preserves today's behaviour exactly. |
| `posixPath` | portable entry | Pure TypeScript, `/` only. `resolve` with no absolute segment resolves against `/`. Must agree with `path.posix` on a table of cases (see 3.7). |
| `createMemoryFileSystem(files)` | portable entry | `files: Record<string, string \| Uint8Array>` with absolute POSIX paths. `stat.mtimeMs` is a per-file version counter, so cache invalidation works the same way as on disk. `realPath` is omitted. |

The engine:

```ts
export function createEngine(platform: Platform): Engine;
```

`Engine` is a flat object: `engine.platform` plus one method per runtime-dependent export (`renderTopicXml`, `renderMapXml`, `renderBookXml`, `renderSiteXml`, `buildKeyMapForDocument`, `buildKeySpace`, `collectDiagnostics`, `setReadRoots`, `setSourceOverlay`, `sourceStamp`, `trackSourceReads`, ...), with the same signature as the existing top-level function. Which exports are runtime-dependent is an explicit list (`RUNTIME_DEPENDENT`) and is checked by the tripwire test in 3.7.

### 3.4 Mechanism: an ambient runtime, scoped per call

Threading a `platform` argument through every function signature would touch nearly every file and every call site, which contradicts principle 1. Instead:

- `src/runtime.ts` (internal, not exported from either entry) defines `Runtime = { platform, state }`, where `state` holds everything listed under "process-wide state" in 3.2.
- A module-level `current` points at the active runtime. `withRuntime(runtime, fn)` sets it, runs `fn`, and restores the previous value in a `finally`, so calls nest correctly (a host callback such as `asWebviewUri` may re-enter another engine).
- `rt()` returns `current`, or the default runtime if one was installed, and throws a clear error otherwise ("no platform: call this through an engine").
- Two thin internal modules replace the Node imports: `src/runtime/path.ts` exports `join`, `resolve`, `dirname`, ... that delegate to `rt().platform.path`, and `src/runtime/fs.ts` exports `readText`, `exists`, ... that delegate to `rt().platform.fs`. Converting a file is then mostly changing one import line (`from 'path'` to `from '../runtime/path'`).
- `engine.x(...args)` is `withRuntime(runtime, () => x(...args))`, generated from the `RUNTIME_DEPENDENT` list rather than hand-written.
- Legacy behaviour: the existing entry point installs `nodePlatform` as the default runtime when it is loaded, so every existing top-level function behaves as before, using one shared default engine. The portable entry installs nothing and does not export the runtime-dependent functions at top level; they exist only on an engine.

**Invariant:** this is safe only because the whole pipeline is synchronous, so calls cannot interleave. Any future async API must thread the runtime explicitly. Record this as a comment at `withRuntime`.

**Functions that leave the call.** `withRuntime` restores the previous runtime when an engine call returns, so a function an engine method hands out (a resolver, a render context) and that is called later would run on whatever is active then. Core therefore binds every such function to the runtime it was made under (`bindRuntime` / `bindRuntimeMethods` in `runtime.ts`); the host's own callbacks keep their identity. `test/closureEscape.test.ts` exercises each of them in the portable shape, with the Node default installed, and while another engine is running, and a static analysis of return types (`test/helpers/returnsCallable.ts`) fails when an engine method that returns a function is not in its list. A new factory of this kind must be bound and listed.

Rejected alternatives: threading a `platform` parameter through every signature (right in the end if core ever goes async, but a large diff now); a class `Engine` whose methods reimplement the functions (duplicates the code); making `fs` an optional input on each `render*` call (does not reach the readers buried in key-space and reference resolution).

### 3.5 Entry points and package layout

- `@dita-viewer/core` (existing): unchanged behaviour. Installs the Node default runtime. Its README entry says it targets Node-compatible hosts.
- `@dita-viewer/core/portable` (new): no Node imports at all. Exports the pure functions (`parseDita`, `parseDitamap`, `renderDocument`, profiling, completion, the language utilities, ...), the types, `createEngine`, `posixPath` and `createMemoryFileSystem`.
- `@dita-viewer/core/node` (new): `nodePlatform` and `createNodeEngine()` (shorthand for `createEngine(nodePlatform)`).
- Each new subpath gets `types`, `module` (`dist-esm`) and `default` (`dist`) conditions in `exports`, like the root. `src/node/` is the only directory allowed to import Node built-ins.
- The default-runtime installation must not defeat tree shaking: `check:core-pack` already asserts that a bundler drops unused modules (the site and book renderers, diagnostics, completion), and that assertion must stay green.

### 3.6 Patch sequence

Five patches, in order. After each one `npm run verify` and `npm run check:core-pack` pass, `publicApi.test.ts` is unchanged, and nothing under the extension's `src/` changes.

1. **Add the interfaces, platforms and runtime.** `src/platform.ts`, `src/runtime.ts`, `src/node/` (`nodePlatform`), `posixPath`, `createMemoryFileSystem`. Nothing calls them yet, so there is no behaviour change. Tests: `posixPath` against `path.posix` on a table of cases (including `..`, trailing slashes, empty segments, absolute segments in the middle of `resolve`); the memory file system's contract, including `stat` versions and the throwing behaviour of `readText`, `readHead` and `readDir`.
2. **Route path arithmetic through `runtime/path`.** Mechanical: the `from 'path'` imports in the 13 files change; no other edits. Tests unchanged. Add the default-runtime installation to the existing entry here so everything keeps resolving to the Node `path`.
3. **Route file access through `runtime/fs`.** The 14 call sites, plus the default of `fileExists` in `diagnostics.ts`; rewrite the image-header readers over `Uint8Array` and `DataView` instead of `Buffer`; replace `Buffer.byteLength` with a small UTF-8 length helper; replace both `process.platform` checks with `path.caseSensitive`; `isPathInside` uses `fs.realPath` when present. Reconcile `readDir` entries with `WalkEntry`. The image-dimension tests must pass unmodified.
4. **Move process-wide state into the runtime.** Overlays, revision, recorder, topic cache and budget, image-dimension cache, read roots, imagemap counter. The existing top-level functions (`setSourceOverlay`, `setReadRoots`, `clearTopicRenderCache`, ...) now act on the default runtime's state. Add the isolation test (3.7).
5. **Entry points, enforcement and release prep.** `src/portable.ts`, `createEngine`, `RUNTIME_DEPENDENT`, the `exports` map, `check:core-portable` (below), the conformance and tripwire tests, a lint rule restricting Node built-ins, `Buffer` and `process` outside `src/node/`, README section on the new subpaths, and the status table in this file. Released as `core-0.4.0`.

### 3.7 Acceptance tests and exit criteria

*Implementation notes (2026-11-27).* Phase 1 landed as the five patches of 3.6. Where it differs from the text below:

- The pure / runtime-dependent split is computed, not listed by hand. `test/exportKinds.test.ts` runs a static call-graph analysis (`test/helpers/reachesRuntime.ts`) and fails if a name in `PORTABLE_PURE` can reach the runtime, or a name that can reach it is in no list. The result: 75 pure names, 49 engine methods, and `BASE_TYPE_RENDERERS` (a table of functions) available only from the Node entry. `renderDocument` and `renderElement` are engine methods, not pure, because the imagemap id counter is per-runtime state.
- The first implementation lost the runtime of functions that outlive an engine call (`engine.makeFileCache(...)`, the other `make*` resolvers, `buildRenderContext`): called later, they read the default Node file system, or threw in the portable shape. Fixed by binding them at creation (see 3.4), with tests.
- Per-runtime state uses `stateSlot()` in `runtime.ts`, so `runtime.ts` does not import the types of what it holds.
- The imagemap counter only increases within a runtime, and is deliberately not reset per render: cached topic HTML keeps its ids (see 3.8). The default recommended in the first draft of 3.8, a reset per top-level render, was wrong for that reason.
- Conformance covers every file under `test-dita-file/` (about 600 files, loaded into memory at their own absolute paths): topic renders (plain, and with ref errors and conref marks), diagnostics for topics and maps, key maps and key spaces, map renders, and book and site renders with no filter, a hand-hidden filter and a DITAVAL. A second test builds a map whose topicrefs carry profiling attributes and asserts that each filter prunes exactly the topic it names, because agreement between two platforms that both ignored a filter would prove nothing. A render that throws must throw the same message on both platforms. Windows is skipped.
- The tripwire test (`test/platform/tripwire.test.ts`) calls every pure function (64) and reads every pure constant (11) with no runtime installed, and fails if a pure function has no call. The static analysis in `exportKinds.test.ts` still guards the direction the calls cannot: nothing that can reach the runtime is classed as pure.
- Checked by hand, outside the test suite: obsidian-dita (0.2.3, which pins core 0.2.3) typechecks, passes its 390 tests and builds with this core's packed tarball installed in place of 0.2.3, with no change to its sources.
- `npm run check:core-portable` is part of `npm run verify`; `check:core-pack` covers the subpaths. The new subpaths also resolve under classic `moduleResolution: node` (node10), through `typesVersions` in `package.json`, and `check:core-pack` checks it.

Phase 1 is done when all of these hold:

1. **No Node leakage.** The lint rule passes, and `check:core-portable` passes: it bundles the portable entry with esbuild using `platform: 'browser'` and no externals, and fails on any unresolved built-in. (Extend the existing bundler check in `scripts/check-core-pack.mjs` rather than adding a parallel mechanism.)
2. **Conformance.** For every fixture under `test-dita-file/` that the existing tests render (topics, maps, book and site renders, with and without profiling), rendering through `createEngine(nodePlatform)` and through `createEngine({ fs: createMemoryFileSystem(sameFiles), path: posixPath })` gives byte-identical HTML and equal diagnostics. A test helper loads a directory into memory. This runs on POSIX; Windows path flavours are covered by the existing suite.
3. **Isolation.** Two engines over different memory file systems with the same paths and different contents, rendered interleaved, each return their own content; an overlay, a read root or a cache entry set on one is invisible to the other; the default runtime is untouched by either.
4. **Tripwire.** With a platform whose every method throws, every export classified as pure still works on fixtures, and no export outside `RUNTIME_DEPENDENT` reaches `rt()`.
5. **Compatibility.** `publicApi.test.ts` is unchanged and green. `npm run verify` in the extension is green with no change under `src/`. `npm run check:core-pack` is green and covers the new subpaths (Node `require`, ES module `import`, bundler, TypeScript resolution).
6. **Released** as `core-0.4.0`, and obsidian-dita can adopt it with no source change.

### 3.8 Risks and open questions

- **Sync versus async.** A browser host with an asynchronous file API (File System Access API, fetch) must preload the project into a `Map` and hand it to `createMemoryFileSystem`. Large projects pay a one-time load cost and memory. This is acceptable for the first hosts; if a host cannot preload, an async variant needs its own design (the ambient runtime would then have to be replaced by explicit threading).
- **Imagemap ids.** `imagemapSequence` makes the ids in a render depend on how many imagemaps the runtime rendered before. It is per runtime, so engines stay isolated, but it is not deterministic within one engine. Keep it that way: an id must be unique on the whole page, and hosts that cache rendered topic HTML (`renderTopicCached`, used by the extension's map viewer) keep the id each topic was rendered with, so restarting the count per render could give a fresh render the id that cached HTML on the same page already has. Reproducible ids (for snapshot tests or content hashing) need a different scheme, for example derived from the topic's file and the imagemap's position, with a guard for the same topic appearing twice on a page. That is a behaviour change to design in Phase 2, if a host needs it. *(The first draft of this bullet recommended a reset per top-level `render*` call; that was wrong for the reason above.)*
- **Parity between file systems.** `sourceStamp` and the image cache depend on `mtimeMs` and `size`. The memory file system's counter-based `mtimeMs` must change whenever content changes (the tests in step 1 and the isolation test cover it).
- **`console.warn` in `collectDitamapFilesRecursive`.** A library writing to the console; deferred to Phase 2 (injected warning sink). Do not widen Phase 1 to fix it.
- **`ReadDir` stays async-capable.** The two I/O worlds (the synchronous render pipeline, and the asynchronous-capable completion walk) are intentionally not unified in Phase 1. Revisit only if a Phase 2 feature walks directories (for example unreferenced-resource search); decide there which one it uses.
- **Windows.** `nodePlatform` keeps the platform's own `path`. The portable path does not handle drive letters, and a Windows host that wants a virtual file system must supply its own `PathOps`.

## 4. Phase 2 design — Capabilities

Status: draft 1 · 2026-11-27 · measured at `d0d7e25` (core 0.4.0). Steps 1 to 9 implemented (8c: global default, flag reader and resolver, preview drawing; F3 probed; 9: ownership check, revprop fix, docs) (2c measured at the commit that adds it); the decisions in 4.9 were taken as recommended.

### 4.1 Goals and non-goals

Goals:

1. Every DITA-semantic capability a host needs is an engine-level function that returns structured data and has no UI, no `vscode`, no direct `fs` or `path`.
2. The extension's project-analysis features (completeness check, unreferenced resources, broken references and their fixes, reference-update edits on rename, "which maps reference this file") call those functions and hold no DITA logic of their own.
3. A coverage table (`packages/core/COVERAGE.md`) states, per DITA feature, whether it is supported, partial or unsupported, with the fixture test that proves it.
4. The analysis code runs unchanged over the Node platform and over an in-memory file system (the Phase 1 conformance method).

Non-goals:

- Structural validation (DTD / RNG / Schematron). Recommended decision in 4.9: out of scope, stated in the coverage table.
- New host UI. Findings leave core as data; the host decides how to show them.
- Changing rendering output. A Phase 2 step that changes rendered HTML is listed as its own step and has its own kill test.
- API tiering and the `/internal` split (Phase 3). New names are added next to the existing ones.

### 4.2 Current state (measured) and corrections to the 1.4 brief

The brief in 1.4 was written before the extension's analysis code was read. Reading it changes the shape of the phase from "build" to "move and harden".

- **The analysis already exists, in the extension, and is already free of `vscode`.** About 4,500 lines (table below) hold the crawler, the completeness checks, the unreferenced-resource search, the broken-reference finder and fixer, and the rename edit computation. Of the files below only `findDitaReferences.ts` imports `vscode`; the UI and wiring files that do stay in the extension. So "project analysis in core" is a move plus the removal of three couplings (`path`, `NodeJS.Platform`, the async host), not a new feature.
- **Unreferenced resources and validate-and-check-completeness are not pending**: they are `unreferencedResources.ts` and `mapCrawl.ts` / `mapChecks.ts`, with a corpus and baseline harness (`check:completeness*`). The brief's "pending features" wording is out of date.
- **The keyref-to-href fallback for `xref` exists** (`withResolvedKeyHref` in `render/renderer.ts`). The gap named in the brief is therefore not confirmed for `xref`. For `image` it is unverified (no keyref handling found in `render/baseTypeMap.ts` by a text search, which proves nothing about the renderer as a whole). Step 1 settles both with probes instead of reading.
- **There are two `console.warn` sites, not one**: `editor/topicRender.ts` (`collectDitamapFilesRecursive`) and `language/referenceableFiles.ts`.
- **DITAVAL and profiling logic exists twice.** The extension's `ditaval.ts` (a `sax` reader that answers "is this element excluded") and `mapXmlScan.ts`'s `PROFILING_ATTRS` (7 names) duplicate `profiling.ts` in core (`parseDitaval`, `PROFILE_ATTRS`, 10 names: it also has `base`, `importance`, `status`). The two may disagree. This is the clearest instance of "host features contain DITA logic of their own".
- **Single-topic rendering takes no filter**: a text search of `editor/topicRender.ts` finds no `filter` input. `renderBookXml` and `renderSiteXml` do.
- **The async problem.** The crawl is async (`CrawlHost.readFile` returns a promise, `cancelled()` is polled between files). The ambient runtime of 3.4 is only valid across synchronous calls ("any future async API must thread the runtime explicitly"). The analysis therefore cannot use `runtime/path` and `runtime/fs`; it must take its host as an argument. 3.8 left this open ("decide there which one it uses"); 4.4 decides it.

Modules that move (sizes at `d0d7e25`):

| Extension file | Lines | Couplings to remove | Becomes (core) |
| --- | --- | --- | --- |
| `mapCrawl.ts`, `mapCrawlTypes.ts` | 940 + 392 | `path`; `CrawlHost.platform: NodeJS.Platform` | `analysis/mapCrawl.ts`, `analysis/mapCrawlTypes.ts`, `analysis/host.ts` (step 4, done) |
| `mapChecks.ts`, `mapChecks/*` | 418 + 1,088 | `path` | `analysis/checks/*` |
| `mapCheckMessages.ts` | 138 | none | `analysis/mapCheckMessages.ts` |
| `mapXmlScan.ts`, `ditaClass.ts`, `ditaval.ts` | 170 + 183 + 85 | duplicates of core profiling (above) | `analysis/mapXmlScan.ts`, `analysis/ditaClass.ts`, `analysis/ditaval.ts` (deduplicated, step 3b) |
| `unreferencedResources.ts`, `mapReferenceTools.ts` | 280 + 84 | `path`; its own `ListHost` | `analysis/unreferencedResources.ts` (the search, step 6b, done), `analysis/mapReferenceTools.ts` (6a); the folder picker half stays in the extension as `unreferencedPicker.ts` |
| `brokenRefs.ts`, `refRenameEdits.ts` | 474 + 239 | `path/win32` and `path/posix` chosen by a platform argument | `analysis/brokenRefs.ts`, `analysis/refRenameEdits.ts` (step 6a, done) |
| `findDitaReferences.ts` | 105 | `vscode`, `fs` | **stays in the extension** (step 7: it answers a different question from the graph; see "Step 7 as built") |

Stays in the extension: `mapCheckShared.ts`, `completenessCheckUi.ts`, `unreferencedResourcesUi.ts`, `fixBrokenRefsCommand.ts`, `brokenRefCodeAction.ts`, `refRenameParticipant.ts`, `keyContext*.ts`, the tree provider. They keep picking, showing and applying; the localization templates stay a core data table and the `vscode.l10n.t` calls stay in the UI file (the existing test that every template has a translation entry point stays in the extension).

Existing tests that move with the code: `mapCrawl`, `brokenRefs`, `unreferencedResources`, `refRenameEdits`, `ditaClass`, `mapCheckWiring`, `profilingFilterDitaval` and the completeness harness, about 1,800 lines plus the corpus.

### 4.3 Principles specific to this phase

1. **Move, then change.** A step that moves code changes imports and the host argument and nothing else. A step that changes behaviour moves nothing. Never both in one patch.
2. **The completeness baseline is the gate for every move.** `npm run check:completeness` output must be byte-identical before and after each move step. A moved test may change its import lines only.
3. **The extension imports from core, and the old file is deleted in the same patch** that makes the move. No re-export shims left behind (that is how duplicated logic comes back).
4. **Results are data.** Findings carry a code plus arguments (`Msg`), a location, a severity and related locations; English text is a convenience field. Nothing in core formats for a UI.

### 4.4 Interfaces

**The analysis host.** One async-capable interface replaces `CrawlHost`, `ListHost` and the `platform` arguments. The path operations are explicit, never ambient.

```ts
export interface AnalysisHost {
  readonly path: PathOps;                       // replaces NodeJS.Platform
  readFile(abs: string): Promise<string>;       // unsaved editor text if the host has it
  exists(abs: string): Promise<boolean>;
  isDirectory?(abs: string): Promise<boolean>;
  readDir?(abs: string): Promise<string[] | undefined>;
  listDir?(abs: string): Promise<WalkEntry[] | undefined>; // folds ListHost in
  cancelled?(): boolean;
  onWarning?(w: AnalysisWarning): void;         // 4.6
}
export function analysisHostFromFileSystem(platform: Platform, opts?: { cancelled?(): boolean; onWarning?(w: AnalysisWarning): void }): AnalysisHost;
```

`analysisHostFromFileSystem` adapts the synchronous Phase 1 `FileSystem`, so a browser host that preloads files into `createMemoryFileSystem` gets the whole analysis with no extra work, and the conformance test can run both worlds. The extension keeps its own host (editor overlay text, cancellation token) and passes `nodePlatform.path`.

Why async stays: the extension reads unsaved editor text, yields to the UI and cancels long crawls, and a project crawl is the one place where the cost is real. Why not the ambient runtime: it does not survive an `await`.

Step 4 as built, where it differs from the draft above:

- `AnalysisHost` has `path`, `readFile`, `exists`, `isDirectory?`, `readDir?`, `cancelled?` and `onWarning?`; `listDir` is not there yet, because the unreferenced-resource walk that needs it moves in step 6. `CrawlHost` is gone: the extension, its tests and its `makeHost` use `AnalysisHost` with `path: nodePlatform.path` (from `@dita-viewer/core/node`).
- `analysisHostFromFileSystem(platform, { cancelled?, onWarning? })` adapts the synchronous `Platform`; the conformance test (`test/platform/crawlConformance.test.ts`) crawls every map of `test-dita-file/` through the Node disk and through an in-memory copy and requires equal results.
- The crawl compares paths with `comparablePath(path, caseSensitive)` (`analysis/pathKey.ts`), taken from `host.path.caseSensitive`. `mapReferenceTools.normalizePathForCompare` in the extension is now a one-line call to it, kept until step 6 moves `brokenRefs` and `refRenameEdits`, whose forty call sites still pass a Node platform name; `computeUnreferencedFiles` takes `caseSensitive` instead of a platform.
- The crawl's `MapEntry` is exported as `CrawlMapEntry`: the root already exports the map renderer's `MapEntry`.

Step 5 as built, where it differs from the draft above:

- `runChecks`, `dedupeIssues` and `mapChecks/*` (the orchestrator plus `checkTypes`, `idChecks`, `structureChecks`, `syntaxChecks`) moved to `analysis/checks/`; `issueToDiagnostic` sits beside them. Every path operation goes through the host: the orchestrator's root folder and `copyToKey` through `env.host.path` (`copyToKey(ref, path)` — it was never part of the extension's import surface, so its signature moved), the case check through `host.path` it already received, and `duplicateFilterConditionIssues` applies `resolveStoredPath`'s rule through `env.host.path` inline.
- `toStoredPath` and `resolveStoredPath` stayed in the extension (`editor/storedPaths.ts`, vscode-free so tests import them directly): they read and write the `ditavalFiles` setting and need real path arithmetic with no host to carry it. Their two assertions stayed with them (`mapCheckWiring.test.ts`); the rest of `mapCompleteness.test.ts` moved with the checks, import lines only.
- `issueToDiagnostic` is the single Issue→`DitaDiagnostic` adapter: 1-based lines become a whole-line 0-based range, the English `message` travels (localization stays in the UI file), `info` reads as `warning` because `DitaDiagnostic` has no info, and related locations are dropped because it carries none. The extension's Problems panel keeps building `vscode.Diagnostic` from `Issue` itself, since it localizes and keeps related locations.
- The checks conformance test (`test/analysis/checksConformance.test.ts`) runs `runChecks` over every map of `test-dita-file/` through the Node disk and through an in-memory copy, POSIX only, mirroring the crawl's.
- The differential harness (`src/test/editor/completenessHarness.ts`) stays in the extension for now, importing the checks from core: the extension-side baseline tests bundle it where it is (scripts/completeness-baseline.cjs), so moving it buys nothing until those tests move too.

Step 6a as built (the reference tools; `unreferencedResources` and the `listDir` fold are 6b):

- `brokenRefs.ts`, `refRenameEdits.ts` and `mapReferenceTools.ts` moved to `analysis/` (`git mv`). Every `platform: NodeJS.Platform` (positional or option key) is now `pathOps: PathOps`; the win32-or-posix choice becomes whichever `PathOps` the caller passes, and the `platform === 'win32'` case folds become `!pathOps.caseSensitive`. Nothing else in them changed. The old defaults (`toRenames(..., platform = process.platform)`) are gone: a caller always says which paths it means.
- `PathOps` has no `basename`, and adding a member would break every host that implements it, so `fileNameOf(pathOps, p)` (in `brokenRefs.ts`) takes the part after the last separator (`/` and `\` for a Windows flavour, `/` only for POSIX). The tests compare it with Node's own `basename` for both flavours on the shapes of path the tools see.
- `normalizePathForCompare` is gone: callers use `comparablePath(p, pathOps.caseSensitive)`. The extension has one small host module (`src/hostPath.ts`: `hostPath` is `nodePlatform.path`, `hostPathKey` is the comparison key) instead of forty `process.platform` arguments. `resolveLocalHrefPath` and `hrefMatchesTarget` take the `PathOps` first.
- The moved tests run each case against a POSIX and a Windows flavour built from Node's own `path.posix` and `path.win32` (`test/helpers/pathFlavours.ts`), so they pass on any machine, including Windows.

Step 6b as built:

- `unreferencedResources.ts` is split in two. The search (filters, `splitPatterns` and `globToRegExp`, `listFilteredFiles`, `referencedPaths`, `findUnreferencedResources`) moved to `analysis/unreferencedResources.ts`. The "choosing where to look" half (which extensions to offer, which folders to pre-check, per-folder counts: `extensionOf`, `summarizeExtensions`, `folderStats`, `suggestFolders`, `mergeRoots` ...) stayed in the extension as `unreferencedPicker.ts`: it plans a UI choice with this machine's paths and has no DITA semantics, so the draft's "the whole file moves" was wrong about it. Its tests followed it.
- `ListHost` and `DirEntry` are folded into `AnalysisHost.listDir?(dir): Promise<WalkEntry[] | undefined>`, which reuses the walk entry type of the completion code (`isDirectory`, not `isDir`). `undefined` means the folder cannot be listed; a host with no `listDir` lists nothing, and the search skips the folder instead of aborting, as before. `listFilteredFiles(folder, host, filters)` and `findUnreferencedResources(query, host)` read cancellation from the host; the separate `cancelled` argument and the `list` argument are gone. `analysisHostFromFileSystem` fills `listDir`; the extension's `makeHost` lists with `fsp.readdir(..., { withFileTypes: true })`, and `listHost` in `mapCheckShared.ts` is deleted.

Step 7 as built (the reference graph; nothing else moved):

- `analysis/referenceGraph.ts` adds `buildReferenceGraph(crawl, caseSensitive)`: a derived view over a `CrawlResult` that reads and walks nothing. An edge is a `Reference` the crawl already recorded (`via` is `keyref` when the crawl made it by resolving a `@keyref`, `conref` for a `@conref`, else `href`) or the file behind a `@conkeyref` (`via: 'conkeyref'`, from `conkeyrefTargets`). `files` holds every file the crawl opened and every local file an edge points at, `keys` is `crawl.keyDefs`, `referencedBy(file)` lists the edges into a file in crawl order, and `reachableFrom(roots)` follows edges from the roots (cycle-safe).
- Deviations from the draft in 4.4: the function takes `caseSensitive` (the host's `path.caseSensitive`), because the crawl keeps no path flavour of its own and "is this the same file" is the question the graph answers; `GraphEdge.resolved` is not there (it would only repeat `to !== undefined`, and no existence check is available without reading); an edge adds nothing the crawl does not hold, so there is no `referencingMaps` helper (see next point).
- **`findMapsReferencingFile` was not switched to the graph.** The step said to switch only if the answers are provably identical; they are not, so the command is left as it is. Measured over every map of `test-dita-file/` (971 map-and-target pairs, the command's own logic against `referencedBy(target)` restricted to edges written in that map): 763 agree, 208 do not. The reasons are structural, not noise:
  1. The command reads each map unexpanded and gets its entries from `collectMapEntries`, which treats a `mapref` (and a `topicref` with `format="ditamap"`) as a transparent wrapper that `expandDitamapRefs` is expected to have filled. Nothing filled it here, so the entry vanishes: a submap is never reported as referenced by its parent's `mapref`, which the function's own comment, and the command's "(or a submap)" reading, promise (a minimal `<map><mapref href="sub.ditamap"/><topicref href="a.dita"/></map>` yields the entry for `a.dita` only). This accounts for 151 of the 208. It is a defect of the command, not of the graph, and is not fixed in this step.
  2. Keys come from `buildKeyMap(mapUri)`: the workspace's key context or the ancestor maps, settings and folders the crawl does not see. The crawl resolves a key only inside the maps it is asked to crawl.
  3. The command lists `keydef` entries as references; the graph carries them as edges of kind `keydef`, which a caller may or may not count.
  4. The command's answer also carries what the render side needs for the picker (`entryTitle`, the map's title), which no crawl records.
  The graph answers the wider question "who points at this file, from anywhere the crawl reached, however it was written"; the command answers "which workspace maps list this file". Both stay.
- (Fixed afterwards, in its own patch: `collectDitamapRefs` — core, beside `isDitamapRef` — lists the ditamap-ref elements an unexpanded tree holds, and the command lists them beside `collectMapEntries`' entries, so a submap now surfaces as "referenced by the parent map's `<mapref>`". `collectMapEntries`' wrapper behaviour is untouched: the render paths splice first, and the command keeps reading maps unexpanded on purpose. The new helper reaches the runtime through `isDitamapRef` → `isLocalHref` → `runtime/path`'s `isAbsolute`, so like `collectMapEntries` it is runtime-dependent — root-entry only, not portable — which is fine for an extension-side command.)
- Tests: `test/analysis/referenceGraph.test.ts` (edges by way of writing, files and roots, `referencedBy`, case folding, `reachableFrom` through topics and over a cycle, determinism, the fallback `href` dropped when a key resolves), a tripwire call, and `test/platform/graphConformance.test.ts`, which also closes 4.8 item 2 for the unreferenced-resource search: every map of `test-dita-file/` gives equal graphs and equal `findUnreferencedResources` results (files, scanned count and the crawl) on the Node disk and in memory. A mutation check (the memory host without `listDir`) makes the unreferenced test fail.

Step 8a as built (single-topic filter: probed, no render change):

- The draft in 4.7 assumed `renderTopicXml` lacked a filter that book and site have. Probed: it has none, and does not need one. The single-topic preview filters in the webview: the renderer stamps `data-profile-keys` on every profiled element and `profilingFilterScript.ts` hides what `isExcluded` says (the panel's DITAVAL row and hand-picked boxes), as the Obsidian preview does. Book and site filter in the host with `pruneExcluded` before rendering. So there is no filter to add to `renderTopicXml` and none to put in the render-cache key; adding one would make the preview filter twice.
- What the probe could verify was that the two routes keep the same elements. `profiling.test.ts` "single-topic preview filter" renders a topic, applies `isExcluded` to the stamped keys, and compares the surviving text with the same topic after `pruneExcluded`, over seven filters (one value, an attribute default with an include, a generalised attribute, two attributes, an attribute a DITAVAL never acts on, hand-picked values, flag-only). It passes on the current code: it is a pin, not a kill test; with the stamp-side decision disabled, five of its cases fail. (The generalised-attribute case uses a one-value group, `props="region(eu)"`, so the full path — expansion, rule match, actual removal — runs; with the earlier two-value group the element survived on both sides under `isExcluded`'s every-value rule and the case only pinned agreement-on-keeping, while the every-value semantics themselves stay pinned by their own unit test.)
- Found while probing, recorded and not changed: **"Export as HTML"** (topic and map, `exportHtml.ts`) renders without any filter, so the exported file ignores the DITAVAL and the hand-picked values of the panel. The README promises the filter for the preview, not for the export, and the steps say to fix only what the preview shows wrong, so this stays a limitation (COVERAGE row, README Known limitations in step 9).
- Consequence for 8b: the preview stamps only the ten names in `PROFILE_ATTRS`, so a directly-written specialization (`region="emea"`) has no stamp for the webview to read. That is the real render change, and it is where the render-cache key has to learn about the filter (the attribute names a DITAVAL names).

Step 8b-1 as built (the render reader learns a directly-written specialization; the preview stamp follows in 8b-2 and 8b-3):

- `profiling.ts` gains `ditavalProfileAttrs(ditaval)`, the attribute names a file's `<prop>`s add to the ten of `PROFILE_ATTRS` (file order, once each, any action), and `profileValuesOf(attrs, extra?)`, which also reads those names when an element writes them directly. `pruneExcluded` derives the names from its own filter, so book and site, which prune in the host, filter `<topicref region="emea">` (and the topic content they prune) with no new parameter.
- The completeness reader (`analysis/ditaval.ts`) had this rule as a private loop; it now calls the same two functions, so there is one implementation. Its behaviour is unchanged (`ditavalAgreement.test.ts` still agrees with the corpus).
- The pinned row "a specialized attribute written directly" of `ditavalAgreement.test.ts` is flipped: it moves from the differences table (completeness true, render false) to the agreeing cases, with the render helper passing `ditavalProfileAttrs`. The header comment says what is left: rows for files the spec calls invalid.
- Kill tests (`profiling.test.ts`, "a props specialization written as its own attribute") did not compile before; they pin the names list, `profileValuesOf` with and without `extra`, the union with a same-named props group, and `pruneExcluded` on a topic and on a map. `ditavalProfileAttrs` is pure, in the tripwire and `PORTABLE_PURE`.
- Not done here, on purpose: the preview's stamp (`data-profile-keys`) still carries the ten names only, so the webview route cannot see a directly-written specialization yet; COVERAGE keeps its `partial` row until 8b-3.

Step 8b-2 as built (the renderer stamps the names a DITAVAL adds):

- `RenderContext.extraProfilingAttrs` (set from `TopicRenderInput` / `TopicXmlRenderInput` through `buildRenderContext`) lists attribute names, beyond the ten, that an element may write directly. An element carrying one gets `data-profile-keys` and a chip like any profiled element (chips: the ten first, then the extras in the order given). Without the names nothing changes; a name that is one of the ten is not stamped twice. `profileValuesOfKeys(keys, extra?)` reads the stamp back with the same names.
- `renderTopicCached` puts the names in its key (sorted, so the same set in another order is one entry): a render made without them never answers one made with them, in either direction. Checked in `test/render/profilingExtra.test.ts`.
- `renderBookXml` and `renderSiteXml` pass `ditavalProfileAttrs(input.filter?.ditaval)` themselves, so every core consumer that filters gets the stamps with no new parameter. The extension (and any host that renders topics itself) has to pass the names; that is 8b-4 (map rows: 8b-3).
- `profiling.test.ts` "single-topic preview filter" gains a case, "a specialization written as its own attribute" (eight filters now); with the names withheld from the render it fails.
- The webview needed no change for the stamp: `profilingFilterScript.ts` reads names generically from `data-profile-keys` (checked again in 8b-4 against a rendered page).

Step 8b-3 as built (map rows):

- `mergeProfilingAttrs`, `profilingKeysAttr` and `profilingChipsHtml` take the same optional `extra` names; `MapRenderContext.extraProfilingAttrs` (from `renderMapDocument` options / `MapXmlRenderInput`) feeds every row renderer. A topicref, topichead or topicgroup that writes a named attribute is stamped, and the value cascades to the rows below like the ten known attributes (an own value replaces the inherited one wholesale). The visible box and chip stay on the row that writes it. Without the names nothing changes.
- `test/render/profilingExtraMap.test.ts` did not compile before.

Step 8b-4 as built (the extension passes the names; 8b is done):

- `extraProfilingAttrsOf(rules)` (`ditavalPayload.ts`, vscode-free) turns the rules the host already hands the webview into the names, with `ditavalProfileAttrs`; `extraProfilingAttrsForDocument(store, uri)` reads them for the document's DITAVAL. Every render of the document passes them: the topic preview (`buildRenderContext`), the outline (`renderMapDocument`), book (`BookRenderInput.extraProfilingAttrs` -> `renderTopicCached`) and site (`renderSiteTopicContent`). "Export as HTML" is unchanged (no filter).
- Choosing or clearing a DITAVAL still posts `setDitaval`; when the names it adds differ from the previous file's (`profilingAttrsChanged`), the provider also asks for a content update (`requestUpdate('content')`, no reload), because the page on screen was stamped for the old names. A file that names only the ten triggers nothing extra. This glue needs vscode and has no automated test; the pure parts do (`ditavalPayload.test.ts`, `mapBook.test.ts` "renderBookParts and the attribute names of a DITAVAL", and the webview-vs-core table of `profilingFilterDitaval.test.ts`, which now has directly-written specializations in both its files and its pages).
- A DITAVAL edited on disk is read at the next render, as before; the reload button picks the new names up.
- COVERAGE: the "props specialization written as its own attribute" row is `supported`.

F3 as built (keys inside pulled-in content: probed, the preview was right and a document was stale):

- The CHANGELOG (1.0.9) said resolving a key inside content that a `conref` or `conkeyref` pulls in "is still not covered"; the README said it is resolved in the key space of the pulling document. `test/coverage/keysInPulledContent.test.ts` renders a topic that pulls in an element carrying each key form (`keyword`, `ph`, `xref`, `image`, on the element and below it; an undefined key on an `xref`; a CJK boundary; a two-hop chain) by `conref` and by `conkeyref`, and requires the result to equal the same markup written directly. All 18 cases pass on the code as it was, so this is a pin, not a kill test. With a mutation that strips `@keyref` from content arriving through either reference (a throwaway edit of `resolveConrefForNode`, reverted), all 18 fail. One case, "keys are those of the document that pulls the content in" (a second map lists the source topic and defines the same key differently), fails under that mutation only because it also needs the key to resolve; the regression it names (pulled content following the source's map) has no mutation here, since the renderer holds one key map per render, so for that one claim it is a pin.
- Why the two documents disagreed: the 1.0.9 sentence was written on 2026-10-01 and `b6c3d26` (2026-10-31, in 1.0.11) fixed a keyref written on the pulled-in element itself; a keyref in a child of the target already worked then. The 1.0.11 entry records the fix. The 1.0.9 entry is history and is left as it is; the stale document was COVERAGE.md, whose row moves from `unverified` to `supported`. The README is right, and its separate limitation (no CJK spacing in DITA-OT output for a keyref inside conref-pulled content) belongs to the bundled DITA-OT plugin.
- A measurement, not a claim: before the mutation was applied the probe was run with two `keyword` cases that compared an undefined key written directly with the same key pulled in. Both render an empty `<span class="keyword">` either way, so they could not fail under the mutation (they were the 2 of 16 cases that still passed with it applied) and were removed.

Step 8c-0 as built (found by the 8c audit; a filtering gap, not a flag one):

- `parseDitaval` returned early on a `<prop>` with no `att`, so `<prop action="exclude"/>` (the global default of DITA 1.3.2 langRef/ditaval/ditaval-prop, with a worked example in ditaval-val) filtered nothing. DITA-OT keeps it under one `DEFAULT` key whatever `val` says (`DitaValReader.readProp`, `attName == null`) and consults it in `FilterUtils.extCheckExclude` through `isDefaultExclude()`. Measured before the change: `isExcluded` returned false for `audience=b` under `<prop action="exclude"/>`.
- It is read into `Ditaval.defaultAction` (the last one wins), not into `rules`: `DitavalRule.att` stays a string, so the public type does not change for obsidian-dita. `ditavalAction` falls back to it after the attribute's own default, `isEmptyFilter` and the completeness shortcut count it, and the host payload carries it as `defaultAction` to the webview's own copy of the lookup. Book and Docsite renders in the extension pass no filter (the webview filters), so there was no host prune to change.
- An existing row of `ditavalAgreement.test.ts`, "a prop with no att is not a global default", pinned the old answer in both readers; it now says the opposite, with the spec's example and the include/attribute-default overrides beside it. The webview table test stamps only what the renderer stamps (the ten attributes and the names the file adds): a default acts on every value the script is shown, so a harness that stamped `region` for a file that never names it modelled something the renderer does not do.
- Not done: the duplicate-condition check does not report two att-less props (the spec calls it an error; structural validation is out of scope), and a specialization the DITAVAL never names is not read, where DITA-OT also learns it from `@specializations`. Both are in COVERAGE.md.

Step 8c-1 as built (core only; no host draws a flag yet):

- Decision (the user left 8c to me): implement the subset a preview can show, record the rest as unsupported. Done: `color`, `backcolor`, `style`, text `<startflag>` / `<endflag>`, `<revprop>`, `<style-conflict>`. Not done, in COVERAGE.md: `imageref` flags (nothing to load an image from in a preview), `changebar` (print only), `add-outputclass` and subject-scheme flagging (DITA-OT's own), `passthrough` (never changes what is shown).
- `parseDitaval` puts the details on the rule (`DitavalRule.flag`, optional, so the public type only grows) and `<style-conflict>` on `Ditaval.styleConflict`. A `<revprop val action="flag">` is a rule on `rev`, as `DitaValReader.readProp` makes it (`attName = REV`). Colors must be a name or `#hex` and styles one of the five the spec lists: the values end up in an inline style and a class name in the webview, so anything else is dropped rather than passed on.
- `ditavalFlagFor(ditaval, values)` follows `FilterUtils.getFlags` / `extCheckFlag`: for each value of each attribute the element carries (`rev` included, `base` / `importance` / `status` not), the rule of the value, else the attribute's own rule, and it counts only when that rule is a flag; the flags are united. `checkConflict` is followed for colors that differ: the conflict color when the file gives one. Deviation: DITA-OT writes one wrapper per flag, this resolves one merged flag, and without a conflict color the first color in file order wins. Judged apart for color and backcolor (DITA-OT blanks the color when only the background conflicts and no foreground conflict color is set, which looks like an accident).
- A `<prop att="rev" action="flag">` is invalid by the spec but resolves here, as in DITA-OT; the include/exclude lookup still ignores `rev`.
- Pure and portable: exported from `api.ts` and `portable.ts`, listed in `PORTABLE_PURE`, called in the tripwire. Kill tests: the file did not compile before the change (`ditavalFlagFor`, `DitavalRule.flag`, `Ditaval.styleConflict` missing). Mutations that each fail at least one test: own-rule-over-attribute-default, the conflict color, the `imageref` skip, the style whitelist, reading `rev`.

Step 8c-2 as built (the preview draws flags; extension only):

- `readDitaval` hands the webview each rule's `flag` and the file's `styleConflict`, next to the existing `defaultAction`. `profilingFilterScript.ts` has its own copy of `ditavalFlagFor` (`pfFlagFor`), as it has of `ditavalAction`, and `pfApplyFilter` draws the result after it has decided hiding. Colors go inline, styles are classes, and start/end text rides on `data-flag-start` / `data-flag-end` attributes that `media/styles.css` shows with `::before` / `::after`, so the script inserts no markup and the text cannot become HTML. An element the script never flagged keeps its own inline style; choosing, replacing or clearing a file takes the old flag back.
- The class names are DITA-OT's (`flag__style--bold` and so on, org.dita.xhtml `commonltr.css`). Its `text-decoration: double-underline` is not a CSS value; the stylesheet writes `underline double`.
- Checked: the fake-DOM table compares the script with `ditavalFlagFor` on 8 files by 12 pages; mutations (never-flagged guard, `rev` exception, conflict color, own-rule-over-default, clearing, the call itself) each fail a test. One redundant guard (`action === 'flag'`) cannot fail one, since only flag rules carry details. Also run once in Chromium with the real script and `media/styles.css`: the flagged paragraph computed red on `#ffeeaa`, weight 700, `underline double`, `::before` "LINUX " and `::after` " END"; an unflagged one and an excluded one (display none) were untouched, and clearing the file removed every trace. That run is not in the suite.
- Not done: flags on outline rows, in Export as HTML (it takes no DITAVAL) and in the Obsidian preview (`packages/core/styles/dita-content.css` has no flag rules, and the plugin does not call the resolver).

Step 9 correction to 8c-1: it ignored a `<revprop>` with no `val`. DITA 1.3.2 (ditaval-revprop) makes that the default for any `rev` value, and DITA-OT keys it (REV, null) like an attribute default. Found while rewriting the COVERAGE `rev` rows against the spec; the reader now keeps it as a rule on `rev` with no `val`. The same reading says a revprop's actions are include, passthrough and flag, so there is no revprop exclude.

Step 9 as built (closing the phase):

- `check:analysis-ownership` (`scripts/check-analysis-ownership.cjs`, wired into `verify` after `check:cycles`): fails when a non-test file under `src/` imports `sax`, is named after a module of the 4.2 table that moved, declares its own profiling attribute list, defines a DITAVAL reader or lookup, or reads `<prop>` elements by hand. The webview filter script keeps its own lookup (a page cannot import core) and is exempt from the last two rules; the agreement tables pin that copy. It checks the usual ways a copy returns, not intent.
- The step also fixed one defect of 8c-1 (a `<revprop>` with no `val`, see the correction above) and corrected two wrong COVERAGE rows: `rev` is not filterable (a revprop has no exclude), and book and site in the extension are filtered by the webview, not pruned in the host.
- Exit criteria, measured at the Step 9 commits:
  1. **Holds.** The 4.2 modules are gone from `src/` apart from `findDitaReferences.ts` (stays by design, step 7); `check:cycles` and `check:analysis-ownership` are green, and the latter fails on each planted violation (12 tests, three mutations of the script each fail one).
  2. **Holds.** `test/analysis/checksConformance.test.ts`, `test/platform/crawlConformance.test.ts` and `graphConformance.test.ts` compare the Node disk with the in-memory platform for every corpus map (issues, unreferenced result, crawl, graph); part of `npm run test:core`, green.
  3. **Holds.** `test/platform/tripwire.test.ts` calls every pure export, `runChecks`, `crawlMaps` and `analysisHostFromFileSystem` among them, over a platform that throws; `exportKinds.test.ts` classifies them. Green.
  4. **Holds for what can run here.** `check:completeness` hashes `8d7b74f761f0bc4441f80852aaa8c798` at `d0d7e25` (built with its own core linked) and at the Step 9 tip, and `oxygen-diff.cjs` over the committed sample report hashes `e0176206c9b7a5c8d02667b694084256` at both. Not run: `:run` needs an Oxygen installation and `:real` a private map and an Oxygen report, neither available here.
  5. **Holds.** Every row of COVERAGE.md has a status and evidence; each `partial` / `unsupported` row says what is missing (checked by reading the table: 23 rows in the two tables, and the two out-of-scope notes).
  6. **Holds.** `check:core-pack` and `check:core-portable` green.
  7. **Holds for the 29 names, with one caveat that is not Phase 2's.** obsidian-dita `main` (on core 0.2.3) was installed with the packed tarball, changing only its dependency line: every import resolves, its 390 tests pass, and its typecheck reports one error, `completionEnv.ts(84)`: a `KeySpace` literal without the `scopes` field that `423a63a` (2026-11-01, in core 0.2.4) made required. The same single error appears against the `core-0.4.0` tag, so Phase 2 adds none. Fixing it means one line in obsidian-dita (`scopes`), outside this repository; reported to the maintainer, not changed here.
  8. **Not done.** The release is the maintainer's: version bump and `core-0.5.0` tag.
- README: the core README's opening sentence and the npm description now carry the scope of 1.1 plus project analysis, because Phase 1's criteria are met and the capabilities are tested. The extension README's tagline is unchanged. Its Known limitations gained "Conditional processing (DITAVAL)": Export as HTML ignores the DITAVAL and Filter panel, flags are partial and preview-only, a specialization the file never names is not read.

**Windows.** `brokenRefs.ts` and `refEdits` choose `path/win32` or `path/posix` by a platform argument today. In core they take `path: PathOps` from the host. The portable path stays POSIX-only (3.8); the Windows tests build a `PathOps` over `path.win32` in the test helper.

**New names, all additive** (existing names keep their signatures in the extension's view; the moved functions keep their names): `crawlMaps`, `runChecks`, `optionsFromSettings`, `findUnreferencedResources`, `findBrokenRefs`, `proposeFixes`, `computeRefEdits`, `MESSAGE_TEMPLATES` and `formatMessage`, plus:

```ts
export function issueToDiagnostic(issue: Issue): DitaDiagnostic;   // 0-based, to match 1.4's "compatible with DitaDiagnostic"
export function buildReferenceGraph(crawl: CrawlResult): ReferenceGraph;
export interface ReferenceGraph {
  readonly files: ReadonlyMap<string, GraphFile>;
  readonly edges: readonly GraphEdge[];
  readonly keys: readonly KeyDef[];
  referencedBy(file: string): readonly GraphEdge[];
  reachableFrom(roots: readonly string[]): ReadonlySet<string>;
}
export interface GraphEdge {
  from: string; line: number; to?: string; href: string; kind: RefKind;
  via: 'href' | 'keyref' | 'conref' | 'conkeyref';
  remote: boolean; resolved: boolean;
}
```

The graph is derived from a `CrawlResult` and walks nothing new. `Issue` and `DitaDiagnostic` stay two types: `Issue` has `info` severity, related locations and 1-based lines; the adapter is the single place that converts.

### 4.5 Capability triage (the 1.4 candidates)

| Candidate | Decision | Step |
| --- | --- | --- |
| Project analysis (unreferenced resources, completeness) | In: move and host-neutralize | 3–6 |
| Broken references, fix proposals, rename edits | In (not in the brief; same code family and the same coupling) | 6 |
| Reference-resolution gaps (keyref→href, conref ranges, mapref, conkeyref, key scopes) | In as **audit**: probe tests plus coverage rows; fix only what a probe proves broken, one patch per fix | 1, 2 |
| Profiling and DITAVAL | In: one DITAVAL implementation (core's), then single-topic filter, then `flag` / `rev` audit | 3, 8 |
| Reference graph | In: derived data over the crawl | 7 |
| Validation scope | Decision: structural validation out of scope, coverage table says so | 9 |
| Library hygiene: warning sink | In | 2 |
| Library hygiene: reproducible imagemap ids | Out unless a host needs it (3.8 stays valid) | none |

### 4.6 Warning sink

`console.warn` in `topicRender.ts` (`collectDitamapFilesUpward`) and `referenceableFiles.ts` (`collectReferenceableFiles`) became `onWarning(AnalysisWarning)`, a new optional argument or option (`src/warnings.ts`; `KeyMapOptions.onWarning` passes it through `buildKeySpaceForDocument`). Without a sink core is silent, in the Node entry too: the draft proposed a console default in the Node entry, but that would need wrapper exports that are no longer the same function as the portable ones, and the one host that wants the lines (the extension) can ask for them. The extension passes `warnToConsole` (`src/warnToConsole.ts`), so its log is unchanged. ESLint forbids `console` in `packages/core/src` outside `src/node/`. Step 4 folds `onWarning` into `AnalysisHost` with the same type.

### 4.7 Patch sequence

Nine steps, one patch each (step 2 and step 8 may split, see below). After each: `npm run verify`, `npm run check:core-pack`, `check:completeness` byte-identical (moves), `publicApi.test.ts` extended but never edited for existing names, and a `git am --check` dry run. Extension code changes only where a step says so.

1. **Probes and coverage table.** Add `COVERAGE.md` and fixture probes for the reference-resolution candidates: `xref` and `image` with a `keyref` that defines only an `href`, conref ranges, `conkeyref`, mapref chains, scoped keys. Each probe asserts what the code does today; where it contradicts the DITA 1.3.2 spec it is recorded as `partial` or `unsupported` with a `todo` test that names the spec section. No behaviour change. Kill check: a probe for the 1.4 claim (keyref→href on `image`) must be able to fail.
2. **Warning sink** (4.6), then one patch per gap that step 1 proved real (each with its own failing test first, each a rendering change, each on its own).
3. **Foundations into core.** `messages`, `mapXmlScan`, `ditaClass`; DITAVAL and profiling attributes **deduplicated onto core's `profiling.ts`**. This is the one step where "move, then change" is hard to hold: split it as 3a (move the three modules untouched) and 3b (delete `ditaval.ts` and `PROFILING_ATTRS` in favour of `profiling.ts`), with a test that runs both implementations over the corpus's `.ditaval` files and every profiling combination and shows they agree first; if they disagree, the disagreement is reported to the maintainer instead of choosing silently.
4. **Crawler.** `AnalysisHost`, `analysisHostFromFileSystem`, `crawlMaps` moved; `CrawlHost.platform` replaced by `host.path`. The extension's `makeHost` supplies `path`.
5. **Checks.** `runChecks` and `mapChecks/*`, `issueToDiagnostic`. The extension's UI file keeps the localization calls.
6. **Unreferenced resources, broken references, rename edits.** Three modules, folding `ListHost` into `AnalysisHost.listDir` and the win32/posix choice into `host.path`.
7. **Reference graph.** `buildReferenceGraph`; `findMapsReferencingFile` in the extension becomes a call to `referencedBy` plus the part that needs `vscode` (labels, picker). Adds `referencingMaps` if the graph needs a helper for it.
8. **Profiling gaps.** Single-topic filter on `renderTopicXml` (and the render-cache key that must include it), `flag` and `rev` handling audit. Behaviour changes, one patch per change.
9. **Close the phase.** Final coverage table, README claim ("host-agnostic" scope sentence from 1.1), CHANGELOG, status table in 1.3, version bump to `core-0.5.0` left to the maintainer (as in Phase 1).

### 4.8 Acceptance tests and exit criteria

Phase 2 is done when all of these hold:

1. **No duplicate logic.** None of the files in the 4.2 table remains in the extension except the ones listed as staying, and `check:cycles` and a new ownership script (`check:analysis-ownership`: fails if the extension imports `sax` or implements a DITAVAL reader) are green.
2. **Conformance for analysis.** For every map under `test-dita-file/` that the completeness corpus covers, `runChecks` over `analysisHostFromFileSystem(nodePlatform)` and over `analysisHostFromFileSystem({ fs: createMemoryFileSystem(sameFiles), path: posixPath })` gives equal issue lists, and the same for the unreferenced-resource result and the graph. POSIX only (as in 3.7).
3. **No ambient runtime in analysis.** The tripwire test of 3.7 is extended: every analysis export is called with a platform whose methods throw, and a host that supplies everything explicitly, and none reaches `rt()`. `exportKinds.test.ts` classifies them pure.
4. **Baseline.** `check:completeness`, `:oxygen`, `:run` and `:real` give the same output as at `d0d7e25` (modulo any step-2 or step-8 fix, each of which names the rows it changes).
5. **Coverage.** Every row of `COVERAGE.md` has a status and a test name or a spec reference; `partial` and `unsupported` rows say what is missing.
6. **Bundle.** `check:core-pack` still shows that the analysis is dropped by a bundler when unused, and `check:core-portable` bundles it for a browser with no unresolved built-ins.
7. **Both consumers.** `npm run verify` green in the extension; obsidian-dita's 29 names (Appendix A) still resolve and its tests pass with the packed tarball, with no change to its sources.
8. **Released** as a minor version.

### 4.9 Risks and decisions needed from the maintainer

Risks:

- **Behaviour drift in a move.** Mitigated by 4.3 principle 2 (baseline byte-identical), moved tests unmodified, and splitting step 3.
- **DITAVAL deduplication changes results.** The two readers were written for different questions (the extension's: "is this excluded"; core's: render-time action, flag and rev). Step 3b is gated on the agreement test; a disagreement is a finding, not something to resolve quietly.
- **Public surface grows by about 25 names** while the version is 0.x, before the Phase 3 tiering. Accepted: tiering is the next phase and is easier with all the names present.
- **Bundle size.** About 4,500 lines move into core; the tree-shaking assertion (6 in 4.8) is the guard.
- **`sax` already is a core dependency** (parser, diagnostics, profiling), so no new dependency appears.
- **Large crawls and memory file systems.** A browser host that preloads a big project pays the cost in 3.8; the analysis does not make it worse, but the graph holds every reference of a project in memory.

Decisions needed (recommended answer first):

1. **Scope of the move.** Everything in the 4.2 table including broken references, fix proposals and rename edits, or only crawl, checks and unreferenced resources. Recommended: everything, because the three modules share the same couplings and the same `FILE_REF_ATTRS`.
2. **Host contract.** Async `AnalysisHost` with an adapter from the sync `FileSystem` (4.4), or make the analysis synchronous over `FileSystem` and give up cancellation and editor-overlay reads. Recommended: async host.
3. **Validation scope.** Structural validation out of scope, stated in the coverage table. Recommended: out.
4. **Imagemap ids.** Leave as they are. Recommended: leave.
5. **Gaps found by the probes in step 1.** Fix in Phase 2 (one patch each), or record only. Recommended: fix those the extension's own preview shows wrong; record the rest.
6. **Release shape.** One `core-0.5.0` at the end, or a release after step 6 (the point where the extension no longer holds the analysis) and another after step 9. Recommended: one release at the end, since obsidian-dita does not use the analysis.

### 4.10 Step 3b findings: the two DITAVAL readers

Step 3b was to delete the completeness check's reader (`analysis/ditaval.ts`) in favour of the render-time one (`profiling.ts`), once a test showed they agree. They did not always. `test/analysis/ditavalAgreement.test.ts` pins both answers for every difference found (a pass on a row means the code still says what the table says) and was checked against DITA 1.3.2 (`langRef/ditaval/`). Over the five `.ditaval` files in `test-dita-file/` and 150 to 350 element shapes each, they agree everywhere except on `rev`, which two of the manual samples filter on.

| Case | Completeness reader | Render reader | DITA 1.3 |
| --- | --- | --- | --- |
| `<prop att="rev" ... action="exclude">` (also `base`, `importance`, `status`) | filters | does not | render: `rev` is flag-only; `att` must be a conditional-processing attribute or a `props` specialization |
| `att="props"` on `props="region(emea) x"` | sees `region(emea)` as a value of `props` | sees `x` only | render |
| a specialized attribute written directly (`region="emea"`, rule `att="region"`) | filters | does not | completeness: `att` may name a specialization, which is an attribute of its own name |
| rule with an invalid `action`, or `val=""` | invalid action overrides the default; `""` is a value | invalid action skipped; `""` is the default | undefined |
| two defaults for one attribute | first wins | last wins | error, recovery is the processor's |
| a file that is not well-formed | reads past the error | stops at the first error and reports it | undefined |

Merge (step 3b part 2), done on the maintainer's instruction to follow the recommendation:

1. **The render reader's answer is taken on every row it is right about**, which is every row except the specialized attribute. The completeness check therefore stops filtering on `rev`, `base`, `importance` and `status`. The only real files that did were `manual/ditavals/rebrand.ditaval` and `release.ditaval`; the manual sample now marks the planned sections `otherprops="planned"` (two topics, three `.ditaval` files, three map descriptions), which both DITA-OT and the preview filter on.
2. **What the completeness reader was right about is kept**: `parseDitavalFilter` is core's `parseDitaval` and `isExcluded`, plus the rule that an attribute named by a `<prop>` and written directly on the element is a profiling value. `parseDitavalRules` stays; it reports the line of each `<prop>`, which no other reader does, and is not a filter. The old reader's 60 lines of rule lookup are gone.
3. **The same rule is still missing from render-time filtering** (a directly-written specialization is never filtered or chipped in the preview). The agreement test pins that row as the one place the two differ. It is a rendering change and belongs to step 8.
4. **A file that is not well-formed** now stops at the first error in the completeness check too, as in the render path.
5. **`PROFILING_ATTRS` stays**, though step 3 as written had 3b delete it. It answers a different question from `PROFILE_ATTRS`: which attributes count as profiling when written on a topicref (the map-level checks), where `rev` legitimately appears — DITA-OT cascades it and filters on it through `<revprop>`. `PROFILE_ATTRS` answers what a DITAVAL filter acts on, and rightly leaves `rev` out. The duplication the step meant to remove was the DITAVAL reader, which is gone; the two attribute lists now record this decision instead.

A rule is taken at its word: `<prop att="id" ...>` filters elements by `id`, as the old reader did. The spec limits `att` to conditional-processing attributes and props specializations, but an instance file does not say which attributes are specializations.

## Appendix A — Re-measuring the facts

Run from `packages/core`:

```bash
# Node built-ins in core (should be empty outside src/node/ once Phase 1 is done)
grep -rnE "from ['\"](fs|node:fs|path|node:path|os|url|child_process|vscode|obsidian)(/promises)?['\"]" src
grep -rnE "\b(Buffer|process)\." src

# direct fs calls
grep -rnE "\b(existsSync|readFileSync|readdirSync|statSync|openSync|readSync|closeSync|realpathSync)\(" src

# path function usage
grep -rhoE "\b(resolve|relative|isAbsolute|dirname|join|normalize|extname|sep|basename)\(" src | sort | uniq -c | sort -rn

# module-level mutable state
grep -rnE "^let |^const [A-Za-z_]+ *(:[^=]+)?= *new (Map|Set|WeakMap)" src

# public surface
npm run check:core-pack                # prints the runtime export count (125 on 2026-11-26)

# consumers (from the repository root)
grep -rhoE "import (type )?\{[^}]*\} from '@dita-viewer/core'" src | tr ',' '\n' | sort -u | wc -l

# how often core and extension change together (last 200 commits)
git log -200 --name-only --format=%h
```

Facts on 2026-11-26 at `e739149`: 14 `fs` calls in 6 files (7 files import `fs`); 13 files import `path`; about 95 path call sites; 125 runtime exports; the extension imports about 48 distinct names from core; obsidian-dita (pinned to 0.2.3) imports 29 names (18 values, 11 types): `buildKeyMapForDocument`, `collectDiagnostics`, `collectIds`, `collectRefEntries`, `complete`, `decodeHrefPart`, `ditavalAction`, `getKeyDefs`, `isExcluded`, `offsetToLineCol`, `parseDitaval`, `profileGroups`, `profileValuesOfKeys`, `renderBookXml`, `renderMapXml`, `renderSiteXml`, `renderTopicXml`, `splitRefFragment`, plus the types `CompletionEnv`, `DitaDiagnostic`, `DitaNode`, `Ditaval`, `DocSymbolSpec`, `ProfileFilter`, `ProfileGroup`, `RoleLabelFormatter`, `SiteNavEntry`, `Suggestion`, `SuggestionKind`. Those 29 names are the minimum compatibility surface for step-by-step verification.
