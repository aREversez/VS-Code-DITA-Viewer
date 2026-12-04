# Running the comparison on a real map

The six corpora are synthetic: every probe was written to ask one question. A real map asks
the questions nobody thought of. This is how to run the same extension-versus-Oxygen comparison
on a map that **must not leave the machine**, and what may be shared afterwards.

## What leaves the machine, and what does not

Never committed, never pasted, never sent: the map, its topics, the raw Oxygen report, the
extension's own findings, and the label table below. They name files and carry messages.

Shareable: the text `scripts/real-map-diff.cjs` prints. It holds counts per category and one line
per disagreement: an opaque label (`F001`), the file's extension, the category, which side found
it, how many findings that was, and Oxygen's problem id (a catalog constant). No path, file name,
line or message is ever written into it (`realMapDiff.test.ts` pins that). The label-to-file
table goes to a separate `*.private.json`, which `.gitignore` covers.

## Run it

1. **Oxygen.** Open the root map in the **DITA Maps Manager**, then *DITA Maps → Validate and
   Check for Completeness…* with **every** option ticked except *Include remote resources*
   (the corpus setting, `CORPUS_OPTIONS`). In the Results view: *Save Results as XML…* to a
   file outside the repository.
2. **Profiling preferences.** The GUI report uses whatever Profiling/Conditional Text preferences
   this Oxygen has; the extension knows none unless told. Write them down as a JSON file
   (`{"attributes":{"audience":["novice","expert"]},"singleValue":[]}`, the same shape as
   `CORPUS_PREFERENCES`: every attribute and value the dialog holds, `singleValue` naming the
   attributes it does not treat as multi-value) and pass `--prefs` — that is the only way
   `profiling-conflict`, `profiling-preference` and `empty-profiling-value` are compared at all.
   Without `--prefs` the script leaves `profiling-preference` out of both sides on its own and
   says so in the summary (a run that compared against the corpus's two-value set would file
   noise on one side), and so does `--exclude profiling-preference`; either way a category goes
   unspoken, so say which a run left out when reporting it. If the map is filtered, pass the
   DITAVAL files chosen in Oxygen's dialog with `--ditaval` **and** run Oxygen once with that
   same DITAVAL chosen in its dialog: comparing a filtered extension run with an unfiltered
   Oxygen report (or the reverse) files every filtered-out key, id and reference as one-sided.
3. **Compare**, from the repository root (`npm run build:core` first on a fresh checkout):

   ```sh
   node scripts/real-map-diff.cjs --map <path>/root.ditamap --report <path>/report.xml \
     --exclude profiling-preference --private <somewhere-outside-the-repo>/labels.private.json
   ```

   The report's paths are read against the map's folder; if Oxygen ran from another location
   (another drive, a copy of the project), give that folder as `--oxygen-root`.
4. **Send back only the printed text.** Exit status is non-zero when any disagreement exists.
   After a rule changes, run the same map again: that second text is what says the difference is
   closed, not the argument that it should be.

## Explaining an `invalid-id-syntax` row

An id the extension calls invalid and Oxygen does not is a question about the id's shape and
whether the file has a DOCTYPE. Add `--explain-ids` to the `real-map-diff.cjs` run: for each
disagreeing file it prints the shape of the id *the extension judged* (read from its finding) and
whether the file has a DOCTYPE, under the labels of the summary. `node scripts/id-shapes.cjs
<file> [<file> ...]` rescans files on its own instead, which can differ from what the crawl
saw, and prints only that: DOCTYPE yes/no and each offending id as a shape (letters `a`,
digits `9`, non-ASCII letters `u`, other characters as they are). It prints no file name.

Corpus 6's tenth report answered the question this instrument raised: an `@id` is judged by the
grammar its element declares -- an NCName on a topic or map element, a name token on any other --
after XML's normalization, so the two rows that prompted it should stop being filed. That is an
argument, not a measurement: a re-run of the same map after the change is what closes them
(`../completeness-corpus-6/README.md`, "Id syntax by element kind").

## Reading the result

- A category with equal counts and every file matched needs nothing.
- **Oxygen only** on a category the extension implements: a gap in a rule. Report the label's
  extension, the category and the problem id; the owner looks the label up locally and writes a
  *sanitized* probe (invented names, same shape) into a corpus, which is what the clean-room
  rules ask for.
- **Extension only**: either a false positive or something Oxygen does not report. The same
  route, and the Oxygen report is the only authority for which one it is.
- **`oxygen:<id>` categories** are problem ids the adapter does not map yet. They are the list of
  work, not noise.
- `ACCEPTED_PROBLEM_IDS` (the DTD-validation ids) are left out of both sides, as in the corpus
  runs.

Nothing here changes a rule on its own. A rule changes only after a sanitized probe reproduces
the disagreement and an Oxygen run on that probe settles it (CLEAN-ROOM.md, working loop).

## What one run proves

One map touches the categories it happens to use and says nothing about the rest. A clean text
means "no gap among the categories it lists", never "the rules are right on real maps"; the
printed counts per category are the measure of how much of the rule set a map actually asked.

