# @dita-viewer/core — Design: toward a host-agnostic DITA engine

Status: draft 1 · 2026-11-26 · Phase 1 implemented 2026-11-27 · measured at `e739149` (core 0.3.0)
Phase 1 is designed in full (section 3). Phase 2 is designed in section 4; step 1, step 2 (2a to 2c), step 3 (3a, 3b), step 4, step 5 and step 6 (6a, 6b) are implemented; the 4.9 decisions were taken as recommended. Phase 3 is designed in section 5 (draft 2, accepted 2026-12-01); sessions 1 (tiering, `core-0.6.0`), 2 (documentation, `core-0.6.1`) and 3 (examples and CI, steps 1 to 5, see 5.13) are implemented; session 4 has started (see 5.14).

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
| 2. Capabilities | Fill in the DITA semantics hosts need, as host-neutral functions that return structured data | Done: steps 1 to 9 implemented, criteria 1 to 7 checked in "Step 9 as built", released as `core-0.5.0` (criterion 8). The gaps it left on purpose are listed in 1.7 | Each capability is an engine function with fixture tests; a coverage table says supported / partial / unsupported; host features (e.g. the VS Code map checks) contain no DITA logic of their own. |
| 3. Ecosystem | An outside developer can use core without reading the extension's source | Done: designed in section 5 (accepted 2026-12-01), sessions 1 to 4 implemented (see 5.11 to 5.14); released as `core-0.6.0`, `core-0.6.1`, `core-0.7.0`, `core-0.8.0` and `core-1.0.0` (the 0.7.1 changes shipped in 0.8.0; 0.7.1 was never tagged). The exit criteria of 5.9 hold | Consumer-facing README and API reference; stable API tier separated from internals; three examples run in CI; semver policy written down. |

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

The design is section 5. It corrects two figures of this brief (the surface is 190 runtime names, not about 125; obsidian-dita imports 30 runtime names, not 29) and turns the three decisions below into options with costs (5.3).

### 1.6 Decisions

Made:

