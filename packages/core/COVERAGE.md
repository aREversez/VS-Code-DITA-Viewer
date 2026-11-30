# DITA coverage

What `@dita-viewer/core` does with each DITA feature, and the test that shows it. The table is part of the
Phase 2 exit criteria (`DESIGN.md` 4.8, item 5): a row without a status, or a `partial` / `unsupported` row that
does not say what is missing, is a defect in this file.

Statuses: **supported** (a passing test pins it), **partial** (works for the common case, the gap is stated),
**unsupported** (not done; stated whether it is planned), **unverified** (not yet probed; the step that will probe it; none is left),
**out of scope** (decided not to do).

Measured at core 0.4.0. Tests are under `packages/core/test/`; the probes written for this table are in
`coverage/referenceResolution.test.ts`, where a skipped test states the behaviour DITA 1.3 asks for and the step
that switches it on (none is left).

## References and reuse

| Feature | Status | What is missing / notes | Evidence |
| --- | --- | --- | --- |
| `xref` with `keyref` to a key that defines an `href` | supported | | `coverage/referenceResolution`: "makes the xref a real link" |
| `xref` + `keyref`: link text from the key's `linktext` | supported | | `coverage/referenceResolution`: "takes the link text from the key's linktext" |
| `xref` + `keyref`, no content, key with no text | supported | The link text is the target topic's title, or the href when the target has none, as for a direct `href`. A key with no `href` and no text stays an unresolved reference. | `coverage/referenceResolution`: "with no content and no key text" |
| `xref` + `keyref` to a key with no `href` and no `linktext` | supported | Rendered as an unresolved keyref, marked. | `coverage/referenceResolution` |
| `image` + `keyref` to a key that defines an `href` | supported | The key's href is rebased from the defining map to the topic; an `href` on the image wins. An empty image (no text, no `<alt>`, no `@alt`) takes the key's text as alt text (DITA 1.3 §2.3.4.9). Detail: the text is the key's keyword, linktext, navtitle or shortdesc in that order, as everywhere in core; the spec names linktext for an image. | `coverage/referenceResolution`: "keyref on image" |
| `conref` (element, same or other file) | supported | | `render/renderer.test.ts`, `editor/renderContext.test.ts` |
| `conref` + `conrefend` (range of siblings) | supported | Same parent only (the restriction is documented in `editor/refResolvers.ts`). | `coverage/referenceResolution` |
| `conkeyref` | supported | A resolvable `conkeyref` wins over a co-located `conref`; cycles terminate. | `editor/conkeyrefRender.test.ts` |
| `conref` / `conkeyref` chains | supported | Followed hop by hop, each hop's own file deciding its relative paths; cycles terminate. | `editor/conkeyrefRender.test.ts` ("cycles") |
| Key scopes: qualified and bare names | supported | | `coverage/referenceResolution`, `editor/keyScopeRender.test.ts` |
| Key scopes: a topic published in several scopes | partial | The preview takes the first scope that publishes the topic; book and site take the scope of the position. | `editor/keyScopeRender.test.ts` ("published in two scopes takes the first", "explicit scope wins") |
| `mapref` (nested, with rebasing of hrefs) | supported | | `mapRender.test.ts`, `coverage/referenceResolution` |
| `mapref` cycle | supported | Expansion stops at the repeat. | `coverage/referenceResolution` |
| Keys inside content pulled in by `conref` / `conkeyref` | supported | A `keyref` on the pulled-in element itself, on anything below it, through a `conkeyref`, and at the end of a chain: `keyword`, `ph`, `xref` (link and link text, or the unresolved marker) and `image`, resolved in the key space of the document that pulls the content in, and spaced around CJK text like content written there. Rendered the same as the same markup written directly. The CHANGELOG 1.0.9 line that says otherwise was true before `b6c3d26` (1.0.11) and is history; the README's "no CJK spacing" limitation belongs to the DITA-OT plugin, not to the preview. | `coverage/keysInPulledContent` (18 cases, all fail when pulled-in content loses its `@keyref`); `render/renderer.test.ts`: "keyref on a conref target" |

## Filtering and flagging