The first run on a map is the demonstration: every category agreed but one, `duplicate-key`,
where Oxygen filed a key map's own file twelve times and the extension not at all. No probe had
asked that shape — corpus 1's two definitions sat in one file, so both lines fell under one
signature and the rule could file the later one alone. Four sanitized probes, with a control
beside them, answered it (`../completeness-corpus-6/README.md`, "Duplicate keys across files");
the rule was fixed on them, and a re-run of the same map then matched on all thirteen of its
signatures with nothing in either direction. That is the loop working end to end: a real map
finds the question, a corpus answers it, the same map confirms it.

The cheapest next step is another map of a different **structure**, not more probing of a shape
that already agrees: a bookmap, a map whose keys come from several scopes, one whose content is
mostly `conref`/`conkeyref`, or one built with a DITAVAL filter. Each brings categories the first
map never touched, and with `--prefs` supplied the profiling categories come along.

When no second map is at hand, `../real-map-sample/` stands in for one: invented content, so it
can be committed, shaped as a bookmap of chapter maps with keyscopes, a conref library, a
resource-only key and a DITAVAL filter. Its first two runs matched 18 of 19 signatures and, once
R034 was widened and the fixture stopped writing `@deliveryTarget`, 19 of 20. The README separates
the rows that were the fixture's own DTD breaks (now fixed) from the boundaries the run exposed,
two of which are settled: `external-reference` on a topic's `xref` is now R034, with that run as
the evidence (corpus 6 has since probed the topic form on six topics, `xref` and `link`, and all six
readings held), and `@deliveryTarget` is not one of the profiling attributes this Oxygen starts with (the
owner adds it by hand, as corpus 4's run did), so the sample stopped writing it rather than make
every run depend on that setting. `summarizeRealMapDiff` also now folds `missing-resource` into `missing-reference` the
way the corpus parity already did.

## Recorded run: a private map, 2026-12-04

One private real map, with one DITAVAL and `--prefs` given. The texts are the anonymous summaries the
script prints (no paths, file names, lines or messages). Counts are signatures: extension / Oxygen /
matched / extension only / Oxygen only.

| Run | What was different | Result |
| --- | --- | --- |
| 1 | no `--prefs` (`profiling-preference` left out of both sides) | 7 / 7 / 7 / 0 / 0, no disagreement |
| 2 | `--prefs` given; the Oxygen page's `deliveryTarget` row had the document type `DITA` | 8 / 13 / 7 / 1 / 6: one extension-only row, six Oxygen-only `dmv.prof.attr.prefs.undef` (five `.ditamap`, one `.dita`) |
| 3 | document type of that row changed to `*DITA*` in Oxygen, report re-recorded; no `--prefs` | 7 / 7 / 7 / 0 / 0, no disagreement |
| 4 | same report, `--prefs` given | 8 / 7 / 7 / 1 / 0: only the extension-only row remains |
| 5 | `@rev` fix in core (first version: skipped only while the preferences held no `rev` row), `--prefs` given again; the numbers are the maintainer's report | 7 / 7, no disagreement |
| 6 | the `rev` row (values 1.0 and 2.0, single-value) added to `--prefs`, as the Oxygen page has it | 8 / 7 / 7 / 1 / 0: the extension judged `rev="…"` against the row and Oxygen did not; the fix now skips `rev` whatever the preferences hold |
| 7 | run 6's `--prefs` (with the `rev` row), core with `@rev` skipped whatever the preferences hold; the numbers are the maintainer's report | 7 / 7, no disagreement |

The two causes, and what each was:

| Row | Cause | Handled |
| --- | --- | --- |
| six Oxygen-only `profiling-preference` rows (run 2) | The row the owner added for `@deliveryTarget` had the document type `DITA`, while Oxygen's own rows say `*DITA*`. Oxygen reported the attribute as undefined on five maps and one topic although the row existed; changing the type to `*DITA*` removed all six and no code changed. That the document type column is matched literally is the likely reading, not a recorded one | a setting, not a rule |
| one extension-only `profiling-preference` row, in all of runs 2 to 4 | A topic whose only profiling attribute was `rev="…"`. The extension counts `rev` among the profiling attributes and reported it as undefined, the `--prefs` file having no row for it (run 6: with the row, the extension judged the value instead); Oxygen has a `rev` row and reported nothing, although it does report an attribute with no row (`@deliveryTarget`) | fixed: R015 skips `rev`, the CHANGELOG "Output" entry, a unit test. The first fix assumed Oxygen had no `rev` row, which was wrong. Why Oxygen stays silent is not recorded; that `rev` is flagged through the DITAVAL `<revprop>` rather than filtered is a guess |

**A pitfall for the next run.** When you write down the preferences for `--prefs`, copy the page as it is and
do not change it. A row you added by hand (an attribute the page does not start with) must say `*DITA*` in
its document type column like the others (run 2 above). If a run shows Oxygen-only
`dmv.prof.attr.prefs.undef` rows for an attribute the page does hold, look at that column first.

This closes the real-map half of criterion 5 for the 1.0 readiness table (`packages/core/DESIGN.md` 5.14).
What it covers: `multiple-reference`, `profiling-conflict`, `profiling-preference` and
`unreferenced-reusable`, with a DITAVAL and with preferences. What it does not: the other categories, which
this map did not trigger.
