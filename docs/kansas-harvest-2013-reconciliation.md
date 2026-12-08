# Kansas harvest ledger: 2013 alternate-publication recovery

December 8, 2026 · draft correction following merged #6445 and #6451.
HOLD, signed release gates, source admission and local-only boundaries remain
unchanged. These are retained provider context, not admitted KFM data.

## Source reconciliation

Original 2013 State Agriculture Overview request returned HTTP 403 in #6445.
Attempts to inspect www, sb and data NASS overview endpoints on December 8
were unavailable. That original failure is retained explicitly. It is not
evidence of a missing agricultural estimate.

Primary publication: [USDA NASS Crop Production 2015 Summary, January 2016](https://downloads.usda.library.cornell.edu/usda-esmis/files/k3569432s/kh04dr985/cc08hh91c/CropProdSu-01-12-2016.pdf),
printed pp. 8–9 corn, 14 sorghum, 22–23 winter wheat, 46–47 soybeans.
Kansas state rows use 2013/2014/2015 columns and thousands of acres and
bushels; reported yield is bushels per harvested acre. Transcribe the
acreage and output rows separately and select the first year column in
each group. Multiply thousands by 1,000; do not reconstruct production.

Corroboration: [KDA 2025 Kansas Farm Facts](https://www.agriculture.ks.gov/home/showpublisheddocument/14700/639015680188930000),
historical statewide commodity tables, 2013 rows; columns are native acres,
production bushels and yield. All 16 values coincide with the primary
publication. KU [50th Kansas Statistical Abstract, p. 46](https://ksdata.ku.edu/ksdata/ksah/KSA50.pdf#page=46)
also agrees, marking 2013 as revised and identifying its December 23, 2015
Quick Stats access. These are separate publications of NASS estimates,
not independent surveys. The 2025 state publication corroborates the
latest estimates verified in this review; no claim that a current live
Quick Stats query or subsequent revisions have been checked.

| Crop | Planted acres | Harvested grain acres | Reported yield BU/ac | Reported production BU |
|---|---:|---:|---:|---:|
| Winter wheat | 9,500,000 | 8,450,000 | 38 | 321,100,000 |
| Corn grain | 4,300,000 | 4,000,000 | 126 | 504,000,000 |
| Sorghum grain | 3,150,000 | 2,850,000 | 59 | 168,150,000 |
| Soybeans | 3,600,000 | 3,540,000 | 37 | 130,980,000 |

Corn and sorghum planting includes all uses, while harvested acres,
yield and production refer to grain. Wheat is explicitly winter wheat
in the primary publication. Soybeans are for beans. Do not mix silage,
Census counts, county aggregates, or sum bushels across commodities.
All four independent reported production columns reconcile exactly.

Earlier [49th Kansas Statistical Abstract p. 44](https://ksdata.ku.edu/ksdata/ksah/KSA49.pdf#page=44)
reported 2013 sorghum 3,100,000 planted acres, 2,800,000 harvested,
59 BU/ac, 165,200,000 BU; later estimates revise acreage +50,000 each
and production +2,950,000 BU. Corn was 127 BU/ac and 508,000,000 BU;
revised yield is 126 and production 504,000,000 BU. Earlier 48th edition
p.39 reported 319,200,000 wheat and 127,440,000 soybeans; both have
later revised estimates. No old-vintage values are substituted.

## Receipt boundaries and reproducibility

The source-specific evidence JSON contains manually transcribed public
table rows from inspected text, not downloaded PDF bytes. Each publication
record has its own SHA-256 over JSON serialization; the full retained
projection has its own SHA-256. These prove local data consistency, not
provider signature or authenticity of original raw bytes. No fake HTML,
new HTTP success, fresh survey observation, or actual Dev evidence is
asserted. The original 25 annual-overview records and extraction timestamp
are unchanged. The 2013 source has a distinct processing timestamp and
keeps the original failed overview URL/status. Version 1 snapshots remain
valid, including the gap; version 2 snapshots distinguish publication
receipts. A report carries both selected primary receipts and, if 2013
is selected, the corroborating receipt. Earlier snapshot fingerprints
continue to produce the changed-capture notice rather than silent replay.

Reproduce from the pre-correction base JSON:

    git show 434d464a00e8dc2e29b80968cce118dcd2f0a8b4:app/labs/harvest-history/harvest-history.json > /tmp/kfm-harvest-v1.json
    node scripts/reconcile-harvest-2013.mjs /tmp/kfm-harvest-v1.json PROCESSING_TIMESTAMP /tmp/kfm-harvest-v2.json
    cmp /tmp/kfm-harvest-v2.json app/labs/harvest-history/harvest-history.json

Use the exact receipt processedAt in the committed snapshot. Original
projection SHA-256: 3d3408e6f0d4acfba569fa02deb945211aa928272ddf8cc901bda8662bb37678.

## Verification and gates

Focused Node regression checks include original-v1 reconstruction and
gap behavior, 26 positions × four crops, all 416 values and 1,300 year-pair
comparisons, source identity and units, disagreement, receipt tampering,
CSV/JSON, source-specific report HTML/JSON, report replay, card preview,
and the old fingerprint mismatch. Browser regression covers real bars,
recovered exact table and native downloads, selection and report handoff.
Full prebuild/CI and native browser execution are required on the exact
draft head; local focused tests alone do not establish delivered acceptance.
No merge, deployment, publication, authorization change, data admission,
or private data access is part of this correction.