- Direction and three-phase structure as in 1.1–1.3 (maintainer, 2026-11-26).
- Core stays in this repository for now. Revisit when **two or more** of these hold: a third-party consumer or contributor exists; the API is tiered and near 1.0; core changes no longer need paired extension changes (on 2026-11-26, 20 of the last 200 commits touched both and 20 touched core alone; core has lived in this repository since 2026-10-25); the docs and examples need their own site. If it is split later: `git filter-repo --subdirectory-filter packages/core` to keep history, update `repository`/`homepage`/`bugs` in `package.json`, redo the npm trusted-publisher setup (owner, repository and workflow filename must match exactly), switch the extension from the workspace `*` to a real version range, and have the extension take `dita-content.css` from core instead of keeping its own copy (which removes the need for the `hostTokens` drift test).
- I/O stays synchronous (see 3.8).
- Phase 3 decisions D1 to D6 (5.3) accepted as recommended (maintainer, 2026-12-01): keep `@dita-viewer/core`; stay in this repository; stay on 0.x with 1.0 decided in session 4; two tiers; the stylesheet's class names and structure are the HTML contract; TypeDoc for the reference (own script as fallback). Delegated and decided the same day: `unreferencedResourcesUi.ts` unchanged, removal release in session 4, a GitHub Pages site (5.10, 5.6).
- The release that ends Phase 1 is `core-0.4.0` (additive public API grows; the repository's convention is that a growing API is a minor bump).

Deferred: (none from Phase 3; D1 to D6 were accepted as recommended on 2026-12-01, so the name `@dita-viewer/core` stays and the name is not to change after 1.0); async I/O (only if a real host cannot preload files; would need its own design); validation scope (Phase 2).

### 1.7 Known gaps carried out of Phase 2

Gathered 2026-12-01. Phase 2 left these on purpose; each is already in COVERAGE.md and, for the user-visible ones, in a README, and most in the "as built" notes of section 4. This list puts them in one place, with where each is recorded and what would close it, so that a later plan finds them. None is part of Phase 3 (5.1). When and in which phase to close them is the maintainer's decision; the proposals below are mine. Sizes are not estimated unless stated.

| # | Gap | Recorded in | Why it was left | What would close it |
| --- | --- | --- | --- | --- |
| 1 | **Export as HTML** (topic and map) ignores the DITAVAL and the panel's hand-picked values. | Step 8 notes ("Found while probing"), a COVERAGE row, the extension README's Known limitations. | The README promises the filter for the preview, not for the export, and the steps said to fix only what the preview shows wrong. | `src/editor/exportHtml.ts` hands the renderer the filter the preview uses. Checked 2026-12-01: that file mentions no filter or DITAVAL and calls `renderTopicToHtml` at two sites. An extension-side change. |
| 2 | Flags are not drawn on **outline rows**. | Step 8c notes ("Not done"). | Outside what 8c set out to draw (the preview). | Extension-side drawing, using the resolver that exists (`ditavalFlagFor`). |
| 3 | Flags are not drawn in the **Obsidian preview**. | Step 8c notes ("Not done"). | `dita-content.css` has no flag rules and the plugin does not call the resolver. | Flag rules in core's stylesheet (a core release) and a plugin patch calling `ditavalFlagFor`, which is in the first-cut stable tier of 5.4. Both repositories. |
| 4 | DITAVAL flag kinds not supported: `imageref`, `changebar`, `add-outputclass`, subject-scheme flagging, `passthrough`. | The 8c decision, a COVERAGE row. | Decided: draw the subset a preview can show; `imageref` has no image to load, `changebar` is print only, `add-outputclass` and subject schemes are DITA-OT's own, `passthrough` never changes what is shown. | Nothing planned. Reopen only if a host needs one. |
| 5 | A specialization the DITAVAL never names is not read; two `att`-less props are not reported as a duplicate. | Step 8 notes, a COVERAGE row. | DITA-OT also learns specialization names from `@specializations`; the duplicate check is structural validation, out of scope (1.6). | Reading `@specializations`. That needs a check against DITA 1.3.2 (clone the tag, cite the page) before any design; not done in this update. |
| 6 | The Oxygen parity runs `check:completeness:run` and `:real` have never been run by an agent. | 4.8, criterion 4. | They need an Oxygen installation, and `:real` a private map and an Oxygen report. | The maintainer runs them once against a release and explains any diff. This is D3's criterion 5 (5.3). |
| 7 | The VS Code glue and a real Obsidian are untested by any harness. | The maintainer's statement in the Phase 3 session brief, 2026-12-01; not re-measured here. | Core's CI has neither a VS Code host nor an Obsidian. | Not closable inside core's CI. It stays a stated limit of the docs and examples (5.7). |
| 8 | `packages/core/README.md` says to keep 0.x "until the host-token and selector gaps are closed". | The README, Publishing section. | Searched 2026-12-01: no other document (DESIGN, COVERAGE, `TOKENS.md`) says what those gaps are. | Phase 3 session 2 finds what it meant, then rewrites or removes it; D3 replaces it with written criteria. |

My proposal for the order, if the maintainer wants these closed: 1 first (a user-visible limit, extension-side, independent of core's API); then 2 and 3 together, where 3 needs the stylesheet change in a core release, so it can ride on a `0.6.x` release after session 1 and use the stable `ditavalFlagFor`; 4 and 7 stay as stated limits; 5 only after its spec check; 6 is yours to run before the 1.0 decision.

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

Status: draft 1 · 2026-11-27 · measured at `983a948` (core 0.5.0). Steps 1 to 9 implemented and released as `core-0.5.0` (8c: global default, flag reader and resolver, preview drawing; F3 probed; 9: ownership check, revprop fix, docs) (2c measured at the commit that adds it); the decisions in 4.9 were taken as recommended.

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
  8. **Holds.** The release was the maintainer's, and is done: `core-0.5.0` (tag at `933175b`) is on npm, `latest` as of 2026-12-01.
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

## 5. Phase 3 design — Ecosystem

Status: draft 2, accepted 2026-12-01 · measured at `933175b` (core 0.5.0, tag `core-0.5.0`). Draft 1 was applied as `f4004bf`; draft 2 records three answers given on 2026-12-01 (the two open questions the maintainer delegated, and a GitHub Pages site, 5.6) and changes nothing else. Nothing is implemented. D1 to D6 in 5.3 were accepted as recommended by the maintainer on 2026-12-01 ("accept"); the section is the plan, and 5.11 records what has been built.

### 5.1 Goals and non-goals

Goals:

- **G1.** A small stable tier of the API, written down and enforced by a test, and an `/internal` tier with no promise, reached without breaking any pinned consumer (5.5).
- **G2.** A developer can go from `npm install` to a rendered map in Node and in a browser from the README alone, every snippet in it is run by CI, and the same material plus the API reference is published as a GitHub Pages site (5.6).
- **G3.** Three examples in `examples/` (Node CLI, browser app, non-editor server) that are workspace packages, built and run in CI.
- **G4.** A semver policy and the criteria for 1.0 written down, and a go or no-go on 1.0 recorded at the end.
- **G5.** The three decisions the brief defers to the start of this phase (package name and scope, separate repository, 1.0) taken explicitly, with their costs on the page.

Non-goals:

- New DITA capability, and any change to rendered output. A rendering change found on the way is reported and gets its own step, as in Phase 2.
- The gaps carried out of Phase 2, listed in 1.7 (Export as HTML ignoring the DITAVAL, flags outside the extension preview, the unsupported flag kinds, a specialization the DITAVAL never names, the Oxygen parity runs, the untested vscode glue). They are inputs to the 1.0 criteria (5.8, session 4), not work items.
- Async I/O, structural validation, a documentation site beyond the one GitHub Pages site of 5.6 (no custom domain, no per-version docs, no search).
- Moving the repository or renaming the package. Both are decisions (D1, D2); if the answer is "do it", it is its own design and its own sessions, not a step of this section.

Preconditions (DESIGN 0, item 5): Phase 2 criteria 1 to 7 were checked and 8 is done (`npm view` lists 0.5.0 as `latest`, published 2026-11-30). What remains unrun is `check:completeness:run` and `:real`, which need the maintainer's Oxygen; they are inputs to the 1.0 criteria.

### 5.2 Current state (measured) and corrections to the 1.5 brief

Measured on 2026-12-01 on a fresh clone of `origin/dev` (`933175b`), after `npm ci` and `npm run build:core`. `npm run build:core && npm run check:completeness | md5sum` is `8d7b74f761f0bc4441f80852aaa8c798`, the baseline in the brief. obsidian-dita was cloned fresh at `main` = `aa5907a` (its 0.3.1 release).

- **The surface is 190 runtime names, not "about 125".** 125 was the figure at 0.4.0; 0.5.0 added 65. With types the root exports 297 names (190 values, 107 type-only). `/portable` has 142 values: 51 root names are not there at top level (50 are engine methods; `BASE_TYPE_RENDERERS` is Node-only), and `createEngine`, `createMemoryFileSystem` and `posixPath` are added. `/node` has 2. `Engine` has 50 methods.
- **Appendix A's consumer command undercounts.** It reads single-line imports only, and prints 76 for the extension. A script that also reads multi-line imports, `import type` and `type` specifiers finds 139 distinct names: 103 runtime and 35 type-only from the root, and `nodePlatform` from `/node` (draft 1 of this section called that last one a type; corrected when the script was written). The script is `scripts/list-core-imports.cjs` (tiering step 1) and Appendix A points to it.
- **Who uses the 190 runtime names** (the extension's `src/` and tests, obsidian-dita's `packages/obsidian-plugin` `src/` and tests):

  | Used by | Names |
  | --- | --- |
  | both consumers' source | 15 |
  | obsidian-dita only | 15 |
  | the extension's source only | 88 |
  | tests only (the extension's) | 11 |
  | no file of either consumer | 61 |

- **obsidian-dita** is a monorepo (`packages/obsidian-plugin`). It pins `@dita-viewer/core` at exactly `0.5.0` there, imports **30 runtime and 12 type names**, all from the root entry (Appendix A's 29 was at 0.2.3), plus the stylesheet `@dita-viewer/core/styles/dita-content.css`. It uses neither `/portable` nor `/node`. The tracked `main.js` and `styles.css` at its root are build outputs, rebuilt in a commit after each bump.
- **The extension is the heavy user of internals**: 69 files import the package, 103 runtime names in `src/`; 80 of them are outside the first-cut stable tier below. Its tests and one script (`scripts/extract-dita-class.cjs`) also read core's `dist/*.js` files by path; the layout of `dist/` is not API, but something in this repository depends on it.
- **Consumers observe rendered HTML.** obsidian-dita has golden HTML tests. Its bump to 0.5.0 (`a94c2d8`) re-recorded `topic.html` because core commit `20f5f94` changed the link text of an `<xref keyref>` whose target has no title. That is a correct change in a minor release, and it is also a consumer-visible change that no signature records. D5 decides what the policy says about it.
- **A type became required in a patch release once**: `KeySpace.scopes` (core 0.2.4, commit `423a63a`) broke obsidian-dita's typecheck (the caveat in 4.8, item 7). The policy in 5.4 is written around that case.
- **Release history**: 0.0.0-stage on 2026-10-24 to 0.5.0 on 2026-11-30, 11 versions in 37 days; the root grew 125 to 190 in the last minor.
- **Documentation as it is.** `packages/core/README.md` opens with a consumer-oriented paragraph and an origin table (which files were copied from which commit), then "Changing the shared files", the entry points, "Two builds" and "Publishing". There is no quickstart for Node (the only snippet is the in-memory one). Two statements need checking by the docs session: "keep the version at 0.x until the host-token and selector gaps are closed", and `git push --follow-tags` (README and the header of `release-core.yml`), where the working agreement pushes the tag by name. Core has no `CHANGELOG.md` (the root one is the extension's). The tarball ships `dist`, `dist-esm`, `styles`, the README and the licence: `COVERAGE.md` and `DESIGN.md` are not in it, so a relative link from the npm page leads nowhere.
- **Build and CI shape**: workspaces are `packages/*`; `.vscodeignore` excludes `packages/**` but would not exclude `examples/**`; `lint` covers `src/`, `packages/core/src/` and `scripts/`; `release-core.yml` runs `npm ci` for the whole repository; CI has Node 20 and 22 on three operating systems, a vsix `package` job (which also runs `check:core-pack`) and a Playwright `visual` job with a cached Chromium.
- **An observation, not a defect of this phase**: `findUnreferencedResources` is exported and tested, but the extension does not call it. `unreferencedResourcesUi.ts` imports its parts (`listFilteredFiles`, `normalizeFilters`, `referencedPaths`, `computeUnreferencedFiles`) and assembles the search itself. Not changed here. There is a reason, found on reading both: `findUnreferencedResources(query, host)` is one call with no progress or cancellation hook, while the command adds folders to a scan one at a time (`addFolder`) and is cancellable through a `CancellationToken`. Decided in 5.10.

### 5.3 Decisions (options, costs, recommendation)

**D1. Package name and scope.**

| Option | Cost | Note |
| --- | --- | --- |
| A. Keep `@dita-viewer/core`. | None now. | `dita-viewer` is also the name of the extension, so the scope reads as a product name. A scope is a namespace, not a claim about content, and the brand already spans three artifacts (extension, plugin, engine). |
| B. Rename now, before the docs promote the name. | New package, republish, `npm deprecate` on the old one, which stays on the registry for good. 69 + 24 files change an import specifier (mechanical), plus the stylesheet subpath, `release-core.yml`, `check-core-pack.mjs`, the trusted-publisher setup (owner, repository and workflow must match), obsidian-dita's pin and every doc. | I checked the registry: `dita-engine`, `dita-core`, `@dita/core`, `@dita/engine`, `@dita-js/core`, `@ditajs/core`, `@dita-engine/core` all answer 404 (no package). That does not show that a scope is free to claim; I cannot check scope ownership without logging in. No name was reserved. |
| C. Keep it for 1.0 and publish a second, neutral package later that re-exports it. | A second package to maintain; two names forever. | Only worth it if the name turns out to cost adoption, which nothing measured shows. |

Recommendation: **A**, and record that after 1.0 the name does not change. The cost of B grows with every release, so if the maintainer wants B it should be decided before the docs session (5.8, session 2), because that is where the name is promoted.

**D2. Separate repository: are the 1.6 triggers met?** Two or more are needed.

| Trigger (1.6) | Measured 2026-12-01 | Met |
| --- | --- | --- |
| A third-party consumer or contributor exists | None found. A GitHub code search for `@dita-viewer/core` lists this repository only; it does not list obsidian-dita (the maintainer's own) either, so it is weak evidence. npm downloads and dependents could not be read from this environment, and GitHub's contributors API is not enabled in this session. | No (maintainer to confirm) |
| The API is tiered and near 1.0 | Not tiered yet; 65 names were added in the last minor. | No, expected to be true after session 1 and decided in session 4 |
| Core changes no longer need paired extension changes | Last 200 commits (2026-10-30 to 2026-11-30): 43 touch core and something else, 43 touch core alone, 114 touch only the rest. 50% of core-touching commits are paired, the same share as on 2026-11-26 (20 of 40). Of the last 60: 20 paired, 36 core-only. | No |
| The docs and examples need their own site | The plan (5.6, 5.7) is a GitHub Pages site built and deployed from this repository's CI, and examples that live in it. | No |

Zero or one of four. Options: stay; split now; split at 1.0. Cost of splitting now, beyond the list in 1.6: the extension's `*` workspace link becomes a version range, so a core change stops reaching the extension at its next build (the loop that has carried Phases 1 and 2), the examples and CI would be built in the new repository while the API is still moving, and half of core's commits would become two commits in two repositories. Cost of staying: examples add CI time to every push (5.7) and a core tag and an extension tag share a history. Recommendation: **stay**; measure the four triggers again in session 4 and record the numbers.

**D3. Readiness for 1.0.**

| Option | For | Against |
| --- | --- | --- |
| A. 1.0 at the end of this phase. | A clear signal; the tiering exists. | The tier will have survived no release cycle; the surface changed by 65 names in the last minor; the Oxygen parity runs have never been run by an agent; the name decision is fresh. |
| B. Stay 0.x through the phase, write the criteria, decide in session 4. | Costs nothing; the criteria get measured. | 0.x tells consumers "may change", which is accurate today. |
| C. Do not promise 1.0. | Nothing to maintain. | The brief's goal (an outside developer can rely on it) needs a promise somewhere; the policy in 5.4 gives one for the stable tier even on 0.x. |

Recommendation: **B**. Proposed criteria, each checked in session 4 and recorded as a table with its measured state:

1. The stable tier exists, is pinned by the API report, and has had at least one release (0.6.x) in which no stable name or signature changed except by addition.
2. The deprecated root aliases are removed in a release (0.7.0) with the paired obsidian-dita patch verified (5.5).
3. The README quickstarts and the three examples run in CI, and every stable name appears in an example, a snippet or obsidian-dita's imports.
4. The semver policy and a core `CHANGELOG.md` are published in the tarball.
5. `check:completeness:run` and `:real` (1.7, item 6) have been run by the maintainer once against this release; any diff is explained.
6. The synchronous I/O contract (1.6) is part of the 1.0 promise, written as such: an async host would need a new entry, not a change.
7. D1 is final, D5 is written, and the 1.6 triggers are re-measured.

**D4. Shape of the tiers.**

| Option | Note |
| --- | --- |
| A. Two tiers: stable at the entries, internal at `/internal` (and `/portable/internal`). | What the brief says. All 30 names obsidian-dita imports fit the stable tier; the editor-support helpers it uses (`collectIds`, `collectRefEntries`, `complete`, `collectMapSymbols` and friends) are real capabilities, so they are stable rather than a third tier. |
| B. Three tiers: stable, a stable-but-optional `/editor` subpath for language-service helpers, internal. | Nicer for tree shaping and docs, more subpaths to keep working in four resolution modes (`check-core-pack` has three today), and obsidian-dita would have to change imports for 17 names. |
| C. One subpath per capability (`/render`, `/analysis`, `/profiling`, ...). | Best shape for a reference, worst for a package whose consumers all import from the root today. |

Recommendation: **A**, with the engine settled the same way (5.4): `Engine` has 50 methods, 11 of them stable.

**D5. What is promised about rendered HTML.** Options: (A) nothing, as a bug fix may change it; (B) the class names and structure that `dita-content.css` and `TOKENS.md` select on are part of the stable contract, and any other change to the output is allowed in a minor release with a CHANGELOG entry "Output", never in a patch release; (C) output is frozen between majors. C would have blocked `20f5f94`, which was a correct DITA fix. Recommendation: **B**. It matches what a host actually depends on (the stylesheet, which it ships next to the HTML) and gives golden-test owners a place to look.

**D6. Tool for the generated API reference.**

| Option | Cost |
| --- | --- |
| A. TypeDoc over the entries, HTML into `docs/api` in CI, published on the GitHub Pages site (5.6). | One devDependency (not a runtime dependency, so the `sax`-only rule holds). I believe it takes several entry points and can exclude `/internal`, but I have not run it; step B3 starts with a throwaway run and falls back to option B if it cannot. |
| B. A script over the TypeScript compiler API (already a devDependency) that writes `API.md` from the built `.d.ts` and the JSDoc. | About 200 lines to own; no new dependency; the same walk feeds the API report (5.4). |
| C. No reference; the `.d.ts` and JSDoc are the reference. | Cheapest; the brief asks for a generated reference. |

Recommendation: **A**, with B as the fallback; the API report in 5.4 is a separate script either way.

### 5.4 Interfaces: tiers, entries and policy

**Entries.** One new pair, in the shape the package already has (3.5):

| Entry | Tier | Platform |
| --- | --- | --- |
| `@dita-viewer/core` | stable (plus deprecated aliases until 0.7.0) | installs the Node default runtime, as now |
| `@dita-viewer/core/portable` | stable (plus deprecated aliases until 0.7.0) | no Node |
| `@dita-viewer/core/node` | stable | Node |
| `@dita-viewer/core/internal` | internal | installs the Node default runtime |
| `@dita-viewer/core/portable/internal` | internal | no Node; pure internals, plus `asInternal(engine)` |
| `.../styles/dita-content.css`, `.../styles/TOKENS.md` | stable (the selectors and the token list) | none |

Each new entry gets `types`, `module` and `default` conditions and a `typesVersions` line, and `check-core-pack` covers it in all its resolution modes. A single `/internal` could not serve browser hosts, which is the reason the pair exists: the same reason the root and `/portable` are two entries.

**Source of truth.** `src/apiTiers.ts` lists the stable runtime names and the stable type names, ASCII-sorted like `PORTABLE_PURE`; everything else is internal. A test classifies every export of every entry, fails on a name in neither tier, and a script (5.5) derives the type list from the signatures of the stable names, so a stable function cannot expose a type outside the stable tier.

**Criteria for the stable tier.** A name is stable when all of these hold:

1. It is something a host calls or constructs (an entry point, its input and result types, its options), not a building block of one.
2. Something outside its own tests uses it: obsidian-dita, an example, or a README snippet. The extension's use alone is not evidence, because the extension is the main client of internals.
3. Its signature mentions no internal type, and it is not a cache, budget, overlay or test hook.
4. It has a one-line JSDoc summary, and a row in `COVERAGE.md` if it implements a DITA feature.

Promotion is additive and may happen in any minor release. Demotion goes through the deprecation cycle.

**First cut** (measured against the criteria; the tiering session regenerates and the maintainer reviews it). 50 root runtime names, plus 5 on the subpaths (`createEngine`, `createMemoryFileSystem`, `posixPath` on `/portable`; `nodePlatform`, `createNodeEngine` on `/node`):

- Parse and render (7): `parseDita`, `parseDitamap`, `preprocessEntities`, `renderTopicXml`, `renderMapXml`, `renderBookXml`, `renderSiteXml`.
- Keys, references and titles (15): `buildKeyMapForDocument`, `buildKeySpaceForDocument`, `getKeyDefs`, `createKeyScopeIndex`, `decodeHrefPart`, `splitRefFragment`, `collectIds`, `collectRefEntries`, `collectReferenceableFiles`, `toRelativeHref`, `IMAGE_EXT`, `offsetToLineCol`, `extractText`, `getDisplayNameInfo`, `getMapTitleText`.
- Conditional processing (8): `parseDitaval`, `isExcluded`, `isEmptyFilter`, `ditavalAction`, `ditavalFlagFor`, `profileGroups`, `profileValuesOfKeys`, `pruneExcluded`.
- Diagnostics, completion, outline (5): `collectDiagnostics`, `complete`, `collectMapSymbols`, `collectTopicSymbols`, `issueToDiagnostic`.
- Project analysis (13): `crawlMaps`, `analysisHostFromFileSystem`, `runChecks`, `optionsFromSettings`, `CHECK_IDS`, `DEFAULT_COMPLETENESS_OPTIONS`, `MESSAGE_TEMPLATES`, `formatMessage`, `findUnreferencedResources`, `findBrokenRefs`, `proposeFixes`, `computeRefEdits`, `buildReferenceGraph`.
- Read boundary (2): `setReadRoots`, `isPathInside`. Not in the brief: the HTTP example (5.7) shows that any host that serves paths needs them, so they pass criterion 1 and 2 through the example.

All 30 runtime names obsidian-dita imports are in it. 23 of the extension's 103 are. Nine of the 50 have no consumer file today (`DEFAULT_COMPLETENESS_OPTIONS`, `analysisHostFromFileSystem`, `buildKeyMapForDocument`, `buildReferenceGraph`, `findUnreferencedResources`, `isEmptyFilter`, `isPathInside`, `issueToDiagnostic`, `pruneExcluded`); 5.7 assigns each to an example or a snippet so criterion 2 holds by the end of session 3. On the engine: 11 of its 50 methods are stable (`buildKeyMapForDocument`, `buildKeySpaceForDocument`, `collectDiagnostics`, `collectReferenceableFiles`, `isPathInside`, `renderBookXml`, `renderMapXml`, `renderSiteXml`, `renderTopicXml`, `setReadRoots`, `toRelativeHref`). The other 140 root names (everything outside the list: the render tables and caches, the overlays, the resolvers, the `@class` and XML-scan helpers, the language-position helpers) are internal. The extension keeps using them, from `/internal`.

**The types.** A name used by a stable signature is stable. This is computed, not listed (5.5), and is not measured in this plan.

**Semver policy** (goes into the README and the core `CHANGELOG.md` in session 2):

- Covered: the stable names of every entry, the entry paths in the `exports` map, the stylesheet paths, the token list of `TOKENS.md`, and the rendered-HTML contract of D5.
- Not covered: `/internal` and `/portable/internal`, the layout of `dist/`, deprecated aliases (they follow the deprecation rule), names ending in `ForTesting`, the wording of English messages (`Issue.message` is a convenience; the code and arguments are the contract), and anything the API report does not list.
- While 0.x, a breaking change to a stable name is made only in a minor release and is listed under "Breaking" in the CHANGELOG; a removal or rename is preceded by a release that deprecates it. A patch release changes no stable signature and adds no required field to an input type.
- Input and result types differ. A result type may gain fields. An input type, one a host builds (a `KeySpace` literal in obsidian-dita's `completionEnv.ts`, a render input), may gain optional fields only. This is the `KeySpace.scopes` lesson.
- A deprecation is a `@deprecated` JSDoc tag and a CHANGELOG entry "Deprecated" that names the replacement. Core never logs (principle: no `console`), so a consumer that does not use TypeScript gets no warning; accepted while 0.x.
- After 1.0 the word "minor" in the lines above becomes "major", and deprecations last at least one minor release.

**API report.** `scripts/check-core-api.mjs` (part of `verify`) reads the built `.d.ts` of each entry through the TypeScript compiler API and writes one line per exported name (kind and normalized signature) to `packages/core/api/<entry>.api.txt`, committed. It fails when the committed file differs from the build; a change is a deliberate commit that a reviewer sees as a diff. The alternative, api-extractor, also gives release tags, but it takes one entry point per configuration, so it would need five of them, and the tiers here are subpaths and need no tags.

### 5.5 Mechanism: moving names without breaking a pinned consumer

The tension, stated plainly: principle 3 says existing exports keep their names, and tiering moves most of them. What resolves it is the order of operations, and the measured fact that obsidian-dita imports no internal name.

**Rule: add before you remove; remove only in a paired, announced release.** Two core releases:

1. **`core-0.6.0` adds.**
   - `/internal` and `/portable/internal` exist and hold every internal-tier name (the same functions: the modules are shared).
   - Every internal-tier name stays at the root and in `/portable`, unchanged at run time, as a deprecated alias:

     ```ts
     /** @deprecated Import from '@dita-viewer/core/internal'. */
     export const classChain = internal.classChain;
     /** @deprecated Import from '@dita-viewer/core/internal'. */
     export type XNode = internal.XNode;
     ```

     A test requires `core[name] === internal[name]` for every alias, so an alias is the same function and not a copy, and requires the tag on every alias by reading the `.d.ts`.
   - On `Engine`, the 39 non-stable methods are tagged `@deprecated` in the type; `asInternal(engine)` (from `/portable/internal`) returns the same object typed with all members. At run time nothing changes.
   - The API report is added. The extension is migrated to the internal entries in the same release (its own patch, imports only). A script, `check:no-deprecated`, fails on any use of a deprecated name in `src/`: the guard is the TypeScript compiler's own deprecation diagnostic (code 6385). I probed that on a two-file project: a call to a `@deprecated` const and use of a `@deprecated` type alias each produce 6385, and the tag survives into the emitted `.d.ts`. ESLint's `@typescript-eslint/no-deprecated` exists (8.72.2 is installed) but needs type-aware linting, which `eslint.config.js` does not enable, so the script is the cheaper guard.
2. **`core-0.7.0` removes.** The aliases leave the root and `/portable`, and the 39 members leave the `Engine` type. Gates:
   - 0.6.0 has been released (at least one release contains the deprecation).
   - The packed 0.7.0 tarball, installed into a fresh obsidian-dita `main` with only its dependency line changed, passes `npm run verify` (typecheck, tests including the goldens, build). Same method as 4.8, item 7.
   - The extension's `verify` is green and `check:no-deprecated` still passes.
   - The CHANGELOG "Breaking" lists every removed name with its `/internal` path.

**The paired obsidian-dita patch.** Because obsidian-dita imports only stable names, both bumps are the shape of its earlier ones (`a94c2d8`): `packages/obsidian-plugin/package.json` and the lockfile, any golden that a rendering change in that release forces (none from tiering), a rebuilt `main.js` and `styles.css` in the commit after, and a line in its changelog. Its sources do not change. Were a name it imports ever demoted (criterion 2 of 5.4 makes that something to avoid, not something that cannot happen), its patch would change that import specifier to `@dita-viewer/core/internal`, and that patch would be a gate of the removal release, not a follow-up.

**What this protects and what it does not.** A pinned consumer cannot break: it keeps the version it pins, and moving the pin costs one line, measured at zero source changes. A consumer that does not pin gets a full release of deprecation, visible in its editor; one that does not use TypeScript sees nothing until 0.7.0. No third-party consumer was found (D2), so the second case is a risk about the future, not a measured one.

**Probes still to run, in step A3 before the alias form is committed to:** whether `export const x = internal.x` keeps tree shaking (the existing assertion in `check-core-pack` that a bundler drops the site and book renderers, diagnostics and completion must stay green, and the 86 KB parser-only bundle must not grow), and whether an interface turned into a type alias changes how a host that `extends` it compiles. If either fails, the fallback is to re-export from the module that declares the name and tag the declaration there, with the tag removed again at 0.7.0.

### 5.6 Documentation

- **Consumer README** (`packages/core/README.md`, which is also the npm page), in this order: what it is and what it is not (the DITA-OT non-goal of 1.1, with the coverage link); install; quickstart in Node (render a map to HTML; run the completeness checks); quickstart in a browser (`/portable`, `createMemoryFileSystem`, a preloaded file set); stability and versions (the policy of 5.4 in about twenty lines); where the reference, the coverage table, the changelog and the examples are; the stylesheet and tokens. Every fenced block tagged for it is compiled against the built package and run by `check:docs` (part of `verify`); a snippet that stops working fails CI.
- **`ARCHITECTURE.md`** for maintainers: the origin table, "Changing the shared files", "Two builds", the runtime model (3.4), the layout, and the publishing steps. The first patch moves this text unchanged; wording fixes (the `--follow-tags` line, the 0.x sentence, once checked) are a second patch. `DESIGN.md` stays the design record.
- **Generated reference** (D6): JSDoc summaries on every stable name (a test fails on a stable name without one), built in CI.
- **Coverage published**: `COVERAGE.md` and the new `CHANGELOG.md` are added to `files`, so the npm page can link them relatively, and `check-core-pack` asserts they are in the tarball.
- **GitHub Pages site** (asked for by the maintainer, 2026-12-01). Content: a landing page and quickstart from the README, the generated reference (D6), and pages rendered from `COVERAGE.md`, `CHANGELOG.md`, `ARCHITECTURE.md` and the stability policy, with links to the examples' source on GitHub. It is a project page (`https://areversez.github.io/VS-Code-DITA-Viewer/`), latest version only. Workflow `docs.yml`: on every push and pull request it builds the site and runs `check:docs` and a link check over the built pages (`check:docs-site`, offline: it fails on an internal link that leads nowhere), so a broken site is caught before a release; it deploys only on a `core-*` tag, or by hand (`workflow_dispatch`), so the site describes what is on npm. It uses GitHub's own `upload-pages-artifact` and `deploy-pages` actions with `pages: write` and `id-token: write` on a `github-pages` environment, and it is a separate workflow from `release-core.yml`, so the npm trusted-publisher setup is not touched. How the Markdown becomes HTML is decided in the throwaway run of step B3: TypeDoc's project documents if the version in use supports them, otherwise a small script with one devDependency (`marked`). Two things only the maintainer can do: switch Settings, Pages, Source to "GitHub Actions" once, and accept that the URL becomes a public surface.
- Release: a documentation-only patch release (`0.6.1`), because the README is what npm shows; the first Pages deploy happens at its tag.

### 5.7 Examples and CI

Layout: `examples/node-cli`, `examples/browser-app`, `examples/http-server`, each `"private": true`, each depending on `"@dita-viewer/core": "*"` like the extension. Root `workspaces` becomes `["packages/*", "examples/*"]`; `.vscodeignore` gains `examples/**` and `check-package.cjs` asserts that the vsix has none; `lint`, `typecheck` and `check:cycles` cover `examples/`. A small sample project (a map, three topics, a keydef map, an image, a DITAVAL, one deliberately broken reference) lives once in `examples/sample/` and is not a copy of `test-dita-file/` (about 600 files). The examples use the workspace link, which goes through the package's `exports` map and `dist/` as an installed copy does; what it cannot show is the `files` list, which `check-core-pack` already covers in its own job.

| Example | What it is | CI check | Stable names it is there to cover (together they cover the nine with no consumer today) |
| --- | --- | --- | --- |
| `node-cli` | `render <map> --out dir`, `check <map> [--ditaval f]`, `unreferenced <folder>`, on the Node platform | builds, runs on the sample, compares the HTML and the diagnostics with a committed expectation | `analysisHostFromFileSystem`, `crawlMaps`, `runChecks`, `issueToDiagnostic`, `DEFAULT_COMPLETENESS_OPTIONS`, `findUnreferencedResources`, `buildReferenceGraph`, `pruneExcluded`, `isEmptyFilter` |
| `browser-app` | a page on `/portable` that reads a folder the user picks (`<input webkitdirectory>`) into `createMemoryFileSystem` and renders a map with the stylesheet | bundled with esbuild (a devDependency already) with no Node built-ins, loaded in Chromium through Playwright, the sample loaded through the app's loader function, asserted: the heading is in the DOM, no console error, no request for a Node module | `createEngine`, `createMemoryFileSystem`, `posixPath` |
| `http-server` | `node:http` only, about a hundred lines: `/` lists maps, `/topic?path=` renders, `/check?map=` returns the diagnostics as JSON, `/dita-content.css` serves the stylesheet; every path goes through `setReadRoots` and `isPathInside` | started on an ephemeral port, three requests, a path-traversal request must be refused (this one is a kill test: it fails if the read roots are not set) | `setReadRoots`, `isPathInside`, `buildKeyMapForDocument` |

Then a test (`check:stable-evidence`) that fails when a stable name appears in no example, no README snippet and no obsidian-dita import list (the committed list of 5.9, item 1).

CI: one new job `examples` on `ubuntu-latest`, Node 22, which runs `npm ci`, `npm run build`, builds the three, runs them, and (for `browser-app`) installs Chromium with the cache pattern of the `visual` job. The examples are not part of the Windows and macOS matrix, because their subject is the API, not the path flavour; the core's own tests cover that. `release-core.yml` does not run them (it publishes the package, and `npm ci` there installs the examples' dependencies, which are none beyond the workspace).

Untested by this plan, to be said plainly in the examples' own README: the real folder picker of the browser example (Playwright drives its loader, not the operating system dialog), and any browser other than Chromium.

obsidian-dita stays the reference integration, linked from the README; no copy of it goes into `examples/`.

### 5.8 Patch sequence

Four sessions, in this order, each with its own patches. One step is one patch; moves never share a patch with behaviour changes; every commit compiles; the gates of the working agreements apply to each.

**Session 1: tiering** (releases `core-0.6.0`; `0.7.0` is session 4).

1. `scripts/list-core-imports.cjs`: prints, for the extension and a given obsidian-dita checkout, the names imported (runtime and type) by file kind. Appendix A points to it. No core change. Tested on four import shapes (single-line, multi-line, `import type`, a `type` specifier); the old Appendix A pattern misses the last three, which is why it printed 76 where the script finds 139.
2. API report: `scripts/check-core-api.mjs` and the committed `api/*.api.txt` for today's root, `/portable` and `/node`, wired into `verify`. It is a pin: the patch says so, and shows a mutation (removing an export, changing a parameter type) that fails it.
3. `src/apiTiers.ts`, `src/internal.ts`, `src/portableInternal.ts`, the `exports` and `typesVersions` entries and the `check-core-pack` modes. The root is unchanged. Tests: the classification (every export in a tier), the stable list contains the 30 obsidian-dita names (from a list committed with the obsidian-dita commit it was measured at), the stable types are closed under signatures. The probes of 5.5 run first.
4. The deprecated aliases and the `Engine` tags, the CHANGELOG file with "Deprecated", the README section on stability. Test: identity of each alias, the tag on each.
5. The extension moves to `/internal` (import specifiers only, no other edit) and `check:no-deprecated` goes into `verify`. `check:completeness` hash identical; the extension's bundle size measured before and after and reported.
6. Release commit for `core-0.6.0` (version, lockfile, "measured at" mentions, API changes in the body). Mine to prepare, the maintainer's to tag.

**Session 2: documentation** (release `0.6.1`).

1. `ARCHITECTURE.md`: the provenance and maintainer text moved from the README, unchanged.
2. README rewritten; `check:docs` first (it must fail on a broken snippet; shown by mutation).
3. JSDoc on every stable name with its test, then the reference build (D6) and its CI step.
4. `COVERAGE.md` and `CHANGELOG.md` in the tarball, the `check-core-pack` assertion, the wording fixes in 5.6 once checked.
5. The Pages site: the build script, `check:docs-site` (first; it must fail on a broken link, shown by mutation), then `docs.yml`.
6. Release commit `0.6.1`.

**Session 3: examples and CI** (no release; the examples are not published).

1. Workspaces, `.vscodeignore`, `check-package` assertion, lint and typecheck coverage, the sample project, with no example yet.
2. `node-cli` with its CI job and expectation files.
3. `http-server`, with its traversal kill test.
4. `browser-app` with the Playwright check.
5. `check:stable-evidence`; README links to the examples.

**Session 4: 1.0 readiness.**

1. `core-0.7.0`: the removal, with the gates of 5.5 and the paired obsidian-dita patch prepared and verified through the tarball.
2. The readiness table (D3's criteria, each with its measured state) and the re-measured 1.6 triggers, written into this section.
3. The go or no-go. If go: the `1.0.0` release commit. If no go: the list of what is missing and which session closes it.

### 5.9 Acceptance tests and exit criteria

Phase 3 is done when all of these hold:

1. **The tier is real.** `apiTiers.ts` is the one list; a test fails on an export in neither tier; each alias is identical to its internal export and tagged; the stable list contains every name obsidian-dita imports, from a committed list that records the commit and date it was measured at (the sandbox cannot clone at test time); the API report is committed and `verify` fails on a difference.
2. **No pinned consumer breaks.** For each of `0.6.0` and `0.7.0`, the packed tarball in a fresh obsidian-dita `main` passes its `verify` with no source change; the extension's `verify` is green with `check:no-deprecated`; `check:completeness` hashes the same as the baseline at every step.
3. **Bundle.** `check-core-pack` and `check-core-portable` are green with the new entries in all resolution modes, the tree-shaking assertions unchanged, and the parser-only bundle has not grown beyond what the report says.
4. **Docs.** The README snippets run in `check:docs`; the reference builds in CI and has an entry for every stable name; `COVERAGE.md` and `CHANGELOG.md` are in the tarball; the Pages site builds on every push, passes its link check, and is deployed from the `0.6.1` tag.
5. **Examples.** The three run in CI with the checks of 5.7; renaming a stable name they use turns CI red (shown once, by mutation); `check:stable-evidence` is green.
6. **Policy.** The semver policy and the D5 statement are in the README and the CHANGELOG; the 1.0 criteria are a table with measured states.
7. **Decisions recorded**: D1 to D6 with the maintainer's answers in 1.6, the 1.6 triggers re-measured, the 1.0 go or no-go.
8. **Released**: `0.6.0`, `0.6.1`, `0.7.0`, and `1.0.0` only if D3's go.

### 5.10 Risks and open questions

- **Tree shaking.** A `const` alias may stop a bundler from dropping unused modules. Mitigation: the probe and the existing assertions (5.5); the fallback form is named.
- **Aliases of types.** An interface becomes a type alias at the root. A host that merges or extends it may notice; probed in A3.
- **No runtime warning.** JavaScript-only consumers learn of a deprecation from the CHANGELOG only. Accepted while 0.x; nothing measured says such a consumer exists.
- **The stable tier is a first cut.** The maintainer reviews the list in session 1; promotion is additive. A name that the examples and snippets end up not using is a finding: either add the snippet or demote it (a deprecation cycle, because it will have shipped in 0.6.0).
- **The extension is the heavy internal user.** 80 of its 103 names move to `/internal`. The migration is an import change only and has its own patch; the bundle size and the completeness hash are the checks.
- **Engine members.** Narrowing the `Engine` type in 0.7.0 is a type-only break. If hosts of the portable entry exist that were not found, they are the people this affects; none was found.
- **Doc rot.** Snippets are run, the reference is generated, and the examples are built; what is still hand-written (ARCHITECTURE, the policy) can drift. The API report diff is the prompt to update it.
- **Pages.** The build and the links can be tested here; the deploy cannot, so the first real deploy is at the `0.6.1` tag, and a failure there is fixed by a workflow patch and a manual `workflow_dispatch`, not by a release. The repository setting is the maintainer's. A published site is a promise to keep the URL alive; the tag-only deploy keeps it from showing unreleased behaviour.
- **CI cost.** The `examples` job adds a Chromium install and three builds to every push. It runs in parallel with the others and is not in the three-operating-system matrix.
- **Monorepo side effects.** `examples/*` in the workspaces changes the lockfile and the install of every job; the vsix must not contain them (asserted); `release-core.yml` installs them without running them.
- **`dist/` layout.** `scripts/extract-dita-class.cjs` reads `dist/parser/*.js` and `dist/render/*.js` by path. If the tiering moves a module, `check:dita-class` catches it; the first tiering patch that moves files must say so.
- **Writing for a consumer who is not there.** There is no known third-party user, so the quickstart and the examples are tested by their own CI and by the maintainer, not by an outsider. A reader who follows the README cold, before the `0.6.1` release, would be the first real test; that has no automated substitute.

Decisions taken on the maintainer's delegation (2026-12-01):

1. **`unreferencedResourcesUi.ts` stays as it is.** The one-shot `findUnreferencedResources` has no progress, cancellation or incremental add, which the command needs, so assembling the search from its parts is a reason and not drift. The stable name gets its evidence from `node-cli` (5.7). If the function later gains an optional progress and cancellation option (an addition to an input type, allowed by 5.4), switching the extension is a feature step of its own, outside Phase 3.
2. **The removal release (0.7.0) is in session 4**, after `0.6.0` (deprecation) and `0.6.1` (docs), so that at least one release carries the deprecation, and the README, the reference and the examples are written against the final surface.
3. **A GitHub Pages site is in**, in session 2 (5.6).

Still open: D1 to D6 (5.3), all with a recommendation. A reply of "accept" takes the recommendations; any D answered differently changes only the paragraphs named there.

### 5.11 Session 1 as built

Status: session 1 implemented (steps 1 to 6). Steps 1 to 5 are on origin/dev (up to `9a0b489`); step 6, the release commit of `core-0.6.0`, is built on it. The tag is the maintainer's.

**Step 1: `scripts/list-core-imports.cjs`.**

- Reads single- and multi-line imports, `import type`, `type` specifiers, `export ... from`, `import * as`, `require()`, `import()` and a side-effect import of a subpath; groups names by specifier; tells source from tests; with `--dist` splits the root names into runtime exports and the rest from core's built entry.
- Test: `src/test/editor/listCoreImports.test.ts` (9 cases, run by `npm test`). It had nothing to run against before (the script did not exist). Mutation: taking multi-line handling out of the script fails 2 of the 9 cases.
- Measured with it on 2026-12-01 (`933175b`): the extension's source imports 103 runtime and 35 type-only root names, plus `nodePlatform` from `/node`; with its tests 117 runtime and 36 type-only. obsidian-dita (`aa5907a`) imports 30 runtime and 12 type-only root names, source and tests alike. These agree with 5.2 except for one correction: draft 1 said 36 type-only for the extension, which counted `nodePlatform` as a type.
- **The script skips its own test file** (`src/test/editor/listCoreImports.test.ts`, by path suffix, wherever the tree is scanned; `--exclude <suffix>` adds more), and drops a name that is not an identifier. Without the skip, re-measuring at HEAD read the fixture imports written inside that file's string literals and printed 118/45 instead of 117/36; with it, `node scripts/list-core-imports.cjs src --dist packages/core/dist` at HEAD reproduces 103/35 and 117/36 with nothing deleted by hand. Step 3's tiering classifies from a re-measurement, so this is the command to re-run.
- Deviation from 5.8: none. Appendix A now points to the script, and 5.2 carries the correction.

**Step 2: the API report pin.**

- `scripts/check-core-api.mjs` reads the built `.d.ts` of every entry that `packages/core/package.json` "exports" gives a `types` file (today `.`, `./portable`, `./node`; a new entry is picked up without a script change) through the TypeScript compiler API, and writes `packages/core/api/<entry>.api.txt`, committed: one `name | kind | declaration` line per export, sorted, with comments and layout removed. `npm run check:core-api` (it builds core first) compares and fails on any difference; `-- --write` rewrites after a deliberate change. It is in `verify` after `check:core-portable`, and in the CI `test` job after `check:cycles`.
- **It is a pin.** It records the shape of the surface, nothing about behaviour. A mutation fails it as intended: adding an optional parameter to `offsetToLineCol` in core fails it for `.` and `./portable` with a `-`/`+` pair of lines; deleting `export { IMAGE_EXT }` from `portable.ts` fails it for `./portable`. The tests (`src/test/editor/checkCoreApi.test.ts`, 10 cases) run it on small fixtures; with the script moved away 9 of the 10 fail (the tenth, an unresolvable export must exit non-zero, passes vacuously and also asserts the message).
- Measured on `d0770e1`: `.` has 297 names, 190 runtime and 107 type-only; `./portable` has 304 names, 142 runtime and 162 type-only; `./node` has 2, both runtime. These are the numbers of 5.2, which the script reproduces independently.
- **Deviations from 5.4, both additions.** (1) A value that an entry exports only as a type (`export type *` on `/portable`) is marked `[type-only export]` and is not counted as runtime. A first version counted the 51 root names that `/portable` re-exports through `export type *` as runtime (193 instead of 142), and the pin would not have seen one of them losing its runtime export; fixed in the same patch. (2) A second block, `## reachable, not exported`, lists the types a signature mentions that the entry does not export (26 for `.`, 28 for `./portable`, 9 for `./node`), with their declarations, so a change inside one of them is a diff too. Without it a field added to such a type would pass.
- **What the pin does not see.** `export declare const f: typeof internal.f` records `typeof internal.f`, not the signature behind it; step 4's deprecated aliases will be written so that this does not hide a change (or the report gets the resolved type, decided there). Anything outside the `.d.ts`: run-time behaviour, the rendered HTML, `dist/` layout.
- The header of each report records the TypeScript version it was generated with (today 5.9.3). The declaration text depends on how that version prints `.d.ts` files, so after a TypeScript upgrade the check can fail with only the version line changed; that failure is reported as `differs only in the TypeScript version line (...) no declaration changed`, and `npm run check:core-api -- --write` is the mechanical regeneration — the version line in the diff is the audit trail that no declaration moved.
- Run on Windows on 2026-12-01: `node scripts/check-core-api.mjs` passes (3 entries match; the paths in a report are forward slashes and a CRLF checkout is accepted, both now confirmed on Windows, not only by the unit test on Linux). The CI workflow step itself is still unrun.
- The tarball does not contain `api/` (`files` is unchanged).

**Step 3: the tier entries.**

*Probes first (5.5), both passed.*

- **Alias form and tree shaking.** I rebuilt a scratch copy of `dist-esm` whose `api.js` exports the 51 stable names directly and the other 139 as `export const x = internal.x`, and bundled it with esbuild the way `check-core-pack` does. A parser-only bundle went from 87,068 to 86,118 bytes, and the site renderer and the diagnostics are still dropped; an import of `renderTopicXml` and `collectDiagnostics` went from 218,660 to 217,010 bytes. esbuild is the only bundler installed here, so rollup and webpack are untested; the 5.5 fallback (re-export from the declaring module and tag it there) stays available if one of them keeps the aliases.
- **Interface to type alias.** `export type Box<T> = internal.Box<T>` in place of the interface compiles for `interface X extends Box<string>`, `class C implements Plain`, generic use and object literals. Only reopening an interface by declaration merging stops working. The extension has no such use (none of the 35 core types its source imports is extended, implemented or merged in `src/`, and it has no `declare module` for the package); obsidian-dita's `PluginCompletionEnv extends CompletionEnv` is an `extends`, which works.

*What was built.*

- `src/apiTiers.ts`: `STABLE_RUNTIME` (51 names), `STABLE_SUBPATH` (`/portable`: `createEngine`, `createMemoryFileSystem`, `posixPath`; `/node`: `createNodeEngine`, `nodePlatform`) and `STABLE_TYPES` (101), ASCII-sorted.
- `src/internal.ts` and `src/portableInternal.ts`: every other export, re-exported from the module that declares it (generated once from `api.ts` and `portable.ts`, kept by hand). The root is unchanged: `api/index.api.txt`, `api/portable.api.txt` and `api/node.api.txt` have no diff, which is the check that nothing moved. New reports `api/internal.api.txt` (149 names: 139 runtime, 10 type-only) and `api/portable-internal.api.txt` (109: 99 runtime, 10 type-only).
- Two moves with no behaviour change, in a commit of their own before the entries, so that step 4 does not create an import cycle: `HOST_TOKENS` into `src/hostTokens.ts`, and the Node default-runtime install into `src/nodeDefault.ts`, which `index.ts` and `internal.ts` both import. A second install would replace the default runtime and drop the source overlays and caches the first one holds; the test below fails if the install is written inline in `internal.ts`.
- `package.json`: `./internal` and `./portable/internal` in `exports` (`types`, `module`, `default`) and in `typesVersions`.
- `scripts/check-core-tiers.mjs` (`npm run check:core-tiers`, in `verify` and the CI `test` job): classifies every export of `.` and `./portable` as stable or as exported by the internal twin, fails on a name in neither or both, follows the root's stable run-time names through interfaces, aliases, `typeof` queries and heritage clauses and fails when one reaches an internal name, fails on a stable type that no stable signature mentions, and checks the 30 names obsidian-dita imports (`test/fixtures/obsidian-dita-imports.json`, measured with the step 1 script on `aa5907a`) plus its 12 types. It reuses the TypeScript walk of `check-core-api.mjs`, whose `kindOf`, `referencedDeclarations` and `valuePaths` are now exported.
- Tests: `test/apiTiers.test.ts` (8 cases: lists sorted, every root run-time export in exactly one tier, the internal entry is the root minus the stable names and each is the same function, the portable and node entries, the 30 names, one default runtime) and `src/test/editor/checkCoreTiers.test.ts` (13 cases on fixture packages).
- `check-core-pack` and `check:core-portable` cover the new entries: tarball files, a CommonJS and an ES module consumer, `/internal` sharing the root's runtime (`setReadRoots` on the root is seen by `isReadAllowed` from `/internal`), a browser bundle of `/portable/internal` with no Node built-in and no Node globals, and TypeScript resolution under node16 and node10 (the latter only through `typesVersions`).

*Measured.* The root's 190 run-time names are 51 stable and 139 internal; its 107 type-only names are 97 stable and 10 internal. `/portable` has 304 names (142 run-time); its internal twin 109. `check-core-pack` still reports 86 KB for a parser-only bundle. `check:completeness` output is byte-identical (`8d7b74f7...`).

*Mutations shown to fail.* A new export added to `api.ts` and listed nowhere fails `apiTiers.test.ts` (2 cases) and `check-core-tiers`; the install written inline in `internal.ts` fails the one-runtime case; making the walk ignore heritage clauses fails the heritage case; an `import 'fs'` in `portableInternal.ts` fails `check:core-portable`; deleting the `typesVersions` line of `portable/internal` fails the node10 consumer in `check-core-pack`.

*Deviations from 5.4 and 5.8.*

1. **51 stable run-time names, not 50.** `ISSUE_CATEGORIES` is in: a stable type, `IssueCategory`, is `(typeof ISSUE_CATEGORIES)[number]`, so a host that names the type must be able to name the constant. This is what "closed under signatures" costs, and it is why the closure is computed. The other 50 are the first cut of 5.4 unchanged; `CHECK_IDS`, `DEFAULT_COMPLETENESS_OPTIONS` and `MESSAGE_TEMPLATES` were already in it.
2. **The type list comes from symbols, not names.** My first list matched identifiers in the API report and was wrong for `MapEntry`: the crawl's `MapEntry` is exported as `CrawlMapEntry`, and the root's `MapEntry` is the map renderer's, which no stable signature mentions. `CrawlMapEntry` is stable (`CrawlResult` has it); `MapEntry` is internal.
3. **Criterion 2 of 5.4 is not met by every stable name yet.** Nine of the 50 have no consumer outside their own tests today (5.4 lists them) and `ISSUE_CATEGORIES` has none either; session 3 assigns each to an example or a snippet and its `check:stable-evidence` enforces it. Until then the list is the first cut, not a verified one.

*What the check does not see.* The members of `Engine` and `EngineFunctions` (an engine has all 50 methods, 39 of them not stable): step 4 tags those in the type. Run-time behaviour, and anything outside the `.d.ts`. Nothing consumes the internal entries yet: the extension still imports from the root, and the root still exports everything, so a pinned consumer is untouched by this patch.

**Step 4: the deprecated aliases, the engine tags, the CHANGELOG and the stability section.**

- **Aliases.** In `api.ts` every name that is not stable is now `/** @deprecated Import from '@dita-viewer/core/internal'. It leaves this entry in 0.7.0. */ export const x = internal.x;` (139 run-time names) or `export type X = internal.X;` (10 types), generated from the old `export { ... } from` lines, which keep only the stable names. `portable.ts` does the same for its 99 pure internal names against `portableInternal` (its types come through `export type * from './api'`). The root keeps exactly the names it had: 297 (190 run-time, 107 type-only), and `/portable` 304. The emitted declaration is `export declare const classChain: typeof internal.classChain` with the tag; I checked that the tag survives into `dist/api.d.ts`.
- **The pin and `typeof`.** The step 2 note left open whether `typeof internal.f` hides a signature change. It does not need a change to the report script: the target declaration is a reachable declaration of the alias, so it is listed in the root report's "reachable, not exported" block (26 entries became 156). Changing `classChain` to take an optional second parameter fails the root, `/portable`, `/internal` and `/portable/internal` reports, each with a `-`/`+` pair. A deprecated alias and its target move together, which is the point.
- **`internalNames.ts`** (a commit of its own before the aliases). The list of internal re-exports that step 3 put in `internal.ts` moved to `src/internalNames.ts`, and `internal.ts` is `import './nodeDefault'; export * from './internalNames';`. My first version had `api.ts` import `internal.ts`, which installs the Node platform; `engine.ts` reads `api.ts`, so the portable entry reached `fs` and `path`, and `check:core-portable` and `check-core-pack` failed ("Could not resolve fs") before anything shipped. The names, the reports and the two entries are unchanged by the split.
- **Engine.** `EngineFunctions` is the 11 stable methods (a mapped type) intersected with `DeprecatedEngineFunctions`, an interface of the 39 others written out with a `@deprecated` tag each, because a mapped type cannot carry a tag per member. `InternalEngine` has all 50, none tagged; `asInternal(engine)` returns the same object typed as it (a cast, no run-time change) and is exported with `InternalEngine` from `/portable/internal` only. A test fails if a member is missing from the interface or is stable.
- **`CHANGELOG.md`** (new, not yet in the tarball: session 2) has "0.6.0 (unreleased)" with Added and Deprecated; the Deprecated list names all 149 names, and a test requires it to equal the set of tagged root exports. **README**: a "Stability and versions" section (the policy of 5.4 in a short list, which session 2's README rewrite keeps) and the two entries in "Entry points".
- **Tests** (`test/deprecations.test.ts`, 6 cases; `apiTiers.test.ts` adjusted for `asInternal`): every root and `/portable` export is tagged exactly when it is not stable; the internal entries tag nothing; `Engine` has 50 methods plus `platform` and 39 tags; `InternalEngine` none; the CHANGELOG list equals the tagged set. `check-core-pack` also calls `asInternal` from a CommonJS consumer and type-checks it under node16 and node10.
- **Mutations shown to fail:** removing the tag from one root alias (2 tests); from one engine member (1); a name dropped from the CHANGELOG (1); a `@deprecated` tag on the stable `parseDita` (3); and the Node leak above (the two portable checks).
- **Measured.** The identity of each alias is `apiTiers.test.ts` (`internal[n] === root[n]` for the 139). `check-core-pack` still reports 86 KB for the parser-only bundle. The extension's `dist/extension.js` went from 679,311 to 679,813 bytes (+502) with this patch alone; step 5 measures again. `check:completeness` output is byte-identical (`8d7b74f7...`).
- **Not done here:** nothing imports the internal entries yet (step 5), and no guard stops a new use of a deprecated name (`check:no-deprecated`, step 5).

**Step 5: the extension moves to the internal entries, and `check:no-deprecated`.**

- **Migration.** 48 files of `src/` (tests included) changed, 57 import or re-export statements, 152 names. Each name that is not stable now comes from `@dita-viewer/core/internal`; a statement that mixed stable and internal names is split in two, the stable names staying where they were. Specifiers only: no name, no call and no other line changed. It was done with a one-off script over the TypeScript AST (not committed) that reads `STABLE_RUNTIME` and `STABLE_TYPES` from the built `apiTiers.js`; `npm run typecheck` is green. Forms not touched on purpose: `import('@dita-viewer/core').DitaNode` (stable) and the import lines that sit inside string fixtures of `checkAnalysisOwnership.test.ts`. The imports of `/portable` and `/node` were already stable names.
- **`scripts/check-no-deprecated.mjs`** (`npm run check:no-deprecated`, after `check:core-tiers` in `verify` and in the CI `test` job; it builds core first). It reads the compiler's deprecation diagnostic (6385, a suggestion diagnostic that `tsc` does not print) through the language service for every file of `tsconfig.json`, and keeps those whose declaration is in `packages/core`. A deprecation of `vscode` or of another library is counted and ignored: that is a different question and would make this gate fail for reasons that are not core's. Before the migration it reports 630 uses (names and positions listed); after it, none.
- **Tests** (`src/test/editor/checkNoDeprecated.test.ts`, 5 cases on a fixture project): a deprecated call fails with file, line and column; a deprecated type used only in a type position fails; the stable names and the same names from the internal twin pass; a deprecation outside core is ignored and counted; test files are read. With the script moved away 4 of the 5 fail (a first version of the fifth asserted only the exit status and passed vacuously there; it now asserts the position).
- **Mutation on the real tree.** Putting `comparablePath` in `src/hostPath.ts` back on the root entry fails the check with the two positions and the name.
- **Measured.** `dist/extension.js` went from 679,813 to 679,311 bytes (-502) with this patch: step 4's +502 (the aliases kept in the bundle) is gone and the size is the one from before step 4, as the extension no longer touches an alias. `check:completeness` output is byte-identical (`8d7b74f7...`).
- **Not covered.** The extension was not started in VS Code; its end-to-end suite is in `npm test` (see the verify run in the commit message) but a bundler resolving `@dita-viewer/core/internal` in a packaged vsix is exercised only by `npm run build` here. `src/test-visual` and the e2e project are typechecked by `verify`, not run.
- **Next.** Step 6: the release commit for `core-0.6.0` (version in `packages/core/package.json` and the lockfile, the "measured at" mentions, the commit body listing the API changes). Releases are the maintainer's.

**Step 6: the release commit of `core-0.6.0`.**

- Version `0.6.0` in `packages/core/package.json` and in the lockfile's `packages/core` entry; the CHANGELOG heading dated 2026-12-02; COVERAGE.md "Measured at core 0.6.0" (no row changed: the release adds no feature). The "measured at" lines of this section and of 4 stay at the commits they were measured at.
- **What a consumer sees.** Nothing breaks: the root keeps 297 names and `/portable` 304; 149 of the root's are tagged `@deprecated`; the two internal entries and `asInternal` are new. The commit body lists them.
- **Checked as the release workflow does** (`typecheck:core`, `test:core`, `check:core-pack`) and with the rest of `verify`, `check:core-portable`, `check:cycles`, `check:analysis-ownership`, `check:l10n`; `check:completeness` hashes the same as at the start of the session (`8d7b74f7...`).
- **A pinned consumer.** obsidian-dita `main` (`aa5907a`, core 0.5.0 pinned) with the packed `0.6.0` tarball installed over it and no source change: `tsc --noEmit` is clean, its 510 tests pass. Rebuilding its bundle gives `styles.css` byte for byte, and a `main.js` of the same size (318,633 bytes) with other minifier names, so a pin bump there needs the rebuilt `main.js` committed with it, as at 0.5.0.
- **Left to the maintainer:** tag `core-0.6.0` on the release commit and push the tag by name. The publish needs the trusted publisher of `release-core.yml`, which this environment cannot see.
- **Next.** Session 2 (documentation, with the Pages site) after `0.6.0` is on npm; the 0.6.1 release closes it.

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

# consumers (from the repository root). This one-liner reads single-line imports only: on 2026-12-01 it prints 76 for the extension,
# where multi-line imports, `import type` and `type` specifiers bring the count to 139 (5.2). Use the script instead:
#   node scripts/list-core-imports.cjs src --dist packages/core/dist
#   node scripts/list-core-imports.cjs <obsidian-dita checkout>/packages/obsidian-plugin --dist packages/core/dist
grep -rhoE "import (type )?\{[^}]*\} from '@dita-viewer/core'" src | tr ',' '\n' | sort -u | wc -l

# how often core and extension change together (last 200 commits)
git log -200 --name-only --format=%h
```

Facts on 2026-11-26 at `e739149`: 14 `fs` calls in 6 files (7 files import `fs`); 13 files import `path`; about 95 path call sites; 125 runtime exports; the extension imports about 48 distinct names from core; obsidian-dita (pinned to 0.2.3) imports 29 names (18 values, 11 types): `buildKeyMapForDocument`, `collectDiagnostics`, `collectIds`, `collectRefEntries`, `complete`, `decodeHrefPart`, `ditavalAction`, `getKeyDefs`, `isExcluded`, `offsetToLineCol`, `parseDitaval`, `profileGroups`, `profileValuesOfKeys`, `renderBookXml`, `renderMapXml`, `renderSiteXml`, `renderTopicXml`, `splitRefFragment`, plus the types `CompletionEnv`, `DitaDiagnostic`, `DitaNode`, `Ditaval`, `DocSymbolSpec`, `ProfileFilter`, `ProfileGroup`, `RoleLabelFormatter`, `SiteNavEntry`, `Suggestion`, `SuggestionKind`. Those 29 names are the minimum compatibility surface for step-by-step verification.

Facts on 2026-12-01 at `933175b` (core 0.5.0): 190 runtime exports at the root plus 107 type-only (297), 142 at `/portable`, 2 at `/node`; `Engine` has 50 methods; the extension imports 139 distinct names from core (103 runtime and 35 type-only from the root, `nodePlatform` from `/node`) in 69 files; obsidian-dita (`main` = `aa5907a`, pinned to core 0.5.0) imports 30 runtime and 12 type names from the root plus the stylesheet; of the 190 runtime names, 15 are used by both consumers' source, 15 by obsidian-dita only, 88 by the extension's source only, 11 by tests only and 61 by no file of either; 43 of the last 200 commits touch core and something else, 43 core alone (window 2026-10-30 to 2026-11-30). `check:completeness` hashes `8d7b74f761f0bc4441f80852aaa8c798`.

### 5.12 Session 2 as built

Status: session 2 implemented (steps 1 to 6), release `0.6.1`; built on origin/dev `8c751d5`. The tag is the maintainer's, and so is Settings > Pages > Source = "GitHub Actions".

- **Steps 1, 2.** `ARCHITECTURE.md` holds the moved text. `scripts/check-docs.mjs` compiles (tsc, strict) and runs the `ts run` blocks of the README against the built package, compiles the `ts check` ones, and fails a block with no tag. Part of `verify` and CI.
- **Step 3.** 93 stable names were without a summary; `scripts/check-core-jsdoc.mjs` fails for any. `scripts/build-core-reference.mjs` builds the reference of the stable names only, from three generated entry modules, with TypeDoc 0.28.20; its `brace-expansion` needed a scoped override beside the project-wide one.
- **Step 4.** `COVERAGE.md` and `CHANGELOG.md` are in `files`; `check:core-pack` asserts them. The `--follow-tags` line was wrong for a lightweight tag and is corrected; the "until the host-token and selector gaps are closed" sentence now says 0.x until the session-4 review.
- **Step 5.** The site (README as home, the documents beside the reference) and `scripts/check-docs-site.mjs`; `docs.yml` builds it on pushes to `main` and on pull requests. It first deployed on every push to `main`, against 5.6 and 5.9; after review it deploys only on a `core-*` tag or by hand, and the `github-pages` environment needs a `core-*` tag rule (its default allows the default branch only).
- **Open for the maintainer (not changed here).** `typedoc --validation.notExported` finds 21 types that stable signatures mention but that are not in the stable tier (`SourceFile` and `FileIndex` in `findBrokenRefs`/`proposeFixes`, `RenderContext`, `TopicRenderInput` and others through `Engine`). Either they join the stable tier or the signatures change; that is a tier decision for session 4 at the latest. The build runs with that validation off.
- **Resolved after review.** The 21 split into ten types that non-deprecated stable signatures mention (now stable, CHANGELOG "Unreleased") and the rest, which are reached only through the `Engine` members tagged `@deprecated` (and the two helper interfaces `EngineFunctions` is built from). The reference build now runs with `validation.notExported` on and lists those exceptions in `INTENTIONALLY_NOT_EXPORTED`, to be deleted in 0.7.0 with the members.
- **`SourceFile` / `FileIndex` before 1.0.** `SourceFile` (`{ path, text }`) is the least a caller can hand `findBrokenRefs`, so it stays. `FileIndex` leaks a `Map` keyed by lower-cased name, but the stable surface never asks a caller to look inside it: they build it with `buildFileIndex` and pass it on. So its shape is left free to change behind that function, and `buildFileIndex` is now stable, because without it `proposeFixes` was not callable from the stable API alone.

### 5.13 Session 3 as built

Session 3 is implemented: steps 1 (workspaces and the sample project), 2 (`node-cli`), 3 (`http-server`), 4 (`browser-app`) and 5 (`check:stable-evidence`, README links).

- **Step 1.** Root `workspaces` is `["packages/*", "examples/*"]`; a directory without a `package.json` (`examples/sample/`) is not a workspace, so the lockfile is unchanged until the first example arrives. `.vscodeignore` has `examples/**`, and `check-package.cjs` lists `extension/examples/` as forbidden (shown by mutation: without the `.vscodeignore` line the check reports it). `check:cycles` walks `examples/` when it exists; `lint` covers `examples/**/*.ts`.
- **`typecheck:examples`** (`scripts/typecheck-examples.cjs`, in `verify` and the `test` job of CI) runs `tsc --noEmit -p` on each example and fails on an example that is not private, does not depend on `"@dita-viewer/core": "*"`, has no `tsconfig.json`, or is a directory without a `package.json` (other than `sample`). It does not use TypeScript project references: with none declared, `tsc -b` fails with TS18002 ("files list is empty"), and with zero examples that is the state today.
- **Lint.** `npm run lint` passes `--no-error-on-unmatched-pattern` because `examples/` holds no `.ts` file yet (ESLint 9 errors on a pattern that matches nothing). The flag also silenced a typo in the other patterns; step 2 removed it once `node-cli` existed.
- **The sample** (`examples/sample/`: `guide.ditamap`, `keys.ditamap` with one `keydef`, `intro.dita`, `install.dita`, `usage.dita`, `images/overview.png`, `sample.ditaval`) has the elements of 5.7. Its one deliberate break is `install.dita` pointing at `troubleshooting.dita`, which does not exist. Measured with `crawlMaps` and `runChecks` and `DEFAULT_COMPLETENESS_OPTIONS`: two issues, both from that reference, `missing-reference` (error) and `unreferenced-link` (warning). `usage.dita` carries one paragraph for `audience="admin"` (excluded by the DITAVAL) and one for `platform="linux"` (flagged). The `node-cli` expectation files of step 2 pin these.
- **Step 2.** `examples/node-cli` (`render`, `check`, `unreferenced`, and a fourth command `graph`, which 5.7 did not list: `buildReferenceGraph` has no other natural place). It imports only stable names, from the root and `/node`. Each run is compared with `expected/` by `verify.mjs` (`--update` rewrites it): `check` with and without a DITAVAL, `unreferenced` (one file, `sample.ditaval`, of seven), `graph`, and the rendered page with the sample's absolute path replaced by `<sample>`. `scripts/run-examples.cjs` (`npm run test:examples`) builds every example and runs its `verify`, and fails on an example with no `verify` script; CI runs it in a new `examples` job on `ubuntu-latest`, Node 22. It is not part of `verify`, because `browser-app` will need Chromium. `lint` no longer passes `--no-error-on-unmatched-pattern`. Shown by mutation: renaming `isEmptyFilter` in an import fails `npm run build` (TS2305), and turning off `reportUnreferencedLinks` fails `verify` at `check.json`.
- **Step 3.** `examples/http-server` (`node:http` only, `src/server.ts`; `examples/http-server/README.md` has the routes). The five routes are `/`, `/topic`, `/check`, `/dita-content.css` and a fifth, `/file`, that 5.7 did not list: without it the rendered page shows broken images. It goes through the same guard as the others and serves image files only (`IMAGE_EXT`). `/check` uses `collectDiagnostics` on the map and on every topic `crawlMaps` reaches, filtered by `isPathInside`, so it shows what an editor underlines; the completeness report stays with `node-cli`.
- **The traversal kill test** (`verify.mjs`) copies the sample into a temporary folder `root/`, puts `secret.dita` in `root-outside/` next to it (the name starts with `root` so a string-prefix check lets it through) and a `leak.dita` inside `root/` whose `conref` points at the secret. The server must answer five requests, refuse seven attempts to read outside (`..`, encoded, absolute, a map, an image, a sibling, a symlink) and render `leak.dita` without the secret.
- **Finding: the two guards are independent.** `isPathInside` on a request's `path` does not stop `leak.dita`, which is inside the folder; only `setReadRoots` does (measured: with it removed the page holds the secret). The plan's "fails if the read roots are not set" is therefore true only because of that conref probe; a test of `..` requests alone passes without `setReadRoots`. Shown by mutation: removing `setReadRoots([root])` fails the conref probe and nothing else; replacing `isPathInside` by `startsWith(root)` fails six probes (the sibling folder passes the prefix, and the other five paths are accepted too); removing the check fails the same six.
- **Scope of `setReadRoots`.** The root export sets the roots of the default runtime (the state is per runtime, `stateSlot` in `runtime.ts`), so this example, which has one folder per process, uses it directly. A host that serves several folders from one process would take an engine per folder from `createEngine` instead; that is not shown here and not tested.
- **After review.** "The examples use stable names only" is now a gate, not a fact: `check:no-deprecated` also reads the `tsconfig.json` of every example (a deprecated root name in one fails it), and `typecheck-examples.cjs` fails a file in an example that imports `@dita-viewer/core/internal` or `/portable/internal`, which the deprecation check cannot see. Shown by mutation on the real examples. Also fixed: `node-cli`'s `verify` normalized the prefix of an absolute path but not its separators (Windows only, not run in CI; Ubuntu CI cannot show it), `http-server`'s `/file` now types every extension `IMAGE_EXT` admits, its `verify` no longer waits out its startup timer (10.6 s to 0.3 s), and `run-examples.cjs` names a missing or corrupt `package.json` as `typecheck-examples.cjs` does.
- **Finding for session 4.** `crawlMaps` takes a `DitavalFilter`, and no stable name makes one from a DITAVAL file: `parseDitavalFilter` is deprecated. `node-cli` builds it from `parseDitaval` and `isExcluded` (`src/ditaval.ts`), which treats every attribute as a profiling attribute. Either a stable `ditavalToCrawlFilter` (an addition) or an overload of `CrawlOptions.filter` that takes a `ProfileFilter` would remove the copy; if neither is wanted, the example is the documented recipe. Also: the sample's one excluded paragraph holds no reference, so `--ditaval` does not change the `check` result; `expected/check-ditaval.json` pins that it runs, not that it filters.
- **Step 4.** `examples/browser-app`: `src/app.ts` reads a picked folder (`loadFolder`, over `<input webkitdirectory>`) into `createMemoryFileSystem`, makes an engine with `createEngine({ fs, path: posixPath })` from `/portable`, and shows the map with `renderBookXml` (`showMap`). Images come from the bytes in memory as blob URLs. `build.mjs` typechecks (no Node types in `tsconfig.json`) and bundles with esbuild, `platform: "browser"`, so a surviving Node built-in is a build error. `verify.mjs` serves `dist/`, opens it in Chromium and picks `../sample` through the page's own input (Playwright's `setInputFiles` on a directory fills `webkitRelativePath`, so `loadFolder` is the code under test). It asserts the bundle has no `require` of a built-in, the book and topic titles are in the DOM, the keyref resolved, the image decoded, no console error, page error or failed request, no request outside the page's own origin, and an empty folder is reported on the page. The `examples` job installs Chromium with the cache of the `visual` job. Shown by mutation: importing `@dita-viewer/core/node` in `app.ts` fails the build (`Could not resolve "fs"`), and reading `.ditamap` files as bytes fails `verify` (SAX parse error on the page). `runExamples.test.ts` has `this.timeout(30000)`.
- **Not checked.** Firefox and WebKit, only Chromium; a real directory pick by a user (Playwright sets the files, the browser's dialog is not driven); a folder the size of a real project. The browser-app README says the first two plainly, as 5.7 requires.
- **After review (step 4).** `verify.mjs` waited for the status text and then read `naturalWidth`, but the blob image decodes after `showMap` returns: it failed once in four runs (width 0). It now waits for every image to be complete and decoded before the assertion. `app.ts` left `status.dataset.error` set after a failed pick; it is now cleared at the start of each pick, and `verify.mjs` picks the sample again after the empty folder and checks the recovery. `static-server.mjs` answers 400 to a malformed percent sequence instead of throwing in its async handler; `check-stable-evidence.mjs` reports a corrupt fixture and a `--root` without a value by name.
- **Step 5.** `scripts/check-stable-evidence.mjs` (`npm run check:stable-evidence`, in `verify` after `check:core-jsdoc`) reads `STABLE_RUNTIME` and `STABLE_SUBPATH` from the built `dist/apiTiers.js` and fails on a stable name that none of three sources uses: an example under `examples/` (an import from the package in a source file, comments removed by the parser of `list-core-imports.cjs`, or `engine.<name>`), a compiled snippet of `packages/core/README.md` (`run` or `check`; `skip` does not count), or the committed obsidian-dita list. The extension is not evidence, as 5.7 says. `list-core-imports.cjs` now also exports `stripComments`. `checkStableEvidence.test.ts` has 9 cases (what counts, what does not, a subpath-only name, an unbuilt package, a corrupt fixture, `--root` without a value). Shown on the real tree by mutation: a new name added to `STABLE_RUNTIME` and used nowhere fails naming it, and removing `pruneExcluded` from `node-cli` fails naming it.
- **Finding: eleven names, not nine.** The count of nine in 5.4 took the extension as a consumer. With the three sources of 5.7 the gate found eleven stable names with none: `CHECK_IDS`, `ISSUE_CATEGORIES`, `MESSAGE_TEMPLATES`, `buildFileIndex`, `computeRefEdits`, `createNodeEngine`, `ditavalFlagFor`, `findBrokenRefs`, `formatMessage`, `optionsFromSettings`, `proposeFixes`. The nine of 5.7 are all covered by the examples as assigned. The eleven are covered by three new `run` snippets under a "Recipes" heading of the core README (choose checks and read messages; fix broken references and follow a rename; ask a DITAVAL and `createNodeEngine`), which `check:docs` compiles and runs (7 snippets, 5 run). The alternative, a `fix` and a `rename` command in `node-cli`, would have needed expectation files for features whose API is two functions each; say if you want them there instead.
- **README links.** The "More" list of the core README links the three examples by absolute GitHub URL (a relative link breaks on the npm page). Criterion 2 of 5.4 now holds for all 57 stable run-time names (52 on the root, including `ISSUE_CATEGORIES` and `buildFileIndex`, and 5 on the subpaths).

### 5.14 Session 4 as built

- **Before step 1: `parseDitavalFilter` is stable.** It closes the 5.13 finding without a new name or an overload: the function already existed and was only in the internal tier. It had to precede 0.7.0, which removes the deprecated root alias.
- **The documented recipe was wrong.** `node-cli` built the crawl filter by handing every attribute of an element to `isExcluded`. Under a DITAVAL that excludes by default, `href` and `format` counted as profiling values, the crawl dropped the references, and `check` reported 0 issues. `parseDitavalFilter` reads only profiling attributes. `fixtures/default-exclude/` pins this in the example's `verify`; the old code fails it (exit code 0 instead of 1). The renderer and the extension were not affected.
- **Step 1, the removal.** The 137 run-time and 10 type aliases left the root, the 97 portable ones left `/portable`, and `Engine` and `EngineFunctions` now have the 11 stable methods. At run time an engine still has all 50 (`asInternal`). `src/surface.ts` (not an entry) joins `api.ts` and `internalNames.ts` for the engine and the static analysis, which read both tiers from `api.ts` before. The reference build has no `intentionallyNotExported` list any more.
- **Found in step 1: the tier check would have gone blind.** `check-core-tiers` recognised an internal name only if the root exported it, so after the removal a stable signature could mention an internal type and pass. It now reads the internal entry's names too; the new case in `checkCoreTiers.test.ts` fails on the old script.
- **A script the deprecation check cannot see.** `scripts/bench-book-render.js` required `collectMapEntries` from the root; plain JavaScript is outside `check:no-deprecated`. It now requires `/internal`.
- **Release.** Version 0.7.0. The gates of 5.5: 0.6.0 is released; the packed tarball passes `verify` in a fresh obsidian-dita `main` (`aa5907a`) with only its dependency line (and the lockfile) changed; the extension's `verify` is green; the CHANGELOG lists every removed name. Tagging `core-0.7.0` is the maintainer's.

**Step 2, the readiness table.** Measured 2026-12-03 on `bf97ee9` (tag `core-0.7.0`, published; npm's integrity equals a local pack of that commit).

| # | Criterion (5.3, D3) | State | Measured |
| --- | --- | --- | --- |
| 1 | A 0.6.x release with no stable name or signature changed except by addition | **Met** | The five API reports are identical at `core-0.6.0` and `core-0.6.1`. From 0.6.1 to 0.7.0 no stable name was removed. The report lines that differ are `buildFileIndex` and `parseDitavalFilter` (deprecated aliases in 0.6.x, stable now) and `EngineFunctions` (the announced removal of its deprecated members). |
| 2 | Aliases removed in 0.7.0 with the paired obsidian-dita patch verified | **Met** | obsidian-dita `dev` (`7ba7055`) pins 0.7.0 from the registry and passes `verify` (510 tests, 11 release checks); it imports 30 run-time and 12 type names, all stable. The maintainer reports that its `main` now pins 0.8.0 and passes `verify` (510 tests, 11 release checks). |
| 3 | Quickstarts and examples run in CI; every stable name has an example, snippet or obsidian-dita use | **Met** | `test.yml` runs `check:docs`, `test:examples` and, since the 0.7.1 work, `check:stable-evidence` (58 stable run-time names; types are not counted). Confirming CI is green on the commit that is tagged is the maintainer's. |
| 4 | Semver policy and core `CHANGELOG.md` published in the tarball | **Met** | The 0.7.0 tarball on npm holds `README.md` (the policy) and `CHANGELOG.md`. |
| 5 | `check:completeness:run` and `:real` run by the maintainer against this release, diffs explained | **Met** | Run on 2026-12-04 by hand: the six corpora against reports exported from the maintainer's Oxygen (`:run` needs the licensed Scripting distribution, which is not available; the GUI report is the same input), and one private map (`:real`, 7 of 7 signatures, no disagreement). Every difference is documented in `OXYGEN-PROBLEMS.md` and `KNOWN-LIMITS.md`; the corpus-4 and `@rev` findings of those runs are implemented (R067, R068, R015). Limits: a `rev` with several values has no observation; the private map exercised four check categories and no subject scheme; corpus 5 must be run with the connection prompt denied. |
| 6 | The synchronous I/O contract written as part of the 1.0 promise | **Met** | README "I/O contract" (0.7.1): `Platform.fs` and the functions built on it are synchronous and stay so through 1.x, `AnalysisHost` is Promise-based, an async-only host would get a new entry. |
| 7 | D1 final, D5 written, 1.6 triggers re-measured | **Met** | D1 is final (1.6). D5 is written in both halves (README "Stability and versions", CHANGELOG header): class names and structure are covered, any other output change is a minor release with an "Output" entry. The triggers are measured below and have not moved: at most one of four. |

**The 1.6 triggers, re-measured 2026-12-03** (two or more are needed to split the repository):

| Trigger | Measured | Met |
| --- | --- | --- |
| A third-party consumer or contributor exists | None identified. The npm registry search reports 0 dependents (960 downloads in the last week, 1466 in the last month; who downloads is not known). The repository page shows 0 stars, 1 fork and no listed contributors. The history has several author names and addresses, which the maintainer would have to confirm as their own or their agents'. | No (maintainer to confirm) |
| The API is tiered and near 1.0 | Tiered since 0.6.0, internal names gone from the stable entries since 0.7.0. Three criteria above are open. Three gaps in the stable tier were found after the first cut (ten types, `buildFileIndex`, `parseDitavalFilter`). | A judgement: tiered yes, "near" is the maintainer's call |
| Core changes no longer need paired extension changes | Same method as 5.3, which this reproduces at `933175b` (43 paired, 43 core-only, 114 neither). Last 200 commits now: 64, 50, 86. Since `933175b`, 29 of 40 core-touching commits also touch something else, and 20 of those 40 touch `src/`. | No |
| The docs and examples need their own site | The Pages site and the examples build and deploy from this repository's CI. | No |

At most one of four, so core stays in this repository.

**Step 3, the go or no-go: no go for now.** Four of the seven criteria are met (1, 2, 4 and, apart from one CI line, 3). Three are open: 5 needs the maintainer, 6 needs a written promise, and 7 needs the other half of D5 in two files. None is a code change to a stable name, so the missing work is small, but a `1.0.0` that carries a promise the README does not yet make would be a promise made by the version number alone. Recommended and taken: do not release `1.0.0` now.

| What is missing | Who | Closed by |
| --- | --- | --- |
| `check:stable-evidence` is not in `test.yml` (criterion 3) | Code | `0.7.1`, commit "ci: run check:stable-evidence" |
| The synchronous I/O contract, written as a promise and scoped correctly: `Platform.fs` and the render pipeline are synchronous, `AnalysisHost` is Promise-based (criterion 6) | Code | `0.7.1`, README "I/O contract" |
| D5, second half: any other output change comes in a minor release with an "Output" entry in the CHANGELOG, never in a patch (criterion 7) | Code | `0.7.1`, README "Stability and versions" and the CHANGELOG header |
| `check:completeness:run` on the test corpus and `check:completeness:real` on a private map, both against the maintainer's Oxygen, with the output sent back so each difference can be explained (criterion 5) | Maintainer | Session 4 again, after `0.7.1`; the explained diffs go into this section |

The go or no-go is taken again once criterion 5 has a record. `0.7.1` carries the three code-side items so the npm page shows them; it changes no stable signature and no rendered output.
- **Release 0.7.1.** Closes criteria 3, 6 and 7 of the table above (the CI line, the I/O contract, the second half of D5); criterion 5 stays open and needs the maintainer's Oxygen runs. Version 0.7.1 in `packages/core/package.json` and the lockfile; CHANGELOG, README pinning example, `COVERAGE.md` "Measured at" and the tag in ARCHITECTURE updated. No stable signature and no rendered output changed. Tagging `core-0.7.1` is the maintainer's.

**Criterion 5, the corpus half.** The maintainer re-ran the corpora in Oxygen on 2026-12-04 (`a437a19`); the reports for corpora 2, 4 and 5 changed.

| Corpus | Difference from the earlier report | Explanation and handling |
| --- | --- | --- |
| 2 | One description names the key (`"a b"`) where it showed `{0}` | Oxygen's message text. Parity does not compare wording. No change. |
| 5 | One description gives a denied connection where it gave a 404 | The unreachable remote target of the run. Parity does not compare wording. No change. |
| 4 | 19 incidents to 25: `.val.rej` ×3 and `.val.rej.all` ×2, each with a preference warning; the four `dmv.key.undef` on the subject scheme are gone; four incidents moved line | Oxygen now evaluates the scheme (build 2026110607). The line moves follow earlier edits of the probe comments. Implemented as R067 and R068; parity 13 / 1 / 2 to 23 / 0 / 1. The one row left is the documented range-end reuse difference. |

The corpus-4 work adds a category, a type and a field to the stable surface, so it is a minor release (CHANGELOG "Unreleased"). `check:completeness:real`, the private-map half of criterion 5, has no record yet, so the criterion stays open.

**Criterion 5, the real-map half.** The maintainer ran `check:completeness:real` on a private map, with one DITAVAL and the preferences of the maintainer's Oxygen (2026-12-04). The anonymous results of the five runs are in `test-dita-file/completeness-corpus/REAL-MAP.md` ("Recorded run"). Two causes, one of them a rule.

| Difference | Explanation and handling |
| --- | --- |
| Six Oxygen-only `profiling-preference` rows (`dmv.prof.attr.prefs.undef` on five maps and one topic) | The owner's hand-added `@deliveryTarget` row had the document type `DITA`, where Oxygen's own rows say `*DITA*`. Changing it removed all six. A setting, not a rule; no code change. The pitfall is in REAL-MAP.md. |
| One extension-only `profiling-preference` row | `@rev` on a topic: the extension judged it against the preferences, Oxygen stayed silent. The first fix skipped it only while the `--prefs` file had no `rev` row, on the wrong premise that Oxygen's page has none; it has one (1.0 and 2.0, single-value), and with the row added the difference came back. Fixed in R015: `@rev` is not judged at all, with a test and a CHANGELOG "Output" entry. A `rev` with several values is not observed and no corpus probe covers it (KNOWN-LIMITS). |

**The readiness table, state of 2026-12-04.** Criterion 5 is met: the corpora were re-run (above) and the private map ran with a DITAVAL and with preferences, each difference explained. Criteria 3, 6 and 7 were closed by `0.7.1`; 1, 2 and 4 were met before. All seven are met. What the real-map run does not cover is named in KNOWN-LIMITS: the categories the map did not trigger, and `@rev` with a row.

**The go or no-go: go, taken by the maintainer on 2026-12-04.** All seven criteria are met (the table above is brought up to date in this commit; the rows were the 0.7.0 measurement). A review before the release found three gaps in the policy wording, closed in the commit before this one: "minor becomes major after 1.0" read literally covered the output rules; what a check reports was not named as output; and `ISSUE_CATEGORIES`, `CHECK_IDS` and the message codes were not named as lists that may grow, which the 0.8.0 category had just exercised. What go does not prove: the completeness check was compared with Oxygen on six synthetic corpora and one private map, a `rev` with several values and parts of subject-scheme handling (read from the DITA spec, no Oxygen probe) are not observed, obsidian-dita does not call `runChecks` or `IssueCategory` and so says nothing about their stability, and the 1.6 triggers have not moved (at most one of four), so core stays in this repository. These limits stay documented in KNOWN-LIMITS.md. The `1.0.0` release commit follows; tagging is the maintainer's.
- **Release 0.8.0.** The corpus-4 work (the `subject-scheme-violation` category, `SubjectEnumeration`, `CrawlResult.subjectEnumerations`, the optional `KeyDef.subject` and `ProfilingValueUse.grouped`, the two message codes), subject keys no longer reported as unreferenced, and `@rev` not judged against the profiling preferences; the last two are listed under "Output". Version 0.8.0 in `packages/core/package.json` and the lockfile; CHANGELOG dated 2026-12-04, `COVERAGE.md` "Measured at", the README pinning example and the tag in ARCHITECTURE updated. The API report is unchanged (it was updated by the corpus-4 commits). Tagging `core-0.8.0` is the maintainer's.
- **Release 1.0.0.** The go of the paragraph above. Version 1.0.0 in `packages/core/package.json` and the lockfile; CHANGELOG dated 2026-12-04 with the promises; the README policy lines in the 1.x form (a breaking change is a major release) and the pinning example; `COVERAGE.md` "Measured at", the tag in ARCHITECTURE and two source comments updated. No code, stable signature, API report or rendered output changed since 0.8.0. Published on 2026-12-04: the maintainer tagged `core-1.0.0` on `8d13782`, the `Release core` workflow ran, and `latest` on npm is 1.0.0. Phase 3 is done.
