# Label-parsing benchmark

Measures how well the reconstitution parser reads real SPL labels, and how often it is **wrong without saying so**.

- `corpus.json`: 35 openFDA drug labels (fetched 2026-12-04), chosen for hard reconstitution cases: matrix tables, per-route rows, displacement, pharmacy bulk packages, combinations, kits, suspensions, mcg strengths, and dilution figures that look like vial concentrations. Each keeps its `setId` and `version`. `dosage_and_administration` is trimmed to sentences about reconstitution, and its tables to those that mention mL, with styling attributes removed.
- `gold.json`: for each label, the reconstitution steps it states (vial mg, diluent mL, final volume, stated concentration, routes) and the expected per-vial, per-route concentration. A `null` concentration means the label states none, so any value the app shows must be flagged as computed.

Run: `npm run bench:labels` (report), `node --import tsx --test src/lib/labels/bench/label-bench.test.ts` (regression floor, also part of `npm test` and CI).

## Outcomes

| outcome            | meaning                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| correct            | matches the label                                                                                                       |
| missed / abstained | nothing parsed, or the step's route left unstated (honest)                                                              |
| hedged-wrong       | wrong, but shown as `review` or flagged `computed` / `route-unstated`                                                   |
| confident-wrong    | a value shown as label-stated that the label doesn't state, or states differently; also invented steps and wrong routes |

## Limits of the gold

Claude Opus 5.5 (`claude-opus-5-5`) wrote the gold from the same trimmed text the parser sees. Josh reviewed every label on 2026-12-04 (via a rendered review sheet) and approved it as written (`reviewed` field). 15 labels (`spotChecked: true`) were re-read against the raw table cells in a second pass. Known judgement calls:

- Where the excerpt doesn't name the vial size (decitabine, pantoprazole, azacitidine, allopurinol, dactinomycin, glucagon, imipenem), the instruction's `vialMassMg` is null and the standard uses the marketed vial size.
- Combinations (piperacillin/tazobactam, ampicillin/sulbactam) accept the total or the lead ingredient's concentration.
- A range ("10 to 20 mL → 182 to 95 mg/mL") becomes one step per end.
- Pharmacy-bulk vial sizes come from text outside the trimmed excerpt in some printings.

To add a label, append its excerpt to `corpus.json` and its annotation to `gold.json`, then update the floors in `label-bench.test.ts`.

## Held-out set

`heldout-corpus.json` and `heldout-gold.json` hold 18 labels fetched on 2026-12-06. They share no drug with the main set and have never been used to change the parser. Score them with `npm run bench:labels -- --heldout`. Their prose keeps the reconstitution passage of Dosage and Administration, with some storage and dosing sentences cut. Claude Opus 5.5 wrote this gold, and no person has reviewed it yet.

The main set now also includes the 17 labels that were the first held-out set. Josh reviewed them on 2026-12-05, and one answer was corrected after review: andexanet's label states 10 mg/mL. Those labels moved into the main set once the parser had been tuned against them. Do the same whenever a fix targets the held-out set: move it into the main set and pull a new one.

The main set also includes the 13 labels of the second held-out set (thiotepa through melphalan). Josh reviewed them on 2026-12-05 with no corrections, and they moved into the main set after the parser was tuned against them.

## After a parser fix

Bump `LABEL_PARSER_REVISION` in `src/lib/labels/parser-revision.ts` in the same PR. Stored package snapshots carry their parse, and they're only re-parsed when the catalog version changes.
