# Konza microbiome source review

Reviewed **November 30, 2026**. Candidate
`SRC-CAND-USDA-KNZ-SOIL-MICROBIOME-2020` remains **held**.

The Source observatory now carries the dataset, associated paper and published
acknowledgement correction together. Its **Copy bounded intake draft** action
includes the candidate value, limitations and next gate, so these references
travel with the review context. This is metadata enrichment, not dataset
capture or source admission.

## Follow the reference chain

```mermaid
flowchart LR
    D[USDA dataset] -->|described by| P[2023 paper]
    P -->|acknowledgement update| C[2023 correction]
    D -->|cites| B[BioProject reference]
    B --> E[ENA accession metadata checked]
    E -.-> U[Spreadsheet crosswalk unverified]
```

| Reference | Identity and date | What it establishes |
| --- | --- | --- |
| [USDA dataset catalog](https://catalog.data.gov/dataset/data-from-habitat-type-and-host-grazing-regimen-influence-the-soil-microbial-diversity-and) | DOI `10.15482/USDA.ADC/1528782`; observations **2020-09-04–2020-12-10**; catalog modified **2025-11-21** | Identifies the metadata spreadsheet, BioProject reference, seasonal scope and declared CC BY 4.0 catalog/distribution terms. |
| [Associated paper](https://doi.org/10.1186/s40793-022-00456-8) | Published **2023-01-19** | Describes six pond/spring sampling sites across bison-grazed, cattle-grazed and non-grazed regimens; cites BioProject `PRJNA862140`. |
| [Acknowledgement correction](https://doi.org/10.1186/s40793-023-00468-y) | Published **2023-02-28** | Adds omitted credit for assistance identifying the study sites. It does **not** revise the reported experimental results. |

The shared BioProject identifier connects the catalog and paper at the reference
level. The archive metadata below adds observed accession relationships; it does
not verify sequence contents or the spreadsheet-to-sample crosswalk. The
candidate's **2026-11-30** review date is separate from observation, publication
and catalog-modification dates.

## Published file identity and the remaining byte check

The [publisher API](https://api.figshare.com/v2/articles/25234225), read on
November 30, reports the following distribution. These are publisher-reported
values, not an independently downloaded-file receipt.

| Field | Publisher-reported value |
| --- | --- |
| Article / version | `25234225` / `1` |
| File ID | `44576209` |
| Filename | `Metadata for NCBI Accession PRJNA862140.xlsx` |
| Size | 12,990 bytes |
| Supplied and computed MD5 | Both `89e15f1380f943431ccb0e829236e4b3` |
| Download | [Published spreadsheet](https://ndownloader.figshare.com/files/44576209) |

The spreadsheet bytes were not retrieved in this review. The publisher's two
matching MD5 fields do not replace an independent size/hash check, and no local
SHA-256 is claimed. Worksheet contents, chemistry units, missing values and
duplicate rows remain unverified. The published version identifies the intended
file for the next check; it does not establish that check's completion.

## Keep sequencing runs separate from soil samples

The [ENA run report][ena-runs] returns **44 rows** for `PRJNA862140`; the separate
[ENA count endpoint][ena-count] also reports **44** on November 30. The observed
metadata has this shape:

| Metadata check | Observed result |
| --- | --- |
| Project membership | All 44 rows identify `PRJNA862140`. |
| Run, experiment, sample-accession and sample-alias values | 44 distinct values in each column. |
| Blank values | None in the five returned columns. |
| Alias suffixes | 22 end in `.16S`; 22 end in `.18S`. |
| Prefixes after removing only that final suffix | 22 distinct prefixes; each has exactly one `.16S` and one `.18S` alias. |

```mermaid
flowchart LR
    P[PRJNA862140] --> R[44 sequencing-run records]
    R --> A[44 archive sample accessions]
    R --> L[22 .16S and 22 .18S aliases]
    L -. lexical grouping only .-> G[22 alias prefixes]
    X[Published metadata spreadsheet] -. row join unverified .-> G
```

**Neither count establishes the number of independent soil samples.** Removing
an alias suffix is a string grouping, not proof that two records describe the
same physical specimen or independent experimental units. The spreadsheet and
original sample records must establish those identities before joining soil
chemistry, midge presence or study groups. Treating 44 sequencing runs as 44
independent soil observations could double-count an underlying specimen.

This check covers archive metadata exposed by ENA. Direct NCBI BioSample record
review, the spreadsheet join and sequence-byte verification remain open. No
sequence files, soil measurements or sampling locations were retrieved or
imported into Explorer.

[ena-runs]: https://www.ebi.ac.uk/ena/portal/api/filereport?accession=PRJNA862140&result=read_run&fields=study_accession,sample_accession,experiment_accession,run_accession,sample_alias&format=tsv
[ena-count]: https://www.ebi.ac.uk/ena/portal/api/count?result=read_run&query=study_accession%3D%22PRJNA862140%22&format=json

## Interpret the study within its limits

| Supported review context | Inference to withhold |
| --- | --- |
| Tallgrass prairie pond/spring soil observations during September–December 2020 | Other ecosystems, grazing systems, January–August conditions or a year-round baseline. |
| The paper's stated habitat/grazing comparisons and study design | Treating samples from different months as if changing environmental conditions added no uncertainty. The authors identify temporal variability not captured by their analyses. |
| Historical study metadata and references | Current disease risk, statewide biodiversity, current or western-Kansas drought conditions, or a released KFM layer. |
| Declared catalog and distribution terms | Completed item-level rights, attribution, sensitivity or admission review for every underlying record. |

The correction must remain linked to the paper without being represented as a
new experimental result or a revision of the dataset's observations. The
separate [riparian candidate's corrected watershed scope](experience-review-2026-10-28.md#evidence-enrichment-without-activation)
is a different study and correction.

## Remaining verification

1. Retrieve and independently hash the exact spreadsheet identified above.
   Confirm its observed byte size and publisher MD5, record a local SHA-256,
   and retain the retrieved bytes/version before claiming a verified pin.
2. Check sheets, sample identifiers, accession crosswalks, units, missing values
   and duplicates against the original records. Use the observed ENA accessions
   as lookup evidence; direct NCBI records and physical sample identities remain
   unverified.
3. Review attribution, item-level rights and sampling-location sensitivity.
4. Bind the reviewed record to an EvidenceBundle and obtain independent
   admission/release decisions before any activation.

The candidate has no map layer, feature or automatic-capture entry. No samples,
sequences or sampling locations were imported into Explorer. This review does not replace
[#2899's USDM review](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/2899)
or complete [#3391's cross-domain acceptance](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3391).
Source-family work remains tracked in
[#3369](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3369).

## Verify and maintain

The metadata lives in [source-intelligence.ts](../app/source-intelligence.ts).
The existing [Konza tests](../tests/konza-source-candidates.test.mjs) check unique
identities, held state, capture rejection, absent map bindings and study limits:

```bash
node --test tests/konza-source-candidates.test.mjs
```

The November 30 readback used TinyFish to inspect USDA/publisher metadata and
the ENA run/count endpoints. The publisher reports the file's size and MD5;
the workspace download was refused by its network proxy, and the connected
fetch could not retrieve the file. A direct BioSample read reached a browser
challenge. These access observations leave those checks open; they are not
evidence that the source records are absent or invalid. The earlier
[October 28 review](experience-review-2026-10-28.md) remains historical.
Source URLs and extracted text do not substitute for immutable dataset bytes.

The reference-linkage change started from the hosted composition at
`0dbe4fb92a7e59aa7d7a415291756628ee1b2958`; this documentation-only metadata
follow-up starts from `7075a4ce1dfbe7ec3b724b889d5ba106783b0442`.
Follow its [editing instructions](../AGENTS.md)
and keep the separate Sites source and data bindings distinct. Revert the
bounded metadata/documentation change to restore the earlier review text;
no dataset or production-state rollback is needed.
