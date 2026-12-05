# VS Code DITA Viewer — "Locate in Map": design record and plan

Status: first version implemented (section 10); E2E cases of section 6 written and passing in a real VS Code host (`npm run test:e2e`, 45 passing); hands-on checks of section 8 done in a real host (author + scripted run, no tuning needed) · drafted 2026-12-02, reviewed 2026-12-05 against `dev` @ `7d9af45` (core 1.0.0).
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

## 9. Second version (recorded, not in the first version): source → preview reverse sync

Goal: when the user switches to another file in the source editor and it belongs to the map shown in a site panel, the preview jumps to that page (similar to Oxygen's Author mode linkage).

Design notes

- Trigger: `onDidChangeActiveTextEditor` (tab switch), only for `.dita` files in the manifest. Cursor-line linkage is not part of this.
- **Echo protection.** Preview switch → source follows → "source switched to this file" → preview switches again. Needs a gate in the spirit of `sourcePreviewSyncGate` (two independent windows, each silencing only its own kind of echo), plus a short circuit when the target is already the current page.
- Who responds: the same file can sit in the manifest of several open map panels. Only a **visible** panel with sync enabled responds; with several, the most recently active one.
- Interruption: source-side switches must not pull the preview away while the user is browsing it. Recommend a separate switch for reverse sync, default off, stored apart from the first version's "source follow" switch.
- Dirty state and overlay: switching pages does not alter the overlay; an unsaved document still shows its unsaved content.
- Optional extensions: link with the Map Explorer reveal (`ditaViewer.revealInMapExplorer`); line-level scroll/cursor sync (the topic view's `highlightLine` mechanism is a reference; the site view needs its own).
- Check first: `switchSitePage` already short-circuits when the page is unchanged (`target === currentSitePage`), which is one extra guard against loops, but it must not be the only one.

## 10. Progress

Update this table in the same patch that lands each step.

| Step | Patch | State |
|---|---|---|
| 1 | Lookup improvements (root maps, selection policy, index) | done |
| 2 | Button and locate (command, panel registry, fallback) | done |
| 3 | Source follow and its switch | done |
| 4 | E2E cases of section 6 (open on topic, panel reuse, submap root, orphan, several roots + notification) | done; passing in a real VS Code host (`npm run test:e2e`) |
| later | Reverse sync, source → preview (section 9) | not planned yet |
