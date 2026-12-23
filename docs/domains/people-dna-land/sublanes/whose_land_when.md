<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/people-dna-land/sublanes/whose-land-when
title: Whose land, when — internal land-history builders
type: standard
version: v1
status: draft
owners: ["@bartytime4life"]
created: 2026-12-23
updated: 2026-12-23
policy_label: restricted
owning_root: docs/
responsibility: "How the Royce crosswalk, section chains, failed-homestead counts and treaty-to-township module are built and kept internal; not evidence, policy, release, or publication authority."
truth_posture: "CONFIRMED builders and tests in this repository; the built layers are internal and unreviewed."
related: [./land_ownership.md, ../SENSITIVITY.md, ../CHAIN_OF_TITLE_NOTES.md]
tags: [land-history, treaties, royce, plss, homestead, internal]
[/KFM_META_BLOCK_V2] -->

# Whose land, when

Four builders in `pipelines/domains/people-dna-land/whose_land_when/`:

| Builder | Makes |
|---|---|
| `royce_crosswalk.py` | One record per Royce area: Forest Service outline, Library of Congress plate, Kappler page, treaty text, and every disagreement between them |
| `land_chain.py` | One dated chain per survey section: cession, reservation, allotment, patent, Morrill Act parcel |
| `homestead_outcomes.py` | Cancelled and patented homestead entries by township, as counts only |
| `treaty_to_township.py`, `land_chain_map.py` | The teaching module and the map, each one self-contained page |

## Everything stays internal

These are heritage layers, so they stay internal until the consult-first gate is met. This repository is public,
so **committing a built layer would publish it**. The builders refuse to write to any path Git does not ignore,
or to `data/published`. Only code and invented test data are committed. The treaty table and the built files are
kept outside the repository. No flag can change the release state.

## Rules that must not change

- **A chain does not say who held land between two records.** A reservation opens when an instrument sets land
  aside for a Nation and closes only on a recorded cession or sale. Gaps stay gaps.
- **Royce lists only land that was later ceded.** A reservation still held today can be missing or look ended.
  The page says so.
- **A Forest Service `cessdate` is not always a cession.** What each instrument did comes from reading its text.
  Where tracts were matched to treaty articles by size and position, the link carries a `basis` note. Where the
  text does not settle it, the effect is `named` and the interval is marked unclear.
- **A stage with no source says `not_loaded`.** It never reads as "nothing happened".
- **Patentee names are never copied.** Homestead input with any extra column is refused.
- **A failure share needs both cancelled and patented entries.** Patents alone would make every township look like
  a success. Townships with under 10 finished entries, or under 3 on either side, show no counts.
- **Source errors are reported, not repaired.** The crosswalk lists wrong Kappler links and outlines that do not
  match their county list.
- **Labels are never invented.** The label slot shows only what a Local Contexts cache answer contains.

## Sources

| Stage | Source | State |
|---|---|---|
| Cession, reservation | USDA Forest Service, Tribal Lands Ceded to the United States (Royce, 1899); treaty texts at Oklahoma State University | in use |
| Survey grid | BLM CadNSDI sections | in use |
| Morrill Act parcel | Robert Lee, "Morrill Act of 1862 Indigenous Land Parcels Database," *High Country News*, March 2020. Database ODbL, contents CC BY-SA 3.0: credit it and share any adapted database under the same terms | in use |
| Patent | BLM General Land Office records. Only Morrill Act patents are loaded, through the database above | partial |
| Allotment | Treaty provisions only. No allotment record is matched to a section | not loaded |
| Cancelled homestead entries | Tract books and case files at the National Archives. No public table by township has been found | not loaded |
