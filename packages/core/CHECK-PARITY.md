# Check parity between the editor and the build tools

`@dita-viewer/core` is the one shared dependency of the VS Code DITA Viewer and the `dita-tools` command-line
packages (`dita-check`, `dita-mcp`). The completeness **rules** are core's `runChecks`; since core 1.13.0 the
**orchestration** around them is shared too, through `runCheckSet` and the `CheckConfig` contract. This file
records what is deliberately different between the products, what is now guaranteed to be the same, and how
the guarantee is tested. The `dita-tools` architecture document links here.

## The shared contract

- `CheckConfig` (`{ preset?, checks?, profiling? }`) is the neutral configuration shape. `CHECK_PRESETS.oxygen`
  is Oxygen's option set (the core defaults); `CHECK_PRESETS.build` adds `checkDuplicateTopicIds` and
  `reportDuplicateKeys`. `resolveCheckOptions(config, ditavalFiles)` turns a config into `CompletenessOptions`
  and **throws on an unknown preset or switch name**, so a typo cannot silently change the check set.
- `runCheckSet(request, host, env)` runs the maps grouped by their DITAVAL binding: one `crawlMaps` per group,
  `runChecks` over it, duplicates kept only within a publication (`publicationDuplicateFilter`, core-internal),
  and one de-duplicated finding list. The de-duplication key is `(file, line, severity, category, message)`.
- **DITAVAL reading is strict.** `parseCheckDitaval(text, label)` requires well-formed XML with a `<val>` root
  and throws, naming the file, otherwise. A failed DITAVAL is an error the caller reports; it is never replaced
  by an unfiltered run, and a run whose DITAVAL failed produces no findings.
- **File names are compared as Linux spells them** below `request.root` (`exactCase`, core-internal). A
  reference written in another case is missing on every platform, as it is in a Linux CI job.
- **UTF-16 files with a byte order mark are decoded and checked** (`utf16Reader` over `AnalysisHost.readBytes`),
  and reported as `non-utf8-file` warnings — not as XML parse errors.
- **A file that is there and cannot be read** is noted by `notingReader` and, by default, reported as a
  `validation` error (`File could not be read`). `request.reportUnreadable: false` leaves the list to the caller.
- Each run's `options.ditavalFiles` holds **that run's DITAVAL only**, and `extraProfilingAttributes` is derived
  from `config.profiling` the same way for every product.

**Equivalence criterion:** with the same maps, the same DITAVAL bindings, the same `CheckConfig` and the same
root, the two products' findings are equal as the set of
`(root-relative path, line, severity, category, English message)` tuples.

## Deliberate differences (do not "fix" these into sameness)

| Aspect | VS Code extension | dita-check / dita-mcp |
| --- | --- | --- |
| Default preset | `oxygen` (the `enabledChecks` setting) | `build` (core defaults + duplicate ids/keys) |
| `useDitaval` / `includeRemote` | Settings concepts: `useDitaval` gates the chosen DITAVAL files; `includeRemote` probes the web | `useDitaval` cannot be set (a map's DITAVAL implies it); `includeRemote` is refused (`false` accepted as a no-op) |
| Unsaved editor text | The host reads the editor overlay first | Disk only |
| Read boundary | No read refusal: the optional `root` setting scopes the case comparison, references outside it are still checked | `enforceRoots` refuses reads outside the root; refusals are reported (`refused`) |
| Root default | The map's folder (or the explicit `root` setting) | The repository root (nearest `.git`), or the map's folder; `--root` overrides |
| Maps per run | One active map | Several maps, grouped by DITAVAL; publication-scoped duplicates |
| Unreadable files | `validation` error findings | `dita-check`: `validation` error findings; `dita-mcp`: the `unreadable` list and `warnings` (no finding) |
| Around the run | Cancel, progress, localized Problems-panel diagnostics | Baseline, orphans, terminology, CI report formats, exit codes; MCP paging and titles |
| Message text | Localized in the Problems panel (`msg` code) | English `message` |

The read boundary is a CI reproducibility policy, not a rule: forcing it on the editor would report references
as missing that the preview can read. **When the two products are not given the same root, results can differ**
for references that leave the root; parity tests always pass the same root.

## The single-source fixture

`fixtures/rule-parity/` ships with this package (exported as `@dita-viewer/core/fixtures/rule-parity/*`). Both
repositories resolve it through their installed core — the extension through its workspace core, `dita-tools`
through its exact version pin — so the fixture and the rules always belong to the same core version. There are
no second copies to keep in sync.

- `guide.ditamap` + `expected.json` (`plain` / `filtered`): the original four-finding parity lock.
- `scenarios/<name>/`: `scenario.json` (maps, DITAVAL bindings, `CheckConfig`) and `expected.json` (the locked
  findings). Scenarios cover duplicate ids/keys across publications, an unreadable file, a UTF-16 file, custom
  profiling attributes with preferences, two DITAVAL files, a wrong-case reference, and a content reference loop.

After a deliberate rule change: `node packages/core/scripts/gen-rule-parity.cjs` regenerates the scenario
expectations from `runCheckSet`; read the diff, and commit it with the CHANGELOG "Output" entry.
`--check` fails when a committed expectation differs.

## How parity is tested

1. **Each repository, every CI run:** the extension's production runner (`src/editor/completenessRunner.ts`,
   no `vscode` import) and `dita-check`'s `checkMaps` each run the fixture and every scenario, and assert the
   normalized findings equal `expected.json`.
2. **Cross-repository job (`dita-tools` CI):** checks out both repositories, builds and packs the extension's
   workspace core, points every exact pin at that tarball, and diffs the normalized output of the extension runner against
   `dita-check` on the same fixture. This catches adapter/default drift that single-repository tests miss.
3. **Release gate:** a `dita-tools` PR that raises the core pin must pass the cross-repository job. Both release
   workflows in the extension repository (`release-extension.yml` and `release-core.yml`) also call the reusable
   `.github/workflows/parity-cross-repo.yml` before publishing, because a push here does not trigger the
   `dita-tools` job: it checks out `dita-tools` (branch `dev`, or the `dita-tools-ref` input), packs this commit's
   workspace core into it and runs `scripts/parity-cross-repo.mjs` against the extension harness. Running the
   script by hand is no longer required before a release.
