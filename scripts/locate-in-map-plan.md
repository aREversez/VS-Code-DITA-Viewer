# VS Code DITA Viewer — "Locate in Map": design record and plan

Status: first version and the second version (source → preview reverse sync, section 9) implemented and reviewed (section 10); E2E cases pass in a real VS Code host (`npm run test:e2e`, 2026-12-06); hands-on checks of section 8 and of 9.10 done in a real host · drafted 2026-12-02, first version reviewed 2026-12-05 against `dev` @ `7d9af45` (core 1.0.0), reverse sync reviewed 2026-12-06 against `dev` @ `e5a5af9`.
This is a design record, not user documentation. Keep it current as the patches land (section 10); section numbers are
stable so that commit messages and code comments can cite them.

## 1. Goals and non-goals

Goals

1. Add a button to the DITA preview (topic) toolbar. It picks the ditamap the topic belongs to, opens it in **site mode**, and lands on the current topic. Purpose: see where the topic sits in the map and find the neighbouring documents.
2. When the page is switched in site mode, the source editor on the left **follows** to the matching document (switchable, on by default). After locating, the user edits the source directly and the preview refreshes through the existing overlay mechanism.
3. When the automatically chosen map is not the one the user wants, they can switch to another map (fallback).

Non-goals (first version)

- Source → preview reverse sync (design recorded only, section 9).
- Line-level scroll/cursor sync (the topic view has it, the site view does not; out of scope here).
- Any change to core. The lookup index belongs to the extension; Phase 3 explicitly adds no new DITA capability to core.

## 2. Relationship to the core decoupling (re-checked on `7d9af45`)

Conclusion: **still no conflict; the plan stands with the small corrections listed here.**

- Between the plan baseline (`8c751d5`) and `7d9af45`, none of the files this plan touches changed: `MapViewerProvider`, `mapPanelController`, `findDitaReferences`, `mapViewState`, `sourceEditorOpener`, `sourceEditorPlacement`, `mapMessages`, `keyContext` all have zero commits. The 55 new commits are core, docs, release and check tooling.
- core 1.0.0 removed the deprecated root aliases (0.7.0). The names this plan uses are all **internal tier**: `collectMapEntries`, `collectDitamapRefs`, `hrefMatchesTarget`, `trackSourceReads`, `dependsOn`, `comparablePath`, `expandDitamapRefs`, `collectDitamapFilesUpward`. Import them from `@dita-viewer/core/internal` (the existing files already do); stable names such as `parseDitamap` and `decodeHrefPart` come from the root. The internal tier is outside the semver promise, which is fine inside this monorepo.
- **Correction:** the plan said path comparison goes through `comparable`. That function is private to `sourceOverlaySync.ts`. The shared one is core's `comparablePath` (internal) together with `hrefMatchesTarget`. Use those; do not copy the private helper.
- **New rule from the ownership check** (`check:analysis-ownership`, DESIGN 4.8): the extension picks, shows and applies, and must not grow a second copy of project analysis. For this feature that means: the lookup index may only be built from core's reference and map-entry functions (as `findMapsReferencingFile` already does), must not import `sax`, and must not be put in a file named after a module that moved to core (`mapCrawl`, `mapChecks`, `mapReferenceTools`, `brokenRefs`, and so on). Name the new module for what it does, for example `mapMembershipIndex.ts`.
- Nothing in this feature needs a change in core, so no core release is involved.

## 3. What already exists (confirmed by reading dev)

