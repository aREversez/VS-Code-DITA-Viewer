# node-cli

A command line over `@dita-viewer/core` on Node: render a map to a page, run the completeness checks, find
files no map reaches, and list which file references which. About 250 lines in `src/`, all of it calls to the
package's stable names; it needs nothing but Node 20 or later.

```sh
npm run build                      # from this folder, after `npm ci` at the repository root
node dist/cli.js render ../sample/guide.ditamap --out out [--ditaval ../sample/sample.ditaval]
node dist/cli.js check ../sample/guide.ditamap [--ditaval <file>] [--json]
node dist/cli.js unreferenced ../sample [--map <map>]... [--json]
node dist/cli.js graph ../sample/guide.ditamap [--json]
```

`check` exits 1 when it reports an error, so it can gate a build.

## Where each name of the package is used

| Command | Stable names | File |
| --- | --- | --- |
| all | `nodePlatform` (`/node`), `analysisHostFromFileSystem` | `commands.ts` |
| `render` | `renderBookXml`, `buildKeyMapForDocument`, `parseDita`, `pruneExcluded`, `isEmptyFilter` | `commands.ts` |
| `render`, `check` | `parseDitaval`, `isEmptyFilter` | `ditaval.ts` |
| `check` | `parseDitavalFilter` | `ditaval.ts` |
| `check` | `crawlMaps`, `runChecks`, `conrefCycleIssues`, `buildKeyMapFromMap`, `resolveTopicXml`, `DEFAULT_COMPLETENESS_OPTIONS`, `issueToDiagnostic` | `commands.ts` |
| `unreferenced` | `findUnreferencedResources` | `commands.ts` |
| `graph` | `crawlMaps`, `buildReferenceGraph` | `commands.ts` |

Everything is imported from `@dita-viewer/core` and `@dita-viewer/core/node`; nothing from `/internal`.

## What CI checks

`npm run verify` runs the built CLI on `../sample` and compares what it prints, and the page `render` writes,
with the files in `expected/`. The sample has one deliberate broken reference (`install.dita` points at
`troubleshooting.dita`) and one file no map reaches (`sample.ditaval`), and the expected files say exactly
what the engine reports about them. The job `examples` in `.github/workflows/test.yml` does this on every push.

- A change to a stable name makes `npm run build` fail, so renaming one turns CI red.
- A change in what the engine reports makes `verify` print the first differing line. If the change is wanted,
  run `npm run verify -- --update` and read the diff of `expected/` before committing it.
- Paths in the reports are relative to the project and use `/`; the rendered page holds absolute paths, which
  `verify` replaces with `<sample>` before comparing.
  The page and the `wrote ...` line hold them in the platform's own form, so `verify` also writes the `\` of
  Windows as `/`. CI runs this example on Ubuntu only (`DESIGN.md` 5.7); the Windows form is covered by that
  replacement and has not been run in CI.

## Things to know

- A DITAVAL does not delete profiled content from the rendered page. The renderer marks it with
  `data-profile-keys` and leaves hiding it to the viewer; only a topicref the filter excludes disappears.
  `render --ditaval` therefore also reports what `pruneExcluded` would remove from each topic.
- `crawlMaps` takes its DITAVAL as a `DitavalFilter` (a function from attributes to "left out?"), which
  `parseDitavalFilter` makes from the file. `parseDitaval` is what reports a file that is not well-formed.
- On the sample the `check` result with and without `--ditaval` is the same, because the one paragraph the
  DITAVAL excludes holds no reference. `expected/check-ditaval.json` pins that the option runs and changes
  nothing it should not. `fixtures/default-exclude/` is where the filter shows: its DITAVAL excludes by
  default, and `check` must still report the broken link in plain content and not the one in an admin paragraph.
