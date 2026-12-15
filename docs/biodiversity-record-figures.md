# Biodiversity figures and report sections

**How to read the bird chart.** Describe a change in indexed reports. Withhold a claim about population size unless sampling effort and coverage support it. Keep identifiers with their provider. The [GBIF query](../server/record-research.mjs) uses [class key 212](../app/labs/source-studies.mjs) for birds. [NCBI Taxonomy](https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?id=8782) uses 8782 for Aves. A shared label alone cannot validate a join.

The Species research collection exposes five fixed GBIF groups: Plants
(Plantae, kingdom 6), Animals (Animalia, kingdom 1), Birds (Aves, class 212),
Mammals (Mammalia, class 359), and Insects (Insecta, class 216). The original
`kingdom` URL parameter remains compatible with saved links. It now selects a
fixed biodiversity group; arbitrary taxon keys and additional query fields
are refused.

All reads use country `US`, the provider's literal `stateProvince=Kansas`,
years `2020,2025`, `limit=0`, and six year facets. No occurrence records or
locations are retrieved. The filter does not establish a coordinate-clipped
Kansas inventory. Counts measure indexed occurrence records, not organisms,
abundance, absence, population change, species richness or sampling completeness.
Animal classes are subsets of Animalia; adding class counts to the parent
would double-count records. Differences across groups or years can reflect
recording effort, reporting and changes to the index.

## Retained class reads

The three class responses were retrieved on 2026-12-08 at 16:29 UTC and
captured together. The six annual counts reconcile independently to each
provider total:

| Record year | Birds (Aves) | Mammals (Mammalia) | Insects (Insecta) |
| --- | ---: | ---: | ---: |
| 2020 | 726,665 | 3,884 | 11,904 |
| 2021 | 761,797 | 2,879 | 15,608 |
| 2022 | 753,103 | 2,888 | 14,126 |
| 2023 | 783,172 | 2,675 | 12,559 |
| 2024 | 817,389 | 2,648 | 15,110 |
| 2025 | 872,917 | 3,239 | 27,695 |
| Indexed records | 4,715,043 | 18,213 | 97,002 |

These are retained, dated readings. A new provider read may differ. Existing
Plants and Animals contexts retain their original independent dates and values;
the class expansion does not re-date those captures.

Taxon identities are checked against the accepted Animalia classes in the
GBIF Backbone dataset `d7dddbf4-2cf0-4f39-9b2a-bb099caae36c`:
[Aves](https://api.gbif.org/v1/species/212),
[Mammalia](https://api.gbif.org/v1/species/359), and
[Insecta](https://api.gbif.org/v1/species/216).
Each retained context stores the taxon key, scientific name, rank, dataset
identity, taxonomy interpretation timestamp, metadata retrieval timestamp and
raw response fingerprint. The taxonomy's older `lastInterpreted` timestamp
describes taxonomy metadata; it is not an observation date or a data-read clock.

## Reproduce or refresh

Use Node 22.13 or later with network access. Both steps are explicit; ordinary
builds and tests do not fetch GBIF or refresh dated figures.

```sh
node scripts/capture-biodiversity-overviews.mjs /tmp/kfm-gbif-capture.json
node scripts/prepare-biodiversity-overviews.mjs /tmp/kfm-gbif-capture.json
```

The capture file must be new and stays outside the application. It contains
only the fixed aggregate and taxonomy responses. The additive generator checks
the exact request URL, raw-byte SHA-256, read/capture clock ordering, accepted
class identity and full facet reconciliation before replacing the three class
contexts. It also verifies prior context fingerprints and preserves other
studies. Missing year facets become zero only when the returned facets reconcile
to the provider total; otherwise a live read keeps them missing, and the retained
generator refuses an incomplete series. Refreshing means reviewing a new dated
data change and its expected test totals.

The figure stores all six native annual values, a hash of their safe projection,
the raw aggregate and taxonomy response hashes, and a hash of the complete
retained overview. This is display context, not a governed source admission or
release. The original mixed-source overview generator preserves independently
captured class contexts rather than manufacturing new source receipts for them.

## Reports

The five group overviews can be attached separately in Report Studio. The
three-group starter creates a personal draft with Birds, Mammals and Insects as
three independent source sections. It provides a research question and method
limitations; observations and interpretation remain for the reader to write.
There is no combined ecological total or inferred finding. Existing local-draft,
recovery, import, storage-limit and free-export behavior remains in force.

HTML and JSON exports retain the figures' exact annual values, group-specific
source links, query receipts, retrieval dates, taxonomy response bindings and
fingerprints. A report created from a current Source Desk read instead retains
that selected read's values and projection receipt, separate from the dated
overview. No report is automatically published.