| Feature | Status | What is missing / notes | Evidence |
| --- | --- | --- | --- |
| DITAVAL `include` / `exclude` on `props`, `platform`, `product`, `audience`, `otherprops`, `deliveryTarget` | supported | | `profiling.test.ts` |
| DITAVAL global default (a `<prop action="exclude"/>` with no `att`) | supported | The default for every value the file does not mention, on every attribute a DITAVAL acts on; an explicit rule or an attribute's own default beats it; `base`, `importance`, `rev` and `status` stay out of reach; an element with no profiling values is left alone. The last one in a file wins and its `val` is ignored, as in DITA-OT (`DitaValReader.readProp`, the `DEFAULT` key). Read into `Ditaval.defaultAction`, apart from `rules`, and handed to the webview as `defaultAction`. Only `exclude` changes anything. Not checked: a second one in a file, which the spec calls an error (structural validation is out of scope, DESIGN 4.9). Limit: a specialization is known from the names the DITAVAL mentions, not from the topic's `@specializations` as DITA-OT does, so a directly-written `region="eu"` the file never names is not read; with a global default that is the one place the preview keeps what DITA-OT would exclude. | `profiling.test.ts` ("the global default of a .ditaval", "reads a prop with no att"), `analysis/ditavalAgreement.test.ts`, extension `profilingFilterDitaval.test.ts` ("global default" cases, in the table that compares the script with `isExcluded`), `ditavalPayload.test.ts` |
| DITAVAL `exclude` of a props specialization written as its own attribute (`region="emea"`) | supported | Completeness, book and site pruning (`pruneExcluded`), and the preview (topic, outline rows, book, site) all read the attribute a `<prop att>` names beyond the ten: the renderer stamps it (`extraProfilingAttrs`, from `ditavalProfileAttrs`) and the Filter panel hides on the stamp. Choosing or clearing a DITAVAL that names other attributes re-renders the content. Export as HTML takes no filter (see the single-topic row). | `analysis/ditavalAgreement.test.ts`, `profiling.test.ts` ("a props specialization written as its own attribute", "single-topic preview filter"), `render/profilingExtra.test.ts`, `render/profilingExtraMap.test.ts`, extension `profilingFilterDitaval.test.ts`, `mapBook.test.ts` |
| DITAVAL filtering on `base`, `importance`, `status` | supported (as not filtering) | Not conditional-processing attributes; a `<prop>` naming one is invalid and both the preview and the completeness check ignore it. | `analysis/ditavalAgreement.test.ts`, `profiling.test.ts` |
| DITAVAL filtering on `rev` | **unsupported** | The spec filters revisions through `<revprop action="exclude">` (row below), not through `<prop>`; a `<prop att="rev">` is invalid and both readers ignore it. | `analysis/ditavalAgreement.test.ts`: "a filter on rev", `profiling.test.ts` |
| DITAVAL `flag`: `color`, `backcolor`, `style`, text `<startflag>` / `<endflag>` | partial | Core reads them (`parseDitaval`, `DitavalRule.flag`) and resolves the flag an element carries (`ditavalFlagFor`: the rule of each value, else the attribute's own; flags of all values and attributes united; `<style-conflict>` applied). The topic, book and site preview draws it: color and background inline, style as DITA-OT's `flag__style--*` classes (`double-underline` written as the valid `underline double`), start / end text before / after the element's content. Limits: the preview only (Export as HTML takes no DITAVAL; outline rows and the Obsidian preview do not draw flags); DITA-OT writes one wrapper per flag, here one merged flag (first color in file order when no conflict color is set); colors are a name or `#hex`, styles one of bold, italics, underline, double-underline, overline, anything else is dropped; a flag on a value whose own rule is `exclude` / `include` / `passthrough` does not apply. | `profiling.test.ts` ("flags of a .ditaval"), `platform/tripwire.test.ts`, extension `profilingFilterDitaval.test.ts` ("DITAVAL flags", with the table that compares the script with `ditavalFlagFor`), `ditavalPayload.test.ts`; checked once by hand in Chromium against `media/styles.css` |
| DITAVAL `flag` with `imageref`, `changebar`, `add-outputclass`; `passthrough` | **unsupported** | Images in flags are not loaded, `changebar` is print only, `add-outputclass` is DITA-OT's own; `passthrough` is read and changes nothing (it never removes content). Not planned. | `profiling.test.ts` ("does not read a startflag that names an image") |
| DITAVAL `<revprop>` and `<style-conflict>` | partial | A `<revprop val action="flag">` is a flag rule on `rev` (as `DitaValReader.readProp`), drawn like any flag; `<style-conflict>` gives the color two disagreeing flags fall back to. A revprop's actions are include, passthrough and flag (DITA 1.3.2 ditaval-revprop), so only flag draws anything; with no `val` it is the default for any `rev` value, and a value's own revprop wins over it. The flag limits of the row above apply. | `profiling.test.ts` ("reads a revprop", "reads a revprop with no val", "reads style-conflict", "style-conflict (FilterUtils.checkConflict)"), extension `profilingFilterDitaval.test.ts` ("revprop", "conflict colors") |
| Single-topic preview with a profile / DITAVAL filter | supported | In the extension the filter is not a render parameter: the renderer stamps `data-profile-keys` and the webview script hides what `isExcluded` says, in the topic, book and site preview alike (Book and Site renders get no filter). Core's `renderBookXml` / `renderSiteXml` do take a `filter` and prune with `pruneExcluded`, for a host that wants a filtered build; both routes keep the same elements. "Export as HTML" (topic and map) takes no filter, so it ignores the panel's DITAVAL and hand-picked values; recorded, not changed. | `profiling.test.ts`: "single-topic preview filter", `src/test/editor/profilingFilterDitaval.test.ts` |

## Not in scope

| Feature | Status | Notes |
| --- | --- | --- |
| Structural validation (DTD, RELAX NG, Schematron) | out of scope | The engine reports well-formedness and tag balance, and the completeness checks; it does not validate against a grammar (`DESIGN.md` 4.1, decision 3 in 4.9). |
| Reproducible `imagemap` ids | out of scope | `DESIGN.md` 3.8 stays valid; revisit only if a host needs it. |