| Capability | Where |
|---|---|
| Find maps that reference a file | `src/editor/findDitaReferences.ts`: `findMapsReferencingFile`, command `ditaViewer.findReferencingMaps` (opens the chosen map but does not land on the topic) |
| Site mode and page memory | `mapViewState.ts` (`MapViewState {mode, sitePage}`, stored per document in globalState), `mapPanelController.ts` (`switchSitePage`) |
| Page-switch message | `mapMessages.ts`: `MSG_SWITCH_SITE_PAGE`; `MapViewerProvider.handleWebviewMessage` |
| Open source beside the preview | `sourceEditorOpener.ts`: `openSourceBesidePreview`; `sourceEditorPlacement.ts`: `chooseSourcePlacement` |
| Unsaved edits reflected live | `sourceOverlaySync.ts` / `sourceOverlayFeed.ts` |
| Key context map | `keyContext.ts`: `getKeyContextMap` |
| Neighbouring feature | `ditaViewer.revealInMapExplorer` (locate in the sidebar tree); complementary, not merged |

## 4. Design

### 4.1 Which map (priority and fallback)

Candidate set = the maps that reference the topic, **traced up to their root maps** (4.2). Take the first that applies:

1. The key context map, if it (including submaps) contains the topic.
2. The map last used for this topic (per-topic memory), if it still contains the topic.
3. The only candidate.
4. Several candidates: show a QuickPick with the current one checked; store the choice in the per-topic memory.

**Fallback switching**

- When the automatic choice had more than one candidate, show a native notification after opening: "Located in X (N other maps reference this document)" with a "Switch…" button that opens the QuickPick. With a single candidate, no notification.
- A command, also in the palette and the topic context menu, "Locate in Another Map…", always shows the QuickPick.
- No new control inside the map preview (no extra chrome).

### 4.2 Reverse lookup up to the root map

`findMapsReferencingFile` deliberately does not expand maprefs, so it reports only the directly referencing (sub)map. Add a pure function:

- Input: the directly referencing maps plus the "who references this map" relation. Output: root maps (not referenced by any other map), keeping which submap the topic came through for the QuickPick detail line.
- Cycles between maps must terminate. If no root is found, fall back to the directly referencing maps.
- All path comparison goes through `hrefMatchesTarget` / `comparablePath` from `/internal`, never hand-written. (Windows CI is green again as of 2026-12-04, but path case and separators remain the classic regression point.)

### 4.3 Lookup index and cache

`findMapsReferencingFile` scans up to 1000 ditamaps per call and parses each one and builds its key map. That is too heavy for a toolbar button.

- Build a map → referenced-files index once, and invalidate it incrementally from `ditaFileWatcher` events (create, delete, change).
- The existing `findReferencingMaps` command switches to the same index.
- The index lives in a vscode-free module (same split as `mapViewState.ts` and `sourceEditorPlacement.ts`) so it can be unit-tested, and it follows the ownership rule in section 2.

### 4.4 Locate and open

- Map panel not open: write `MapViewState {mode:'site', sitePage: <topic absolute path>}`, then `vscode.openWith(mapUri, 'ditaViewer.mapPreview')`. If `sitePage` is not in the manifest, the renderer already falls back to the first topic.
- Map panel already open: this needs a registry from map URI to open panel, which does not exist today. Keep a `Map<uriString, {panel, controller}>` in `MapViewerProvider`, removed on dispose; when found, reveal it and call `switchSitePage`.
- Placement: the map preview opens in the topic preview's own group as a new tab (the topic reading view stays open); the source goes to another group (`chooseSourcePlacement`).
- Orphan topic (no map references it): say so explicitly, never silently do nothing.
- Known limitation: when a topic is reused several times in a map, or sits in different key scopes, `sitePage` stores only a path, so the first occurrence wins. Documented in the README limitations.

As built: an open panel is moved with `MapPanelController.showSitePage` (a full site stage, applied in place) rather
than `switchSitePage`, which assumes the webview has already moved its sidebar highlight. Invoked from a source editor
with no reading view of the topic open, the map opens beside it. Locating does not itself open or move the source.
The notification appears only when a map was chosen without asking.

### 4.5 Source follow (preview → source, switchable, default on)

