# Field-note transcription

`/field-notes` lets volunteers type out 200 pages of surveyors' handwriting, one line at a time. Their work then teaches a
[Kraken](https://kraken.re) handwriting reader and measures its mistakes. **No page has been typed yet, no reader has been trained
and no error rate exists.** Don't publish either until `train.py` has measured it.

## The pages

- Source: National Archives, [Field Notes for Public Land Survey Township Plats](https://catalog.archives.gov/id/566714), microfilm T1240. The catalog marks access and use as unrestricted.
- Of its Kansas file units, 65 with 49,908 scans were found by catalog search on December 23, 2026. Six scans were drawn at random from each (seed 20261223) and the fuller side of each scan was kept. Blank pages, printed forms, typed 20th-century resurveys and pages too faint to read were removed by eye. The first 200 left, spread over 62 units, are in `app/field-notes-pages.json`.
- Kraken's layout model outlined 7,734 lines. It did not read them. Some outlines are stray marks, which volunteers mark as "No writing here".
- Every page of a file unit is in the same set: 161 pages for training, 18 for validation, 21 for testing. The reader is tested only on units it never saw.
- `scripts/field-notes/prepare.py` rebuilds the pictures and outlines. It leaves a page alone if its lines come out different, because typed work is saved by line number. To outline a page again, give it a new id.

## Running the sprint

1. Volunteers type pages, save a file and email it. Nothing is sent by the site. Typing stays in the browser under `kfm-field-notes-v1`.
2. Put the files in a private folder and run `python scripts/field-notes/collect.py <files> <output>`. A line counts when two readers typed the same words. `review.json` lists the rest for a third person, whose answers go in a decisions file.
3. Any page a reader marks as mentioning graves, a burial ground or a village is held and never written out. A later file can't undo that. It needs a person's review first.
4. When every page is accepted or held, run `scripts/field-notes/train.py` with a base model. [McCATMuS](https://doi.org/10.5281/zenodo.13788177) (CC BY 4.0) loads and trains. A graphics card is advised.
5. `result.json` holds the error rate before and after training, both counted on the test pages. Review it, then publish the model, the result and the credits together.

`train.py` stops while pages are unsettled. `--rehearsal` runs the same steps on fewer pages and marks the result as not for
publication. It was run on December 23, 2026 with random words in place of transcriptions, which proves that the steps work and says
nothing about how well a reader will do.
