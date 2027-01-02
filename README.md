# DITA Viewer

A VS Code extension that renders **`.dita`** and **`.ditamap`** files as a formatted, read-only preview — similar to a WYSIWYG reading view. Built with [sax](https://github.com/isaacs/sax-js) XML parsing and a custom DITA-to-HTML rendering engine.

> GitHub: [aREversez/VS-Code-DITA-Viewer](https://github.com/aREversez/VS-Code-DITA-Viewer) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/aREversez/VS-Code-DITA-Viewer/issues)

## Features

- **DITA topic preview** (`.dita`) — rendered view with bidirectional scroll sync
- **DITA Map preview** (`.ditamap`) — three modes:
  - **Outline (tree) view** — structured hierarchy of map entries with display names and navigation
  - **Book mode** — renders all referenced topics in sequence as a single reading flow
  - **Docsite (site) mode** — one topic per page behind a collapsible, resizable sidebar tree, with Previous/Next navigation and full-book search (case-sensitive/regex, highlight-on-jump)
- **Auto-refresh** — the preview re-renders automatically when a file it references (an image, a `conref`/`conrefend` target, …) changes on disk, not only when the previewed file itself changes
- **Two-way preview toggle** — the same button/shortcut that opens a reading view switches back to the source editor when pressed inside the preview (the toolbar button becomes **Back to DITA Source**)
- **Key and map-reference resolution** — `keyref` values resolve across folders by following the map's own references (`topicref`/`keydef`/`mapref` to other `.ditamap` files); nested and "all-in-one" maps are merged recursively with hrefs rebased onto the root map
- **BookMap semantics** — chapter/part/appendix entries carry numbered role badges in document order (Chapter 1, Part I, Appendix A …, localized in zh-CN as 第 1 章 / 第 I 部分 / 附录 A); `<booktitle>` renders as a title page with the main title elevated and alternate titles as subtitles
- **Writing assistance** — Go to Definition for `keyref`/`conref`/`href` (Ctrl+Click), Find All References for the reverse direction (right-click an `id`, a keydef's `keys`, or any reference itself → Find All References / Shift+F12, to see everywhere a topic, element id, or key is used across the workspace), context-aware IntelliSense (tags, attributes, defined keys, workspace files, target ids), HTML-style auto-closing tags, broken-reference diagnostics in the Problems panel, document outline/breadcrumbs, and ready-made DITA snippets
- **Find Unreferenced Resources** — like Oxygen's DITA Maps Manager check: pick the folders to check (the folders your map's images live in are ticked for you, with per-folder counts) and the file types, and the files no map, or topic reachable from it, references are listed in the Problems panel and marked in the Explorer. In the Map Navigator toolbar, the `.ditamap` context menu and the Command Palette
- **Validate and Check for Completeness** — Oxygen's DITA Map Completeness Check over a map and everything it references: missing topics, images and other resources, references outside the map folder, links to topics not in any map, multiple references, duplicate topic IDs and keys, unreferenced keys and reusable elements, table layout, profiling conflicts, optional DITAVAL filtering, and the rules that read `@class`: `@class` syntax, an empty `@domains`, a `conref` whose source element is more specific than its target, `@type` against the target's class, section title structure, and a reference to DITA content that does not parse. Element classes come from a generated table of the DITA-OT 1.3 DTD defaults (base, technical content and bookmap), so a file that leaves `@class` to the DTD is checked too; a written value always wins; an element outside the table is skipped rather than given a guessed class; and only a file that declares neither a DOCTYPE nor a schema (a RELAX NG association or a schema location) is asked to write `@class` on every element, since its grammar may supply the defaults. What it deliberately does not do is DTD validation — undeclared elements or attributes, and content models — which is a good fit for a VS Code XML language server that knows DTDs and catalogs. Pick the checks in a quick pick; the findings, labelled by category, go to the Problems panel. Below the project root, a reference written in another letter case than the file name is reported as missing, on every system. The root is the map's folder unless `dita-viewer.completenessCheck.root` names another (an absolute path, or one relative to the map's folder); it can be set per workspace folder, and it does not stop the check from reading files outside it
- **Run dita-check and use dita-mcp** — **DITA: Run dita-check (the CI Check)** runs the project's installed [`dita-check`](https://github.com/aREversez/dita-tools/tree/main/packages/dita-check#readme) (`npm install --save-dev dita-check`, or a global install) and puts what CI would report in the Problems panel, labelled with the tool's version and the run time. It reads `dita-check.json` from the map's folder or a folder above it in the workspace, reads saved files only, and needs Node.js 20 or later (`dita-viewer.nodePath` names the Node executable). A change to `dita-check.json` during a run discards that run, and the summary includes info findings and files refused outside the root. Check for Completeness also takes a listed map's DITAVAL from that file; turn off its picker option or `dita-viewer.completenessCheck.useConfigDitaval` to run unfiltered. In a VS Code version with MCP support, an installed [`dita-mcp`](https://github.com/aREversez/dita-tools/tree/main/packages/dita-mcp#readme) is offered to agents, read-only and confined to the root that `dita-check.json` names (which may be outside the workspace folder) or the workspace folder. Both need a trusted workspace, and nothing is downloaded. `dita-viewer.ditaCheck.path` and `dita-viewer.ditaMcp.path` name another install.
- **DITA Map Explorer** — sidebar tree of the map associated with the active editor, laid out like Oxygen's DITA Maps Manager: the main map is the root row (its own `<title>`/`<mainbooktitle>`, keyrefs resolved — version numbers in titles show the key's value), submaps are named by the referenced map's title rather than its file name, and rows carry type icons (map, submap, key definition, topic group, task, concept, reference, troubleshooting, glossary). Every branch starts collapsed (frontmatter and keydef entries are listed again — one collapsed line each), **Expand All** / **Collapse All** sit next to each other in the title bar and act on the selected node — expanding its subtree, or folding that subtree together with the selected row itself (the main map row stays open, so collapsing from the root leaves the one-level outline; a chapter `topichead` over leaf topics has nothing below it to fold, which is why the row itself is part of the collapse) — also from a row's context menu, with the main map as the target when nothing is selected; and what you expand survives map edits, reloads and VS Code restarts, per map.
- **Export as HTML** — render any topic or full map to a single self-contained `.html` file (styles inlined, images embedded) without DITA-OT, optionally filtered by a `.ditaval`
- **Fix Broken References** — the repair for a rename VS Code never saw (`git mv`, a terminal `mv`, a file moved in another editor, or a reference that was broken before the extension was installed): the references whose target is gone are found, grouped by the file they point at and matched against the workspace by file name only, and offered in one check-list. A target with exactly one file of that name is ticked for you; several files of that name ask which one after Enter; a name that differs in case only is listed but never ticked, because on a case-sensitive file system it is a different file. Targets that all went to the same new folder are shown as one moved-folder group, so a moved folder reads as one line. Everything ticked is rewritten in a single edit, so one undo takes all of it back; targets no file of that name could be found for are listed in the Output panel with the file and line each is written on. From the Command Palette (whole workspace) or the Explorer's right-click menu (the selected files and folders); the same repair is also a **Quick Fix** on the `Referenced file not found` diagnostic, one action per candidate file
- **Full DITA element coverage** — topic, sections, notes (all types), lists, tables, figures, code blocks with language labels, images, cross-references (with title resolution), quotes, related links, inline formatting, keydef/keyword display; specialization modules (task/concept/reference, troubleshooting, glossary, taskreq, highlight/programming/software/UI domains) are audited against the DITA-OT 1.3 DTDs and render correctly even without explicit `@class` attributes in the source
- **Index term visibility** — `<indexterm>` (including nested primary/secondary/… levels, sibling sub-entries, and `index-see`/`index-see-also` cross-references) and `<indextermref>` render as small inline chips right where they're authored, in both topic preview and book mode. This is intentionally not a compiled, alphabetically-sorted back-of-book index page — sort order only makes sense for scripts with a stable alphabetic/stroke ordering, so a generated index would be meaningless for e.g. Chinese content; seeing each term inline works the same way regardless of language.
- **Profiling / conditional-processing support** — content carrying `props`/`platform`/`product`/`audience`/`otherprops`/`deliveryTarget`/`base`/`importance`/`rev`/`status` is highlighted (toggleable via **Flags**) and can be hidden by value (**Filter**), matching Oxygen's own conditional-processing display; available both within topic content and, independently, at the ditamap `topicref` level in map/book view, where a topicref's profiling attributes cascade down to its descendant topicrefs
- **Reltable and topicgroup support** — reltables are skipped from the tree; topicgroups render children without adding their own entry
- **Compare with Git Version** — a rendered diff (not a raw text diff) between the working copy and any git revision (HEAD/HEAD~1 shortcuts or a picked revision), with word-level highlighting across paragraphs, lists, and full tables
- **MathML rendering** — `<mathml>`/`<foreign>` formulas render natively in the preview, including an `<mfenced>` compatibility shim so bracket/absolute-value notation from Oxygen's equation editor displays correctly
- **`conref`/`conrefend` range references** — the full run of elements from a `conref` target through its `conrefend` target resolves and renders, matching Oxygen's "reference to range end" behavior
- **Content reuse by key (`conkeyref`)** — `conkeyref="key/elementid"` (or a bare `conkeyref="key"` for a whole topic) looks the key up in the map's key space, follows it to the target topic, and pulls in the referenced element exactly like a direct `conref`; it follows the selected key context, and a `conkeyref` that can't be resolved falls back to a `conref` written on the same element
- **Accessibility** — ARIA roles and labels on toolbar controls and the outline tree
- **Theme-aware** — automatically adapts background and border colors to the current VS Code theme
- **Custom CSS support** — override or extend the default styling with an in-preview theme switcher
- **DITA-OT Transform** — run formal publishing transforms (`html5`, `pdf`, `xhtml`, `markdown`) using a local DITA-OT installation with live log output, cancellable progress, CSS/DITAVAL support, and automatic injection of site-chrome enhancements (sidebar TOC, on-page navigation, code language labels, back-to-top, dark mode)

## Screenshots

_Coming soon — this section is a placeholder pending capture on a real VS Code instance (not producible in a headless sandbox). Suggested shots, in priority order:_

1. Topic reading view next to source, default theme
2. BookMap outline (tree) mode showing numbered chapter/part/appendix badges
3. Book mode with profiling **Flags** highlighting visible
4. Profiling **Filter** panel with a value unchecked (content hidden)
5. Theme dropdown open showing a custom CSS theme applied
6. DITA-OT Transform progress notification + output channel

To add these yourself: open a representative `.dita`/`.ditamap` project, trigger each view, and use VS Code's own screenshot/GIF tooling (or the OS screenshot tool) at a standard width (~1280px) so images stay legible when scaled down in the README.

## Usage

### Open a DITA Topic Preview

**Method 1 — Button:** Open a `.dita` file, then click the **preview icon** (book) in the editor title bar.

**Method 2 — Right-click:** Right-click a `.dita` file in the editor and select **Open DITA Reading View**.

**Method 3 — Command Palette:** With a `.dita` file open, press `Ctrl+Shift+P` and run **Open DITA Reading View**.

**Method 4 — Shortcut:** With a `.dita` file focused, press `Ctrl+Shift+Alt+D`, or `Ctrl+K V` (matching VS Code's own Markdown "open preview to the side" convention).

The preview opens in a new column beside your source editor.

> **Back to source:** while the reading view is focused, the editor title button changes to **Back to DITA Source** — click it (or press the same shortcut / run the same command) to return to the source editor. If the source file is already open in another tab, it is focused and the preview is closed; otherwise the preview tab is reopened in place as a text editor.

### Open a DITA Map Preview

**Method 1 — Button:** Open a `.ditamap` file, then click the **preview icon** (book) in the editor title bar.

**Method 2 — Right-click:** Right-click a `.ditamap` file and select **Open DITA Map Reading View**.

**Method 3 — Command Palette:** With a `.ditamap` file open, run **Open DITA Map Reading View**.

**Method 4 — Shortcut:** With a `.ditamap` file focused, press `Ctrl+Shift+Alt+M`.

> The same two-way toggle applies: inside the map reading view, the title button becomes **Back to DITA Map Source**.

#### Locate in Map

The **In Map** button on a topic's reading view (also **DITA: Locate in Map** in the Command Palette and the context menus) opens a ditamap the topic belongs to in Docsite view, on that topic, so you can see where it sits and what is next to it. An already open map preview is reused.

The map is chosen in this order: the key context map if it contains the topic, the map you last used for this topic, the only map there is. Otherwise you are asked. Submaps are followed up to their root maps. When a map was chosen for you and others also contain the topic, a notification offers **Switch…**; **DITA: Locate in Another Map…** always asks.

In Docsite view the source editor then follows the page: switching to a topic opens its source beside the preview, in a preview tab, while the focus stays in the preview. **Source Follows Page** turns this off and on; it is in the right-click menu of the toolbar's **Source** button and of a sidebar topic, is remembered per map and is on by default. (With VS Code's `workbench.editor.enablePreview` off, each followed topic keeps its own tab.)

The other direction is **Preview Follows Source**, next to it in the same menus and **off by default**: with it on, switching to another topic in the text editor moves the visible Docsite preview of its map to that page (clicking back into the editor you were already in does not). Only a visible preview in Docsite view that contains the topic moves; of several, the one you used last. A hidden preview is left where it is, a topic that is not in the map changes nothing, and it does not follow the cursor, only the tab. Source that the preview opens itself (a conref jump, **Open source**, the **Source** button) does not move it. The two switches are independent and are remembered per map.

#### Outline Mode vs Book Mode vs Docsite Mode

The map preview opens in **Outline (tree) mode** by default, showing the map's hierarchical structure. A single toolbar toggle cycles Outline → Docsite → Book → Outline; its label always names the mode you're currently in. Reopening a map brings back the view it was left in and, in Docsite mode, the topic that was open. A **reload button** (↻) in the toolbar re-renders the preview from scratch. Edits show up in the preview as you type, without saving: that includes referenced files (conref targets, key-definition maps, mapref'd maps, the topics of the book) that are open and modified in another tab.

- **Book mode** renders all referenced topics inline as one continuous document.
- **Docsite mode** renders one topic per page behind a collapsible, resizable sidebar tree — click a sidebar entry (or use the Previous/Next buttons) to switch pages, and use the sidebar's search box to search every topic in the book at once (case-sensitive/regex toggles, jump-to-match with highlight). The `←` / `→` arrow keys turn to the previous / next topic (same as the ‹ › toolbar buttons), except while typing in a box or inside the sidebar tree. The **←/→** toolbar buttons (also the mouse's back/forward buttons) walk back and forward through the topics you visited, restoring your scroll position; `Alt+←` / `Alt+→` are left to VS Code. To edit a topic, right-click it in the sidebar and choose **Open source**, or use the toolbar's **Source** button for the topic being shown; the source opens in a different editor group than the preview. Editing the map or a topic updates the sidebar and page in place, keeping your scroll position and search state.
- **Sidebar keyboard navigation** (Book and Docsite modes) — the topic tree is a single Tab stop: `↑` `↓` move between rows, `→` expands a branch or steps into it, `←` collapses it or steps out to the parent, `Home` / `End` jump to the first / last row, `Enter` / `Space` open a topic or fold a group.

Duplicate topics (same file referenced multiple times) are shown with a skip message rather than being re-rendered.

#### Keys and map references

- `keyref` elements display the value from the matching `keydef`. The keydef map does **not** need to sit next to the root map or be named `keys.ditamap` — any local `.ditamap` referenced via `topicref`, `keydef`, or `mapref` (or found in an ancestor directory) is scanned, and the nearest definition wins.
- **Key context map** (like the *context* in Oxygen's DITA Maps Manager) — when several keydef maps define the same keys with different values (one per brand or product), run **DITA: Select Key Context Map…** (or the key button in the Map Navigator toolbar, next to Select Map, or the `Keys:` item in the status bar) and pick the map every `keyref` should resolve against. The choice applies to all open topics and maps, is remembered per workspace, and replaces the surrounding-maps lookup entirely: only the chosen map's keys (and those of the maps it references) exist, so a key defined only in another brand's map reads as undefined. Each keydef map still shows its own content when opened on its own. Choose *No context* to go back to the default lookup. Go to Definition, the Map Navigator, diagnostics, export and both previews all follow it. A sample lives in `test-dita-file/manual-context/`.
- A `keys` attribute may list several names (`keys="brand company"`); each is defined.
- **`conkeyref`** (content reuse by key) resolves the leading key the same way a `keyref` does — through the effective key space, so the selected key context and "nearest definition wins" apply — then pulls in the addressed element (`key/elementid`), or the whole topic (`key`) when no element id is given, from the key's target file. Per the DITA rule, a `conkeyref` that cannot be resolved (undefined key, key with no target, or addressed element missing) falls back to a `conref` written on the same element, and otherwise keeps its own content; a `conkeyref` cycle between topics is detected and stops. A `keyref` inside content that a `conref` or `conkeyref` pulls in — on the pulled-in element itself or on anything below it — is resolved in the key space of the document that does the pulling, the way DITA-OT resolves it.
- Maps that reference other maps (including “all-in-one” maps whose children live in nested sub-folders) are merged recursively; relative hrefs inside referenced maps are rebased automatically so topics and images resolve correctly.

### Profiling / Conditional Content

Content carrying DITA's `select-atts` group (`props`, `platform`, `product`, `audience`, `otherprops`, `deliveryTarget` — the `filter-atts` member DITA 1.3 added, deprecating the DITA 1.2 `@print` — `base`, `importance`, `rev`, `status`) is highlighted with a small label naming the attribute/value that matched, mirroring Oxygen's own conditional-processing display. Two toolbar buttons control this, available in both topic and map/book preview:

- **Flags** (on by default) — toggles the highlighting on/off without a re-render.
- **Filter** — opens a panel listing every attribute/value combination found in the document as checkboxes; unchecking one actually hides the matching content, for previewing what a given build/audience would see. The panel's **DITAVAL** row loads a `.ditaval` file (**Choose…** / **Change…** / **Clear**): the values it excludes are unticked and greyed out and their content is hidden, exactly as a DITA-OT build with that file would leave it out; hand-picked boxes stay as they were underneath, so clearing the file restores them. The chosen file is remembered per document. A `<prop action="flag">` (with `color`, `backcolor`, `style`, or a text `<startflag>` / `<endflag>`) and a `<revprop>` colour and mark the flagged content in the preview.

In map/book view, a `topicref`'s own profiling attributes (set directly in the ditamap source) cascade down to every descendant `topicref` that doesn't set its own value for the same attribute — a child's own value replaces, rather than merges with, an inherited one. This is a separate scope from a topic's own inline profiling: opening a `.dita` file directly only ever reads that file's own markup, regardless of what any ditamap referencing it says.

### Context Menus

Right-click entries the extension adds or powers, by where you right-click.

**In a `.dita` / `.ditamap` source editor**

| Entry | Applies to | Notes |
| --- | --- | --- |
| Open DITA Reading View | `.dita` | Top level, `Ctrl+K V` |
| Open DITA Map Reading View | `.ditamap` | Top level, `Ctrl+K V` |
| **DITA** submenu → Export as HTML… | both | |
| **DITA** submenu → DITA-OT: Transform Map… | `.ditamap` | |
| **DITA** submenu → Find Maps Referencing This File… | both | |
| **DITA** submenu → Reveal in Map Navigator | both | |
| **DITA** submenu → Locate in Map / Locate in Another Map… | `.dita` | See [Locate in Map](#locate-in-map) |
| **DITA** submenu → Open with Oxygen XML Editor | both | |
| **DITA** submenu → Compare with Git Version… | `.dita` | |

The editor menu also shows **Go to Definition**, **Go to References**, **Peek** and **Find All References**. These are VS Code's own entries; the extension supplies their results for `keyref`, `conref`, `href` and element ids (see [Features](#features)), so they appear wherever VS Code puts them rather than in the DITA submenu.

**In VS Code's file Explorer** (right-click a `.dita` / `.ditamap` file, or a folder)

- Open with Oxygen XML Editor
- Fix Broken References… — also on a folder, which scans just that folder
- Find Maps Referencing This File…
- Reveal in Map Navigator
- Locate in Map / Locate in Another Map… (`.dita`)
- Export as HTML…

**In the DITA Map sidebar tree** (right-click a row)

- Open with Oxygen XML Editor, Reveal in Explorer, Export as HTML… — rows that point to a file on disk
- Copy Title
- Copy Href — rows with an `href` or `keys` (not the root row)
- Find Unreferenced Resources… — root row only
- Expand All / Collapse All

**In the reading views (webview)**

- Right-click a topic in the Book/Docsite sidebar: Open Map in Editor, Open source, Source Follows Page and Preview Follows Source (Docsite), Open with Oxygen XML Editor, Reveal in File Explorer, Find Unreferenced Resources…, Export as HTML…, Copy Title, Copy Href, Expand All, Collapse All.
- Right-click an image (inline or in the enlarged view), in either the topic or the map reading view: Copy Image.

## Custom CSS

You can customize the preview appearance with your own stylesheets. CSS files are loaded into the preview's **Theme dropdown** in the top-right toolbar, letting you switch between themes instantly without re-opening the preview.

### Quick start

1. Create a `custom.css` file next to your DITA files
2. Open/reload any `.dita` or `.ditamap` preview
3. The file appears in the **Theme dropdown** and is applied automatically

> The default theme is always `custom.css` if one exists. If you name it something else (e.g. `my-theme.css`), it still appears in the dropdown — you just need to select it manually the first time.

### How CSS files are discovered

The extension finds CSS files in this priority order:

1. **Auto-discovery (walk-up)** — Starting from your DITA file's directory, the extension walks up toward the workspace root looking for any directory that contains a `custom.css` file. The **closest** such directory and the **workspace root** are both scanned for all `.css` files.

   ```
   my-project/                  ← workspace root (also scanned)
   ├── custom.css               ← found by walk-up at root
   ├── docs/
   │   ├── custom.css           ← closest ancestor wins here (walk-up stops)
   │   ├── themes/
   │   │   ├── rose-pine.css    ← also loaded (same directory as custom.css)
   │   │   └── dawn.css
   │   └── topics/
   │       └── overview.dita    ← your DITA file
   └── maps/
       └── project.ditamap
   ```

2. **Configured directories** — `dita-viewer.cssDirectory` lists additional directories to scan for `.css` files.

3. **Explicit file paths** — `dita-viewer.customCss` lists specific `.css` files (workspace-relative, document-relative, or absolute).

All discovered files appear in the toolbar's **Theme dropdown**. Select any entry to apply it immediately.

### Configuration methods

#### VS Code Settings UI

Press `Ctrl+Shift+P` → search **"DITA Viewer"** to find all settings including `dita-viewer.cssDirectory` and `dita-viewer.customCss`.

#### `settings.json`

```jsonc
{
  // Directories to scan for .css files (auto-discovery runs first)
  "dita-viewer.cssDirectory": [
    "docs/styles",
    "../team-shared/themes"
  ],

  // Explicit file paths (highest priority)
  "dita-viewer.customCss": [
    "my-theme.css",                // workspace-relative
    "docs/styles/published.css",   // workspace-relative
    "../shared/global.css",        // document-relative (relative to the DITA file)
    "C:/team-styles/common.css"    // absolute path
  ]
}
```

`dita-viewer.cssDirectory` and `dita-viewer.customCss` are **resource-scoped**: a value in a workspace folder's `settings.json` applies to the documents inside that folder, which is what you want in a multi-root window where each product keeps its own themes. Set them at the user or workspace level to cover the whole window; a document outside every workspace folder has no folder value to pick up and falls back to those.

### What you can override

Custom CSS is injected **after** the default `media/styles.css` and can override any rule. The default stylesheet defines these CSS variables for easy theming:

```css
:root {
  --color-bg: transparent;           /* page background */
  --color-text: inherit;             /* body text color */
  --color-link: var(--vscode-textLink-foreground);
  --color-border: var(--vscode-widget-border, #ddd);
  --color-code-bg: var(--vscode-textCodeBlock-background, #f8f8f8);
  --color-code-lang-bg: #e0e0e0;
  --color-note-bg: var(--vscode-editor-background);
  --color-note-border: var(--vscode-textLink-foreground);
  --color-table-header-bg: #e8e8e8;
  --color-table-border: #ccc;
  --color-blockquote-border: #ddd;
  --color-related-links-bg: #f5f5f5;
}
```

To override, just set the variable in your CSS:

```css
:root {
  --color-code-bg: #1e1e1e;
  --color-link: #0078d4;
}
```

### Practical examples

#### Minimal: just font and color tweaks

```css
body { font-family: 'Noto Sans SC', sans-serif; }
a { color: #1a73e8; }
pre.codeblock { background: #f5f5f5; border-radius: 6px; }
```

#### Complete page theme

Create a full documentation-style theme by overriding most elements. See the example files in `test-dita-file/fixture/`:

| File | Style |
|---|---|
| `custom.css` | Bright documentation (Oxygen WebHelp style) |
| `custom-doc-web.css` | Full-width web publication theme |
| `custom-doc-modern.css` | Modern dev docs with gradient header |
| `custom-doc-corporate.css` | Corporate intranet with branding |
| `custom-rose-pine.css` | Dark Rosé Pine theme |
| `custom-rose-dawn.css` | Light Rosé Pine Dawn theme |

Open a DITA preview, then use the **Theme dropdown** to cycle through these and see how they look.

#### Templates for Docsite and Book view

The **Template** dropdown in the toolbar (Docsite and Book view) restyles the sidebar and the page of a map and can add a header and a footer around it. The choice is remembered per map. Docsite and Book view can each have their own; until you choose in a view, it follows the other one, and choosing **Default look** in a view keeps that view without a template. Three templates are built in: **Classic Docs**, **Aurora** (banner header) and **Reader** (serif, book-like); each has a light and a dark palette and follows VS Code's colour theme.

To add your own, list one or more folders in `dita-viewer.templatesDirectory`; every sub-folder is a template:

```
my-templates/
  green/
    template.json
    green.css
    resources/        logo, banner, fonts and images the css refers to
```

`template.json`:

```json
{
  "name": { "en": "Green", "zh-cn": "绿色" },
  "css": ["green.css"],
  "header": {
    "logo": "resources/logo.svg",
    "banner": "resources/banner.svg",
    "title": "{title}",
    "tagline": "Product documentation",
    "links": [{ "label": "Support", "href": "https://example.com/support" }]
  },
  "footer": { "text": "© {year} {title}", "links": [{ "label": "Privacy", "href": "https://example.com/privacy" }] }
}
```

- `header` and `footer` are optional and are **data, not HTML**: the extension renders them, so a template cannot add elements or scripts. Text may use `{title}` (the map's title) and `{year}`; links must be `http(s)` or `mailto` (at most 8 each). The header's `banner` becomes its background image.
- A folder with a `<publishing-template>` `.opt` file instead of `template.json` also works for the name, the description, the colour tag, the preview image, the `<logo>` / `<favicon>` and the css list; its `webhelp.*` parameters, `<html-fragments>` and `<html-page-layout-files>` are ignored, and it has no header or footer of the kind above. An `.opt` is taken to be written for the WebHelp-style DOM (see the next section), because that is what an Oxygen publishing template's css is written against; a `template.json` in the same folder wins and can say `"dom": "own"` to keep this extension's own markup.
- The toolbar is not part of the header: in Docsite and Book view it is the page's top bar (`#__topbar`), above the header, so the header can use its whole width.
- Everything a template names must stay inside its own folder.
- Scope your css with `body[data-template="<folder name>"]`. Use `html.vscode-dark body[data-template="…"]` for the dark palette, or mark a dark-only template by using `body[data-template="…"].template-dark` (the class is added when `template.json` sets `"defaultDark": true`). The page structure to target is the extension's own — `.site-nav`, `.site-nav-link`, `#dita-content-root`, `.tpl-header`, `.tpl-footer` — and re-pointing the `--vscode-*` and `--color-*` custom properties on `body` recolours the toolbar, sidebar, notes and code blocks in one go. `media/templates/classic-docs/classic-docs.css` is a complete example. Do not override `content-visibility` rules: Book view relies on them for large maps. Likewise leave links inside `.draft-comment` alone: the review box's light green is only 3.8:1 against a typical link colour, so `styles.css` gives those links the box's own text colour and repeats that rule unlayered and one class stronger than `body[data-template] #dita-content-root a`. A template rule with `!important`, or one aimed at a link state or class of its own, can put the low-contrast colour back.
- Changing `dita-viewer.templatesDirectory` needs the preview reopened before a template's fonts and images load.
- `dita-viewer.templatesDirectory` is resource-scoped like the CSS settings above: a folder's `settings.json` lists templates for the maps inside that folder, so in a multi-root window a folder can carry its own templates without affecting the others.

Sample templates for manual testing are in `test-dita-file/manual/templates/`.

#### WebHelp-style templates (`"dom": "webhelp"`)

A template can declare that its css was written for the WebHelp page structure instead of this extension's own: add `"dom": "webhelp"` to `template.json`, or use an `.opt` descriptor, which implies it. Such a template gets a different page skeleton — top bar, tool bar, three columns (publication toc / topic / on-this-page), page footer — carrying the class and id names a WebHelp template's css reaches for, with the sidebar rows and landing-page tiles carrying both name sets on the same nodes. This is an interface-name compatibility layer written from scratch: no Oxygen css, js, layout file or image is involved, and the extension still renders and owns the page.

The names it emits:

| Region | On every page | When there is something to show |
|---|---|---|
| Page | `body.wh_topic_page`, `#wh_topic_container`, `.wh_content_area` | — |
| Top bar | `header.wh_header`, `.wh_header_flex_container`, `.wh_publication_title`, `.wh_top_menu` | `.wh_logo` (the `.opt`'s `<logo>`) |
| Tool bar | `nav.wh_tools`, `.wh_breadcrumb`, `.wh_right_tools`, `.wh_navigation_links` (`.navprev` / `.navnext`) | — |
| Publication toc | `nav#wh_publication_toc`, `#wh_publication_toc_content`, `li.topicref` | `li.topicref.has-children` / `.active` / `.expanded` |
| Topic | `#wh_topic_body`, `.wh_topic_content` (also carries `.body`) | — |
| On this page | `nav#wh_topic_toc`, `#wh_topic_toc_content` | — |
| Footer | `footer.wh_footer` | — |
| Docsite landing page | — | `body.wh_main_page`, `.wh_tiles`, `.wh_tile`, `.wh_tile_title`, `.wh_tile_text` |

The body text carries the `org.dita.html5` class names: `title topictitle1`…`topictitle6`, `title sectiontitle`, `shortdesc`, `p`, `note note_{type}` with `.note__title` / `.note__body`, `section`, `fig`, `image`, `ul` / `ol` / `li`, `dl` / `dlentry` / `dt dlterm` / `dd`, `q` / `lq` / `cite`, the `hi-d` runs as `ph b` / `ph i` / `ph u` / `ph tt` / `ph sup` / `ph sub` / `ph line-through` / `ph overline`, `table` / `cals-table` / `thead` / `tbody` / `row` / `entry`, the simple-table family `simpletable` / `sthead` / `strow` / `stentry`, `sl` / `sli`, `div` / `bodydiv` / `sectiondiv` / `object`, and `pre codeblock` / `pre screen` / `pre lines` / `pre preformatted` / `pre msgblock` / `figgroup synblk`. Where this extension already had its own token the html5 name is added next to it (`simple-table simpletable`, `body-div bodydiv`, …) rather than replacing it, so existing templates and the built-in stylesheets keep working. [`scripts/webhelp-body-class-diff.md`](scripts/webhelp-body-class-diff.md) is the item-by-item audit against the DITA-OT rule and lists what is still open: the specialisation classes on `body` (`conbody`, …), which depend on the map's root element, the `compact="no"` default tokens (`dltermexpand`, `sliexpand`), and the numbered `fig--title-label` / `table--title-label` caption spans.

Never emitted, whatever the page: `.wh_print_link`, `#wh_toc_button`, `.wh_child_links`, `.wh_related_links` (related links render as `aside.related-links`), `.wh_welcome`, `.wh_tile_shortdesc`, `.wh_main_page_toc`, and the search hooks (`.wh_search_input`, `#searchForm`, …) — there is no search page, index page or print button in the preview to hang them on. `#go2top` is the one exception: the shell emits the button, and `webhelp-compat.css` keeps it `display: none` because nothing wires up the scroll behaviour yet. `webhelp.*` parameters and a template's own js are not implemented either.

`body.wh_main_page` is **additive**: the landing page carries it next to `wh_topic_page`, not instead of it, so the shell rules keep working there. A template that tests the two apart (`body:not(.wh_topic_page)`, say) reads the landing page as a topic page.

Theme and cascade:

- `media/webhelp-compat.css` gives those names a working default layout and is loaded on every map preview. Its theme surface is the 28 custom properties a WebHelp template uses (`--primary-color`, `--header-bg-color`, `--toc-bg-color`, `--tile-bg-color`, `--elevation-shadow`, …), with light and `html.vscode-dark` values — setting only those is enough to recolour the whole shell.
- Cascade order is by `@layer`: `styles.css` in `dv-base`, `webhelp-compat.css` in `wh-compat`, your template css **unlayered**, so it beats both without a single `!important`. Two `styles.css` rules are `!important` deliberately and a template cannot override them: `#wh_topic_body` must not become a scroller, and an empty on-this-page column stays hidden.
- A template's css stays data-safe: `@import` is dropped and `url(…)` is rewritten only when it resolves inside the template folder.

The repository checks this contract from both ends: `src/test/editor/webhelpContract.test.ts` and the shell tests pin the names, and `test-dita-file/manual/templates/webhelp-contract/` is an acceptance template whose css styles the contract by name — `src/test/editor/webhelpContractTemplate.test.ts` asserts every one of its selectors matches markup the real renderer emits, and `npm run test:visual` lays it out in a real Chromium and reads the computed styles back.

#### Dark mode overrides

Your CSS can also provide `.vscode-dark` overrides that activate when VS Code's color theme is dark:

```css
.vscode-dark {
  --color-code-bg: #2d2d2d;
  --color-note-bg: #1e1e1e;
}
.vscode-dark table th { background: #45475a; }
```

### How CSS is injected

1. The default `media/styles.css` is always loaded first
2. Then the custom CSS file content replaces the previous custom style (switching themes is instantaneous — no page reload needed)
3. CSS specificity works normally: rules in your file override the defaults if they have equal or higher specificity

> **Note:** Custom CSS is not subject to the WebView's Content Security Policy, so you can use `@font-face`, custom fonts, background images, etc. External images in CSS must still resolve to accessible paths on disk.

## DITA-OT Transform

Transform your DITA maps to HTML5 (or other formats) using a local DITA-OT installation.

### Prerequisites

- Install [DITA-OT](https://www.dita-ot.org/documentation/installing). The extension does **not** bundle DITA-OT — it detects and runs your existing installation.
- **A Java runtime (JRE/JDK) is required for every transform** — `html5`, `pdf`, `xhtml`, and `markdown` alike, PDF included — because DITA-OT itself is a Java program. The extension neither bundles Java nor starts it directly: it launches `dita`, which then invokes `java`. Two independent things must both hold:
  - **Right version.** DITA-OT 4.x needs **Java 17**. If an older runtime wins the lookup (a common case: a Java 8 JRE on `PATH` and no `JAVA_HOME`), the transform dies with `java.lang.UnsupportedClassVersionError: org/dita/dost/invoker/Main has been compiled by a more recent version of the Java Runtime (class file version 61.0), this version ... only recognizes class file versions up to 52.0` — `61.0` is Java 17, `52.0` is Java 8. Point `JAVA_HOME` at a Java 17 home to fix it (`JAVA_HOME` takes priority over `PATH`, so it overrides a stale Java 8 even if that stays on `PATH`).
  - **Reachable.** Java has to be found via `JAVA_HOME` (i.e. `%JAVA_HOME%\bin\java.exe` exists) or, failing that, `java.exe` on `PATH`. Having Java installed but neither wired up fails up front with `'"java.exe"' is not recognized…` (Windows exit code 9009). If you set `JAVA_HOME` or edit `PATH`, **restart VS Code** afterward — the transform's child process inherits the environment VS Code was launched with.

> Note: this is about the **DITA-OT Transform** command only. The built-in **Export as HTML** (self-contained `.html`, rendered by the extension itself) needs neither DITA-OT nor Java.

### Detection priority

1. **Setting** — `dita-viewer.ditaOtPath` configured in VS Code settings (absolute path to DITA-OT directory)
2. **Environment** — `DITA_HOME` environment variable pointing to the DITA-OT root
3. **PATH** — `dita` (or `dita.bat` on Windows) found in system PATH

### Troubleshooting

The transform runs `dita.bat`, which locates Java the same way every time: `%JAVA_HOME%\bin\java.exe` first, else `java.exe` on `PATH`. Almost every failure is one of these two — and both are about your machine's Java, not this extension:

| Log shows | Cause | Fix |
|---|---|---|
| `'"java.exe"' is not recognized …` / `Process exited with code: 9009` | No Java reachable via `JAVA_HOME` **or** `PATH` | Install a Java 17 runtime, then set `JAVA_HOME` to it (or put its `bin` on `PATH`) |
| `UnsupportedClassVersionError … class file version 61.0 … only recognizes … 52.0` | An older Java (8/11) is being picked up instead of 17 | Set `JAVA_HOME` to a Java 17 home — it beats the `PATH` entry |

After changing `JAVA_HOME` or `PATH`, **quit VS Code completely and relaunch it** (closing the window / *Reload Window* is not enough). The transform spawns `dita.bat` as a child of the VS Code process, so it inherits whatever environment VS Code had when it started — the new value is invisible to it until VS Code is restarted from a context that has the change. Verify the version you're actually handing to DITA-OT with `"%JAVA_HOME%\bin\java.exe" -version` (should print `17.x`).

> A Java 17 that ships inside another app (e.g. an IDE's bundled `jre`) works as a `JAVA_HOME` target, but depending on it is fragile — that app can move or drop it on update. A standalone JDK/JRE 17 is the durable choice.

### Usage

Open a `.ditamap` file (or a `.dita` topic inside a map project), then:

1. Press `Ctrl+Shift+P` and run **DITA-OT: Transform Map…**
2. Select a **transtype** (`html5`, `pdf`, `xhtml`, `markdown`)
3. (Optional) Select a **CSS file** to pass to DITA-OT via `args.css` — the extension scans the map directory and workspace root for `.css` files
4. (Optional) Select a **DITAVAL filter file** to apply conditional processing
5. Select which **site-chrome enhancements** to inject into the output (all enabled by default):
   - **Nav toolbar** — prev/next page navigation + section collapse/expand + back-to-home button
   - **Sidebar TOC** — fixed left sidebar with the full topic tree (highlights current page)
   - **On-page TOC** — right-side floating heading navigation with smooth-scroll
   - **Code language labels** — language label at top-right of code blocks; click to copy code
   - **Back to top** — floating back-to-top button at bottom-right
   - **Dark mode** — light/dark toggle with `prefers-color-scheme` auto-detection
6. The transform runs with a cancellable progress notification and live log output in the **DITA-OT Transform** output channel
7. On completion:
   - `html5` / `xhtml` output is enhanced with all selected site-chrome features and opened in your browser
   - `pdf` / `markdown` output opens in the file manager

Output is written to `out/<transtype>/` alongside your map file. If the directory already contains files, you'll be prompted before overwriting.

#### CSS support

When transforming to `html5` or `xhtml`, you can select a CSS file that gets passed to DITA-OT via `args.css`, `args.cssroot`, `args.copycss`, and `args.csspath`. The extension scans the map's directory and the workspace root for `.css` files and presents them in a QuickPick. This lets you control the formal published output's appearance without manually editing DITA-OT configuration.

#### DITAVAL filter support

You can optionally select a `.ditaval` filter file during the transform flow. When chosen, it's passed to DITA-OT via `--filter`, enabling conditional content filtering (profiling) during the formal publish.

#### PDF output customization

The `pdf` transtype runs through DITA-OT's default `org.dita.pdf2` pipeline (Apache FOP + XSL-FO). The extension passes a bundled customization folder via `customization.dir` (`media/pdf-customization/`) so a few default behaviors get fixed without touching your local DITA-OT installation or installing a plug-in:

- **Images fit the page.** `scale` is applied first (then an explicit `width` / `height`); a tall portrait image without either is narrowed to 60% of the column so a phone-shaped screenshot does not fill a page; anything still wider than the column or taller than 80% of the body height is shrunk proportionally. Images are never enlarged beyond what the author asked for. The extension reads the image sizes itself before the transform (XSLT cannot); images in table cells, or ones it could not measure, are scaled down to the column width only.
- **Inline `<codeph>`** gets a light background so it reads differently from surrounding prose.
- **Body page numbering restarts at 1.** By default the body's arabic page counter keeps running from the roman front matter, so the first body page is numbered `4` (or whatever) instead of `1`. The customization resets the first body page sequence to start at 1, so the footer page number, the cross-references that cite it ("see page N"), and the PDF reader's page label all read `1` on the first body page. The front matter (cover, TOC) is numbered in lowercase roman (`i`, `ii`, `iii`, …) — the cover included, which DITA-OT otherwise leaves as arabic `1` — and for a bookmap only the first chapter resets (later chapters keep counting). No blank page is added (see "No blank pages between chapters" below).
- **Chapter opener pages are clean (bookmaps).** DITA-OT paints a large bordered "Chapter N" band above each chapter title, then opens the chapter with a two-column "in this chapter" mini-TOC (a bulleted list of the chapter's child topics) that also forces a page break. The band wraps badly for CJK (the number sits in a block that splits `第 N 章` across three lines), so it is replaced by the same label on a single plain line (`Chapter 1`, `第 1 章`, `Appendix A`); the mini-TOC is switched off entirely (`chapterLayout` is fixed to `BASIC`, so an `args.chapter.layout` passed to DITA-OT has no effect), so a chapter opens with its title and its own intro and first topic flowing on the same page — no child-topic list. Appendices, parts and notices follow the same layout.
- **No repeated chapter label.** If a chapter title (or `@navtitle`) already starts with the label DITA-OT would add — for example `<chapter navtitle="第 1 章 产品简介">`, typed so the HTML outputs show a number — the label is not printed again above the title or as the table-of-contents prefix (it would read `第 1 章 第 1 章 产品简介`). Matching ignores spaces (`第1章` = `第 1 章`) and does not confuse `Chapter 1` with `Chapter 10`.
- **No blank pages between chapters.** DITA-OT pads every bookmap page sequence to an even page count (`force-page-count="even"`), which leaves an empty page after each chapter with an odd number of pages, and after the cover and the table of contents. The customization uses `no-force` instead, so pages run on without gaps. A chapter may therefore open on a left-hand page in a duplex printout.
- **Backmatter lists use arabic page numbers.** A table of contents, list of figures or list of tables in `<backmatter>` comes after the body, so it is numbered in arabic (`11`, `13`, …) and continues the body's count; DITA-OT's default would print it in lowercase roman (page 895 as `dcccxcv`). Lists in `<frontmatter>` stay roman. The rule is positional: a list placed after any chapter/part/appendix is arabic even if it was written outside `<backmatter>`.
- **English next to Chinese punctuation stays serif.** For `zh-CN` documents the customization also ships its own character-set config, so the English inside `正交性（Orthogonality）` is set in Times New Roman like the rest of the Latin text instead of the CJK font's Latin glyphs.

A very long, space-free `<codeph>` string (e.g. a long package path) can still overflow the column — that's a known, deliberate gap pending a real-world check of how often it matters.

#### Site-chrome enhancements

For `html5` / `xhtml` output, the extension automatically injects a **navigation toolbar**, **sidebar TOC**, **on-page heading navigation**, **code language labels with click-to-copy**, **back-to-top button**, and a **dark mode toggle**. All features are opt-out — deselect any you don't need during the QuickPick step, or re-enable them on subsequent transforms. The enhancements are written directly into the DITA-OT output directory as `dita-viewer-chrome.js`, `dita-viewer-chrome.css`, and (if dark mode is enabled) `dita-viewer-dark.css`, then linked into every HTML file.

## Known limitations

These are deliberate gaps in the preview's DITA support or known behavioural
edges, recorded here so you know what to expect. Each entry cites the source
location for verification.

### Content reuse

- **conref / conkeyref chains stop at 10 hops.** A `conref` or `conkeyref` whose
  target carries its own reference (A → B → C) is followed to the end, across
  files, each hop resolved relative to the file that holds it. A chain deeper
  than 10 hops, or one that loops back on itself, falls back to the first hop;
  a hop that cannot be resolved ends the chain at the last element that could.
  (`@dita-viewer/core`, `render/renderer.ts`, `followConrefChain`)

- **A conkeyref through an external keydef that uses a relative path is still
  checked as a local file.** The broken-reference hint skips a key whose `href`
  is a URL, an absolute path or a `.html`/`.htm`/`.pdf` file, but the key space
  does not record a keydef's `scope` or `format`, so a `scope="external"` key
  written as a relative path ending in `.dita` (a topic in another package) can
  show a "target file does not exist" hint although the reference is fine.
  Recording `scope` and `format` on the key definition would remove it.
  (`@dita-viewer/core`, `editor/conkeyref.ts`, `diagnoseConkeyref`)

- **A keyref inside conref-pulled content gets no CJK spacing.** The bundled
  DITA-OT plugin (`com.dita-viewer.cjk-spacing`) runs at
  `depend.preprocess.conrefpush.pre` — before conref content is pushed in —
  so a keyref boundary that only becomes visible after conref resolution is
  not detected. This applies to the DITA-OT transform path; the preview
  resolves keys in child nodes normally.
  (CHANGELOG 1.0.9 feature note, `media/dita-ot-plugins/com.dita-viewer.cjk-spacing/plugin.xml:17`)

### Conditional processing (DITAVAL)

- **Export as HTML applies only a `.ditaval`'s exclusions.** It asks which file
  to use and leaves the excluded content and key definitions out. Values unticked
  by hand in the Filter panel are not applied, and flags are not drawn.
  (`@dita-viewer/core`, `COVERAGE.md`, "Single-topic preview with a profile / DITAVAL filter")

- **Flags are drawn in the preview only, and in part.** Flags that name an
  image (`imageref`), `changebar` and `passthrough` are not drawn, and the
  outline rows do not show flags. Where several flags apply to one element the
  preview draws one merged flag (the first colour in file order, or the
  `<style-conflict>` colour), where DITA-OT wraps the content once per flag.
  (`@dita-viewer/core`, `profiling.ts`, `ditavalFlagFor`)

- **A props specialization the DITAVAL never names is not read.** The preview
  learns which attribute names to filter on from the `<prop att>` values in the
  file, not from the topic's `@specializations` as DITA-OT does. A
  `<prop action="exclude"/>` with no `att` therefore keeps a directly written
  `region="eu"` that no rule mentions, where DITA-OT would exclude it.
  (`@dita-viewer/core`, `profiling.ts`, `ditavalProfileAttrs`)

### Key scope

- **Map titles and navigation names still look keys up by name alone.** A topic's
  `keyref` and `conkeyref` resolve in the key scope the topic sits in: in Book
  and Site view the scope of the topicref that placed it, in the standalone
  preview the scope of the first topicref in the map that publishes the file
  (the root scope when none does, as DITA puts a topic no map publishes). The
  keys shown in a map's own titles and navigation names (the DITA Map tree,
  the template navigation, Find All References) and in the Diff view are still
  read from one flat table, so a bare `k` there finds the first definition of
  `k` in document order. Write the qualified name (`a.k`) where two scopes
  define the same key and that surface matters.
  (`@dita-viewer/core`, `editor/keySpace.ts`, `KeyScopeIndex`)

### Locate in Map

- **Only the first occurrence is shown.** A topic that a map references more than once, or in different key scopes, is located at its first occurrence: the Docsite view identifies a page by its file path alone. (`src/editor/mapViewState.ts`, `sitePage`)
- **Only maps in the open workspace are searched** (up to 1000, `node_modules` excluded), plus the key context map. A reference that is resource-only (such as a `keydef`) does not make a map a candidate.

### Custom DTDs and specialization

- **External DTDs are not loaded.** The parser strips the `<!DOCTYPE>`
  declaration after resolving only the internal entity subset (`&name;` →
  declared value); external parameter entities and DTD element declarations
  are not fetched. Tags outside the built-in `standardTagMap` / `baseTypeMap`
  fall through with an empty `baseType`, so a custom domain element is rendered
  as a generic wrapper rather than a specialization of a known type.
  (`@dita-viewer/core`, `parser/ditaParser.ts:204`)

- **A specialized element needs `@class` in the source.** Without a DTD the
  preview has nothing but the element's own `@class` to learn its ancestry
  from. When `@class` is there (`class="- topic/ph hi-d/b my-d/mybold "`), the
  element renders like the most specific standard element it names; a
  specialization that omits `@class` (relying on a DTD to supply it) is not
  supported and renders as a generic wrapper.

- **`subjectScheme` classification is not used for rendering.** The preview
  resolves `baseType` from the `class` attribute against a fixed hierarchy
  table; custom `SubjectScheme` vocabularies that would map a class to a
  domain-specific renderer are ignored.

### Diff / compare view

- **Both sides render with the current key map and conref targets.** The
  Git-compare resolves `@keyref` / `@conref` using the workspace's *present*
  `keyMap` and target files, not a historical snapshot. A topic whose text is
  unchanged but whose resolved content shifted (because a keydef map or a
  conref target was edited) appears without a diff marker; a changed target
  makes the referencing topic's "old" side look different from what it
  actually looked like at that commit.
  (`src/editor/ditaDiffProvider.ts:212`, `buildKeyMap(docUri)`)

### Workspace trust and virtual workspaces

- **Three commands need a trusted workspace:** *Transform with DITA-OT…*,
  *Open in Oxygen*, and *Compare with Git Version* — they spawn external
  programs. In an untrusted workspace they show a warning with a
  **Manage Workspace Trust** button instead of running. Reading views,
  the Map Navigator, previews, and the checks remain available.
  (`src/editor/workspaceTrust.ts:23`, `EXECUTION_GATED_COMMANDS`)

- **Virtual workspaces are not supported.** The extension reads maps, topics,
  and media from the local file system (fs/path APIs); previews, navigation,
  and checks cannot function without it. Declared in the manifest:
  `"virtualWorkspaces": { "supported": false }`.
  (`package.json` → `capabilities`)

### Templates

- **A WebHelp-style template is matched by interface names, not by output
  equality.** With `"dom": "webhelp"` the page carries the class and id names a
  WebHelp template's css reaches for, but it is not Oxygen's output: no Oxygen
  css, js, layout file or image is involved, the search and index pages, the
  `webhelp.*` parameters and a template's own js are not implemented, and some
  hooks are never emitted (see WebHelp-style templates above). Expect a real
  Oxygen template's css to apply where it names those hooks and to be silent
  elsewhere, not to reproduce a WebHelp build pixel for pixel.
- **A template's css without `"dom": "webhelp"` targets this extension's own
  DOM** (`.site-nav`, `.site-nav-link`, `#dita-content-root`,
  `body[data-template="…"]`, …), which is not WebHelp markup; a template written
  for WebHelp selectors needs the flag.
  (see Custom CSS → Quick start above, and `package.json` templatesDirectory docs)

### Rename / reference updates

- **Reference updates on rename only work for renames initiated within VS Code.** External renames (e.g. `git mv`, terminal `mv`) are not detected — run **DITA: Fix Broken References…** afterwards: it finds the references that are broken now and offers the file each one probably meant. A target is matched by file name only, so a file renamed to a different name is reported (in the Output panel) rather than guessed at.
- **Files that are not valid UTF-8 are not rewritten.** Rename reference updates, **Fix Broken References…** and its Quick Fix skip files whose bytes are not valid UTF-8 (for example a topic saved as GBK) and warn which files were skipped, so the text and encoding of those files stay untouched. A rename names only the skipped files that may mention what was renamed.
- **A missing file inside a git submodule is not repaired by name.** A target under a folder declared in `.gitmodules` is listed in **Fix Broken References…** with a warning, never preselected or applied, and its Quick Fix is not offered, because the file belongs to another repository.

## Localization

The extension ships in **English** and **Simplified Chinese** (zh-cn). There is no language setting — the UI language automatically follows your VS Code display language (which itself defaults to your system language). If VS Code runs in a language this extension doesn't ship, everything falls back to English.

Two layers are localized, both driven by the standard VS Code l10n mechanism:

| Layer | What | Files |
|---|---|---|
| Manifest | Command titles, view names, configuration descriptions | `package.nls.json` + `package.nls.<locale>.json` |
| Runtime | Notifications, QuickPicks, webview toolbar/search UI | `l10n/bundle.l10n.json` + `l10n/bundle.l10n.<locale>.json` |

One deliberate exception: **note labels** (`<note type="warning">` → "Warning" / "警告") follow the *document's* `xml:lang` attribute, falling back to the UI language when the document declares none — matching how DITA-OT itself picks note labels at publish time.

### Adding a language

1. Copy `l10n/bundle.l10n.json` to `l10n/bundle.l10n.<locale>.json` and translate the values (keys are the English source strings; keep `{0}`/`{1}` placeholders intact).
2. Copy `package.nls.json` to `package.nls.<locale>.json` and translate the values.
3. Run `npm run check:l10n` to verify the new catalog covers every string used in the source, then reload VS Code with the matching display language installed.

No code changes are needed — catalogs are discovered by file name.

## Installation

### From VSIX

1. Download the latest `.vsix` from the [releases page](https://github.com/aREversez/VS-Code-DITA-Viewer/releases)
2. In VS Code, press `Ctrl+Shift+P` → **Extensions: Install from VSIX...**
3. Select the `.vsix` file

### From source

```bash
git clone https://github.com/aREversez/VS-Code-DITA-Viewer.git
cd VS-Code-DITA-Viewer
npm install
npm run build
```

Then press `F5` in VS Code to launch the Extension Development Host, which loads `dist/` straight from this checkout. To install the build into the VS Code you actually use, see [Installing the package into a local VS Code](#installing-the-package-into-a-local-vs-code).

## Development

```bash
npm run build          # Build (production)
npm run build:dev      # Build (development, with source maps)
npm run watch          # Watch mode
npm test               # Run unit tests
npm run test:e2e       # Run end-to-end tests
npm run lint           # Lint source
npm run format         # Format with Prettier
npm run check:l10n     # Verify i18n catalogs match strings used in source
npm run verify         # typecheck + lint + build + the checks above + npm test
npm run package        # Package the built extension to output/<name>-<version>.vsix
npm run vsix:install   # Install the newest output/*.vsix into the local VS Code
npm run package:install  # build + package + install, for checking a real install
npm run playwright:install  # Download Chromium for the visual check (once)
npm run test:visual    # Render each template in a real Chromium, assert computed
                       # style and write test-visual/__screenshots__/*.png
```

`npm run test:visual` is deliberately outside `npm test` and `npm run verify`: it
needs the downloaded browser and is slower. It loads the same HTML the preview
builds (via `buildTemplateSnapshotHtml`) into a plain Chromium page, because the
`@vscode/test-electron` harness can only read what the extension handed the
webview, not a live computed style. It is not a pixel diff — the screenshots are
for a person to look at, and the assertions are the automated part, including the
WebHelp-style contract (see WebHelp-style templates above).

### Manual testing in the development host

Press `F5` (**Run Extension**) and the development host opens on the repository folder, because `.vscode/launch.json` passes `${workspaceFolder}`. That is what makes the repository's own `.vscode/settings.json` apply: it points `dita-viewer.templatesDirectory` at `test-dita-file/manual/templates` and `dita-viewer.customCss` at `test-dita-file/fixture/custom.css`, so the smoke-test templates and themes show up in the preview toolbars.

Both are workspace-folder-level values, so a host opened on a subfolder (say `test-dita-file/manual`) reads them as empty — and then the Template dropdown lists only the built-ins, silently. Nothing is logged in that case: the diagnostic for a template folder reports an entry that resolves to no folder, and there is no entry at all. If templates or CSS you configured do not appear, check the host is opened on the repository root, or move the value to your user settings as an absolute path.

### Packaging

```bash
npm run package        # mkdir output, then vsce package --no-dependencies --out output/
```

The `.vsix` file name is derived from the `name` and `version` fields in `package.json` (e.g. `output/dita-viewer-1.1.0.vsix`). `npm run check:package` packages again and asserts the archive's contents (required assets present, `src/**` and the fixtures absent), which is the gate to trust before publishing a build.

#### Installing the package into a local VS Code

`npm run package:install` builds, packages and installs in one step. `npm run vsix:install` installs the newest `output/*.vsix` as it stands — no rebuild, no repackage — which is what you want after a packaging run, or when re-checking an archive someone sent you.

The install does not trust `code` on `PATH`. On a machine where another VS Code-derived IDE sits earlier on `PATH` (its own bundled `code.cmd`), that shim installs the extension into the wrong application without failing, so `scripts/install-vsix.cjs` probes the standard Microsoft VS Code locations first — `%LOCALAPPDATA%\Programs`, `%ProgramFiles%`, `%ProgramFiles(x86)%` on Windows; `/Applications/Visual Studio Code.app/Contents/Resources/app/bin` on macOS; `/usr/share/code`, `/usr/bin/code`, `/snap/bin/code` on Linux — and only falls back to `PATH` with a warning. The CLI it picked is printed as the first line, so the target is verifiable at a glance. Point it at another installation with `VSCODE_CLI`:

```powershell
$env:VSCODE_CLI = "$env:LOCALAPPDATA\Programs\Microsoft VS Code Insiders\bin\code-insiders.cmd"
npm run vsix:install
```

`VSIX_PROFILE` installs into a named [profile](https://code.visualstudio.com/docs/configure/profiles) instead of the default one, so a test build does not touch your everyday settings:

```powershell
$env:VSIX_PROFILE = "dita-dev"
npm run package:install
```

`node scripts/install-vsix.cjs --dry-run` prints the CLI path and the vsix it would install, then stops — worth a look when the target matters and before anything changes.

Installation passes `--force`, so a rebuild at an unchanged version replaces the installed copy instead of being refused as already installed; iterating does not require a version bump. The script then reads the version back with `--list-extensions --show-versions` and prints it, so the reported line is the installed state rather than `code`'s exit code.

One step stays manual, because VS Code exposes no CLI to reload a window: run **Developer: Reload Window** in the target window to load the new build. A same-version reinstall can also hit a locked file while that window is open on Windows — close VS Code and run the install again if that happens.

The same flow is available from the command palette as the `vsix: build + package + install` task in `.vscode/tasks.json`.

## Project Structure

```
src/
├── extension.ts              # Extension entry point, command registration, DITA-OT transform flow
├── editor/
│   ├── DitaViewerProvider.ts # CustomTextEditorProvider for .dita files (scroll sync, key map)
│   ├── MapViewerProvider.ts  # CustomTextEditorProvider for .ditamap files (outline, book and docsite mode)
│   ├── ditaRenderUtils.ts    # Shared pure rendering utilities (no vscode dependency)
│   └── ditaOtUtils.ts        # DITA-OT detection, argument building, log classification
├── parser/
│   ├── ditaParser.ts         # SAX-based DITA XML parser (parseXml/parseDita/parseDitamap)
│   ├── domTypes.ts           # DitaNode, DitaElement, DitaDocument types
│   ├── standardTagMap.ts     # Tag → DITA type mapping for topics
│   └── mapTagMap.ts          # Tag → DITA type mapping for maps
├── render/
│   ├── renderer.ts           # Recursive DitaNode → HTML engine
│   ├── baseTypeMap.ts        # Rendering functions per DITA base type
│   └── mapTypeMap.ts         # Map tree renderer (renderMapDocument, collectMapEntries)
├── test/                     # Unit tests (parser, render, editor utilities)
├── test-e2e/                 # End-to-end tests (@vscode/test-electron)
└── test-visual/              # Real-Chromium template checks (npm run test:visual)
media/
├── styles.css                # Default preview stylesheet (@layer dv-base; included in VSIX)
├── webhelp-compat.css        # WebHelp-style DOM base sheet (@layer wh-compat)
├── icons/                    # Editor title bar + extension icons
└── transform-assets/         # Site-chrome JS/CSS injected into DITA-OT output
l10n/                         # Runtime translations (en + zh-cn)
test-dita-file/               # Sample DITA project used for manual testing and e2e fixtures
├── fixture/                   #   generic DITA-element/keyref/conref smoke-test set + custom CSS theme examples
└── manual/                    #   realistic multi-topic user-manual fixture (docsite mode, keyref rebrand, etc.)
    └── templates/             #   manual-test templates, incl. the WebHelp contract acceptance template
```

## License

MIT