- After `MapPanelController.switchSitePage`, call a new exit callback (a new method on the host interface, so the controller stays free of vscode).
- The host calls `openSourceBesidePreview` with new optional parameters `preserveFocus: true` and `preview: true`. **The default behaviour does not change**, so the context-menu "Open source" works as before.
  - `preserveFocus` keeps focus in the preview so the user can keep clicking the sidebar.
  - `preview: true` uses an italic preview tab that the next one replaces, so ten clicks do not leave ten tabs.
- The switch is stored per document (`perDocumentState`), default on. Its entry is a checkable item in the site toolbar's existing "Open source" menu, not a new button.
- Follow applies only to topics in the manifest; the home page (`SITE_HOME_TARGET`) and non-DITA targets do not follow.
- If the source side has unsaved changes, following only moves that tab to the background; nothing is lost and no prompt is shown.

As built: the toolbar's Source button has no menu of its own, so the checkable item sits in the sidebar row menu
(site view only) and in a one-item menu on right-clicking that button. Only one editor open runs at a time and the
newest waiting page wins (`sourceFollow.ts`). A page the host moves to (locating) is not followed.

## 5. Patch split (recommended; delivered as `git format-patch`, each applying cleanly on the latest dev HEAD)

1. **Lookup improvements** (mostly vscode-free): root-map tracing, selection policy as pure functions, index and invalidation; `findReferencingMaps` moves to the new index. Mainly unit tests.
2. **Button and locate**: topic toolbar button, command `ditaViewer.locateInMap` (and "Locate in Another Map…"), panel registry, write `MapViewState` then open, orphan message, fallback notification, per-topic memory. l10n (`package.nls*.json`, `l10n/bundle.l10n*.json`).
3. **Source follow and its switch**: controller/host exit, optional parameters on `openSourceBesidePreview`, the switch and its persistence.

Each patch carries its CHANGELOG entry; patch 2 adds the README description and the 4.4 limitation.

## 6. Tests

- Unit (`src/test/editor/`): root tracing (cycles, several roots, submap chains), every priority and invalidation case of the selection policy, incremental index invalidation, `chooseSourcePlacement` new parameters leave old results unchanged, switch persistence.
- Controller level: with a fake host, check that `switchSitePage` fires the exit, that it does not fire when the switch is off, and that the home page and targets outside the manifest do not fire (same approach as the existing `mapPanelController` tests).
- E2E (fixtures in `test-dita-file/manual/`): topic → button → the map opens in site mode on that topic; an already-open panel is reused; several candidates show the notification. Wait on a specific content marker, not on "some HTML exists", so a stale cached render cannot satisfy the wait.
- Fixtures: a topic referenced by two root maps and a topic reached through a submap; reuse existing fixtures where possible, add only minimal new ones.

## 7. Verification checklist (every patch)

On a **fresh clone of `origin/dev` HEAD**: `npm run verify`. It now runs typecheck (extension, core, examples, e2e), lint, build, `check:l10n`, `check:webview`, `check:dita-class`, `check:cycles`, `check:analysis-ownership`, the core API/tier/deprecation/jsdoc/stable-evidence/docs checks, `npm test` and `npm run test:core`. Then a `git am --check` dry run. Touch only the files that are needed; no drive-by changes.

Checks this feature is most likely to trip:

- `check:l10n`: every new string in the command, notification and QuickPick needs entries in `package.nls*.json` and `l10n/bundle.l10n*.json`.
- `check:webview` (includes `check-map-message-parity`): any new message type posted by a webview must be routed by its provider, and any new host-to-webview message must be compared by the webview script. Patch 2 (button) and patch 3 (switch state) add messages, so add them on both sides in the same patch.
- `check:cycles` and `check:analysis-ownership`: see section 2.

## 8. Risks and open points

