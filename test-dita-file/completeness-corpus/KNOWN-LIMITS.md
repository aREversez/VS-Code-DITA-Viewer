# What the completeness check does not do

The parity work stopped when six synthetic corpora, two real maps and one invented sample all
agreed with Oxygen's *Validate and Check for Completeness* on `(file, category)`, with no open row.
This page is the other half of that statement: what that agreement does not cover. Each entry is
either a deliberate boundary (a product decision, not a defect) or an area no run has reached.
Nothing here is a known wrong answer; a wrong answer would be a row in `OXYGEN-PROBLEMS.md`.

## Deliberate boundaries

| Boundary | What the extension does | Where it is recorded |
| --- | --- | --- |
| **No DTD / schema validation** | The three schema ids (`MSG_ELEMENT_NOT_DECLARED`, `MSG_ATTRIBUTE_NOT_DECLARED`, `MSG_CONTENT_INVALID_UNEXPECTED_ELEMENT`) and the "no schema or DTD associated" text are listed as accepted differences; `oxygen-diff` prints them and keeps them out of the exit code. A file that is well-formed but invalid against its grammar is clean here. | `ACCEPTED_PROBLEM_IDS` / `ACCEPTED_DESCRIPTIONS` in `src/test/editor/oxygenReport.ts`; `BATCH-4.md` option 3; `OXYGEN-PROBLEMS.md` |
| **Subject schemes are read for attribute values only** | An enumeration is checked under the profiling-preference option, for the attributes the check collects (the built-in profiling ones and those listed in the preferences). Not covered: a value written as a condition group, `defaultSubject`, key scopes on a scheme, and an attribute whose enumeration names a subject no scheme defines (left unjudged). Descendant subjects follow the specification; no probe reaches them. An `elementdef` is matched against the literal element name (`name="topic"` does not reach a `<concept>`; there is no `class` generalization), which reports less rather than more; no probe decides it. The preview does not use schemes. | `RULES.md` R067; `completeness-corpus-4/README.md` |
| **Remote resources are probed on request only** | `remote-resource` runs only with the dialog option *Also check remote (http/https) resources*, by a HEAD request. Every comparison run left it off, so its parity with Oxygen is unmeasured. | `completenessCheckUi.ts`; `OXYGEN.md` |
| **Keyref redirect chains and peer maps are not followed** | A key that redirects to another key is not followed, so `dmv.circular.keyref` is silent (Oxygen filed nothing for the loop probes either). A key inside a peer map is undefined, which is how Oxygen files it (`dmv.key.undef`). | `OXYGEN-PROBLEMS.md`: `dmv.circular.keyref`, `dmv.conkeyref.peer.map` |
| **One root map per run** | The check crawls the map you pick; it does not merge several roots, and a key space defined by another root is not visible. | `completenessCheckUi.ts` (`crawlMaps([map], …)`) |
| **Profiling preferences are read from the extension's own settings** | Oxygen's Profiling/Conditional Text page is a setting of the installed editor and cannot be read from here. A comparison against a real Oxygen run must be given the same values (`--prefs`) or leave `profiling-preference` out. | `REAL-MAP.md` |

## Areas no comparison has reached

These are not known gaps. They are rules whose parity rests on synthetic probes only, because no
real map in the runs triggered them.

- **`profiling-preference`** has been compared on one private real map (2026-12-04, `--prefs` given) and
  matched once the preferences were the same on both sides (`REAL-MAP.md`, "Recorded run"). One map
  exercises the attributes and values it happens to write; the rest of the rule rests on the corpora.
- **`@rev` in the preferences.** The extension never judges `@rev` against the preferences (R015). The one
  observation: Oxygen's page holds a `rev` row (1.0 and 2.0, single-value) and `rev="2509"` drew nothing. A
  `rev` with several values, and whether Oxygen judges `rev` in some other configuration, are not observed, and
  no corpus probe covers it. A map that uses `rev` heavily may show a difference in either direction.
- **A DITAVAL-filtered run against a real map** was compared once with an Oxygen run that had the same
  DITAVAL chosen in its dialog (2026-12-04, `REAL-MAP.md`) and agreed on every signature. Corpus 4 and the
  invented sample (`real-map-sample/README.md`, the filtered `profiling-conflict` row) remain the evidence for
  what a filter changes. A filtered extension run against an unfiltered Oxygen report makes every
  filtered-out key, id and reference one-sided.
- **Categories the real maps did not trigger.** The two real maps drew duplicate keys, unreferenced
  keys and reusables, multiple and invalid id references, profiling conflicts and id syntax. Format,
  scope, class, table, resource, outside-folder and navigation rules were exercised by the corpora
  and the sample, not by a customer map.
- **Class defaults** come from a built-in table. `scripts/dita-class-diff.md` records 61 entries
  where the OASIS DTD extraction and the table differ in base type, each marked as needing manual
  verification; no run has shown that to change a finding.
- **Ids "mapped only".** `OXYGEN-PROBLEMS.md` marks a problem id *mapped only* when the catalog
  names it and a category answers it, but no report has carried it (for instance
  `dmv.invalid.id.syntax.2` and `.3`, which Oxygen files under other ids). The category is
  exercised; the id itself has not been seen. The `@id` of the `<dita>` container is a related case:
  it is read as a name token, as the spec's table implies, until a real row says otherwise.
- **Platform-dependent probes** (`PLATFORM_DEPENDENT_FILES`) are compared on Windows only, because
  their reports come from a Windows Oxygen and the answer depends on the file system.

## Behaviour that is by design

- **Results are a snapshot.** The check reads the files when it runs; the Results list does not
  update when a file changes afterwards, and a re-run is how to refresh it.
- **Messages and severities are the extension's own.** Parity is on `(file, category)`; wording,
  line, column and severity are not compared, and severity is taken from real reports only where a
  rule's ledger row says so.
- **Oxygen version.** The reports were produced by Oxygen XML Editor 27.x on Windows. A different
  version may file different ids; `unmappedProblemIds` in `oxygen-diff` lists the ones the adapter
  does not know.

## If you want to move one of these

Use the loop in `CLEAN-ROOM.md`: write a probe for the shape, register what each possible Oxygen
answer would change, have Oxygen run it, and change the extension only when a report says so. For a
real map that cannot be committed, `REAL-MAP.md` runs the same comparison and prints a summary that
is safe to share. A boundary above becomes a rule only after a report gives it a shape.