Hands-on check (2026-12-05, real host): verified by the author and by a scripted desktop run of the extension development host against `test-dita-file/manual`. Confirmed working: the Locate button on the topic preview, the QuickPick over the four root maps, landing in the site view on the requested topic with the sidebar highlight, reuse of an already open map panel (no new tab, brought to front), source follow on page switches (italic preview tab replacing the previous one, keyboard focus kept in the panel), retention of a dirty source tab while the followed topic opens as a new preview tab, and live re-rendering of unsaved edits into the panel (an invalid edit shows the render-error page until fixed). The switch menu and "Locate in Another Map…" were exercised by the author. The `preserveFocus` + `preview` combination needs no tuning.

- Panel registry and reveal: medium risk; watch disposed and hidden panels (`retainContextWhenHidden`).
- Focus and tab behaviour of source follow: needs hands-on testing; the `preserveFocus` + `preview` combination may need tuning.
- Index invalidation: create and delete must not be skipped by a "only files read last time" optimisation, since a new map may reference this very topic.
- Windows: path comparison always through `comparablePath` / `hrefMatchesTarget`; new cases must cover case and separators.
- Open decisions, to settle while building patch 2: the fallback notification wording and interaction; whether the switch belongs in the "Open source" menu.

## 9. Second version: source → preview reverse sync (designed 2026-12-05, implemented in three patches)

Goal: when the user switches to another file in the source editor and that file is a page of the map a site panel is showing, the preview jumps to that page (similar to Oxygen's Author mode linkage). Together with 4.5 (preview → source) the two sides then follow each other.

Scope: site view only; `.dita` / `.xml` topics only; tab switches only. Out of scope: cursor-line or scroll linkage, book view (a later extension, see 9.9), the Map Explorer reveal (stays a separate feature).

### 9.1 Reading of the current code (what the design rests on)

| Fact | Where | Consequence |
|---|---|---|
| Open panels are registered by map path, with the `webviewPanel` and the controller | `MapViewerProvider.openPanels` | The responder list already exists; add only a last-active stamp. |
| `showSitePage` renders a whole site stage and swaps it in (`switchMode('site')`) | `mapPanelController.ts` | Too heavy for a passive link: the sidebar scroll, the sidebar search and the page scroll would reset on every tab switch. A lighter path is needed (9.4). |
| `switchSitePage` is the cheap path but assumes the webview already flipped its own active row | same | Cannot be reused as is: here the webview has not been clicked. |
| `switchSitePage` calls `followSource`; `showSitePage` does not | same | A reverse-sync path that also skips `followSource` makes the loop impossible by construction (9.3). |
| `siteManifest` answers only while no full refresh is owed | `mapPanelController.ts` | Membership test can use the cache; fall back to a fresh build the way `showTopic` does. |
| `sourcePreviewSyncGate` has two independent windows, each silencing only its own echo | `sourcePreviewSyncGate.ts` | Same principle applies, but its windows are about scroll/selection, not tab switches. A separate small guard is cleaner than overloading it. |
| Source follow opens with `preserveFocus: true, preview: true` through `latestOnly` | `MapViewerProvider.panelHost` | Normally the opened source does not become the active text editor, so no event fires. Not to be relied on (9.3). |

### 9.2 Trigger and filter

- Event: `onDidChangeActiveTextEditor`, with a trailing debounce (about 150 ms, latest wins), because Ctrl+Tab cycling fires one event per tab passed.
- Ignore: no editor, a non-file scheme, an extension outside the DITA topic set, and the map files themselves.
- Ignore the focus coming back to the editor last acted on (the preview takes the focus, then the reader resumes typing): that is not a switch to another topic. The editor object is remembered, not the path, so a tab brought up again still counts.
- Pure function `resolveReverseTarget(editorPath, panels)` (vscode-free, unit-tested) returns the panel and page to move, or nothing.

### 9.3 Echo protection (the part that needs the most care)

Two guards, deliberately independent:

1. **Structural.** The reverse path never calls `followSource`. Preview → source and source → preview are therefore not two halves of one cycle; each direction ends at its target.
2. **Echo guard for the race that guard 1 does not cover.** The user clicks page A, then page B before A's source has opened (`latestOnly` keeps the open running). When A's source finally becomes active, a naive reverse sync sees "editor on A, preview on B" and pulls the preview back to A. The host brackets every source a preview opens (source follow, the Source button, the sidebar's "Open source", a conref jump) with the guard's `begin(path)` and `end(path)`; a reverse event for a path that is in flight, or that finished within a short window (about 1 s), is dropped. Same shape as `sourcePreviewSyncGate`: a tiny clock-injected module with a unit test that drives this exact sequence.

Plus the cheap check that stays: target file equals the page on screen means nothing happens. It compares files, not manifest entries, so a topic reused several times in a map does not jump between its occurrences.

### 9.4 Moving the preview without a full stage

New controller method `showPageFromSource(target)`:

- Short circuit when the mode is not site, the panel is disposed, the target equals the current page, or the current page is in an error state (nothing happens; the next normal render owns the recovery).
- A full refresh still owed is rendered first, so the manifest and the sidebar rows are current. A target the manifest does not have leaves the preview where it is.
- Sets `currentSitePage`, then runs the same page-update path as `switchSitePage` (`postSitePageUpdate`), and does **not** call `followSource`.
- Tells the webview which sidebar row is now active: one new message, `MSG_SET_ACTIVE_SITE_PAGE {target}`. In the webview its handler must call the same function the sidebar click handler uses to flip the active row and expand its ancestors, extracted so there is one implementation, not a second copy (parallel-implementations drift). To be confirmed in the patch that adds it: whether that function can be lifted out of `siteNavScripts.ts` as it stands.
- Sets `lastSiteRender.sidebarTreeHtml` to unknown afterwards, exactly as `postSitePageUpdate` already does, so the next in-place refresh resends the sidebar.

### 9.5 Which panel responds

A panel responds only if all of these hold: it is **visible**, its reverse-sync switch is on, it is in site mode, and the file is a navigable page of its manifest.

- Several qualify: the panel that is `active`, else the most recently active one (a monotonically increasing stamp set in the existing `onDidChangeViewState` subscription).
- A hidden panel is left alone. Waking it would pay a render nobody sees, the same reasoning as `requestUpdate`. It is not caught up when revealed; it keeps its own page, which is what the user left it on.
- Membership test uses `siteManifest` plus `manifestPageFor` (the matching behind `showTopic`'s `sitePageFor`, so the path spelling matches, but telling "not in this map" apart); no workspace scan and no `mapMembershipIndex` lookup are involved. When `siteManifest` is undefined (a full refresh is owed), fall back to `builtSiteManifest` as `showTopic` does; the debounce bounds how often that happens.

### 9.6 The switch

- Separate from "source follows page", stored under its own key (`ditaViewer.sourceSyncByUri`, per map document, `perDocumentState`), **default off**. A source-side tab switch must not pull the preview away from a page the user is reading unless they asked for it.
- Placement next to the existing switch: the one-item menu on the Source button and the sidebar row menu become two checkable items. No new toolbar button. The initial value is injected the way `window.__sourceFollow` is.
- Shared with 4.5 only through the sentence in the README that explains the pair; the two switches are independent (either one, both, or neither is valid).

### 9.7 Dirty state, overlay, errors

Switching pages does not change the overlay; an unsaved document still shows its unsaved content. A file that is not in any manifest, or an unsaved untitled document, does nothing, silently: unlike Locate in Map this is a passive link, and a message on every tab switch would be noise.

### 9.8 Tests and patch split

As built: the E2E cases drive the real tab switch and read the page the panel stores for the map (the per-map view state it writes on every page it shows). The sidebar-click race (click A, click B, A's source opens late) is covered by the echo guard's unit test rather than E2E, since the harness cannot operate a webview's sidebar. What the E2E cases cannot see (the guard's wiring, the stored switch, the webview's message handler, the preview's own opens, the focus returning to an editor) is covered by `src/test/editor/reverseSyncWiring.test.ts`, which drives the real provider with `vscode` faked.

Patches, each applying cleanly on the latest `dev` HEAD:

1. Pure pieces and their unit tests: `resolveReverseTarget`, the responder choice (visible, switch, mode, most recently active), the follow echo guard (including the click A, click B, A's source opens sequence), the switch's storage key and default.
2. Controller and webview: `showPageFromSource`, `MSG_SET_ACTIVE_SITE_PAGE` and the extracted active-row function. Controller tests with the fake host assert that `followSource` is never called, that the same page short-circuits, and that an error page is left alone. `check:webview` covers the message protocol.
3. Host wiring: the listener and debounce, last-active stamps, the two menu items and their l10n entries, README and CHANGELOG, E2E.

E2E cases (same harness and scratch folder as section 6): with the switch on, activating another topic's source moves the visible preview to that page; with the switch off, nothing moves; a hidden panel is not rendered; a topic not in the map leaves the preview where it is; source follow and reverse sync both on, clicking through pages in the sidebar does not bounce the preview.

### 9.9 Decisions (confirmed 2026-12-05) and later extensions

1. Default off for the new switch.
2. Hidden panels ignored and not caught up on reveal.
3. Several visible panels: the active one, else the most recently active.
4. Later, not in this version: book view (scroll to the part's anchor; book already has the anchors), and line-level scroll or cursor sync (the topic view's `highlightLine` is the reference; the site view has no equivalent yet).

### 9.10 Review and hands-on check (2026-12-06)

Review of the three reverse-sync commits found and fixed: a stale manifest when switching to a topic added within the edit debounce (and the leftover debounce render that fix then needed to disarm); a preview's own opens (conref jump, "Open source", the Source button) moving the preview; and focus returning to the same editor pulling the preview back. The guard's wiring, the stored switch and the webview handler are covered by `src/test/editor/reverseSyncWiring.test.ts` (real provider, `vscode` faked).

Hands-on in a real host, with the switch on: switching between topic tabs moves the preview; browsing on in the preview and clicking back into the same editor leaves it alone (source follow off); a conref jump leaves it alone. All as intended.

Found afterwards, in a workspace of 174 ditamaps: Locate in Map froze for about 42 s because the map-membership index built the folder-wide key space once per map directory. It now shares one key map per key context map or workspace folder, for the length of one load (`mapMembershipHost.ts`, `mapKeyScope.ts`); a shared hit passes on the files the map was read from, so an edit to a keydef still re-reads the maps that use it. The shared map is built from a document directly inside the folder, since `buildKeyMap` walks up from a document's directory and the folder itself would start the walk above the root and find no maps.

## 10. Progress

Update this table in the same patch that lands each step.

| Step | Patch | State |
|---|---|---|
| 1 | Lookup improvements (root maps, selection policy, index) | done |
| 2 | Button and locate (command, panel registry, fallback) | done |
| 3 | Source follow and its switch | done |
| 4 | E2E cases of section 6 (open on topic, panel reuse, submap root, orphan, several roots + notification) | done; passing in a real VS Code host (`npm run test:e2e`) |
| 5 | Reverse sync, source → preview (section 9): pure pieces, controller + webview, host wiring + E2E | done; E2E in `src/test-e2e/reverseSync.test.ts`, run with `npm run test:e2e`; reviewed and hands-on checked 2026-12-06 (9.10) |
| 6 | Review fixes: owed refresh, the preview's own opens, same-editor focus, wiring tests | done (9.10) |
| 7 | Locate on large workspaces: one shared key map per key space per load | done (9.10) |
| 8 | Sidebar scrolls to the located row (`getSiteNavRevealScript`): first open, locate and page switch; cover-aware, centred | done |
