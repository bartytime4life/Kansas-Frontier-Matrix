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
    B --> U[Sample crosswalk unverified]
```

| Reference | Identity and date | What it establishes |
| --- | --- | --- |
| [USDA dataset catalog](https://catalog.data.gov/dataset/data-from-habitat-type-and-host-grazing-regimen-influence-the-soil-microbial-diversity-and) | DOI `10.15482/USDA.ADC/1528782`; observations **2020-09-04–2020-12-10**; catalog modified **2025-11-21** | Identifies the metadata spreadsheet, BioProject reference, seasonal scope and declared CC BY 4.0 catalog/distribution terms. |
| [Associated paper](https://doi.org/10.1186/s40793-022-00456-8) | Published **2023-01-19** | Describes six pond/spring sampling sites across bison-grazed, cattle-grazed and non-grazed regimens; cites BioProject `PRJNA862140`. |
| [Acknowledgement correction](https://doi.org/10.1186/s40793-023-00468-y) | Published **2023-02-28** | Adds omitted credit for assistance identifying the study sites. It does **not** revise the reported experimental results. |

The shared BioProject identifier connects the catalog and paper at the reference
level. It does not verify sample accessions, sequence contents or the spreadsheet
to sample crosswalk. The candidate's **2026-11-30** review date is separate from
observation, publication and catalog-modification dates.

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

1. Pin the exact spreadsheet bytes, version and hash. The catalog identifies
   `Metadata for NCBI Accession PRJNA862140.xlsx`; its bytes were not retrieved
   in this review.
2. Check sheets, sample identifiers, accession crosswalks, units, missing values
   and duplicates against the original records. NCBI records remain unverified.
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

The November 30 readback used TinyFish to inspect the publisher and USDA pages;
the earlier [October 28 review](experience-review-2026-10-28.md) remains historical.
Source URLs and extracted text do not substitute for immutable dataset bytes.

This change starts from the hosted composition at
`0dbe4fb92a7e59aa7d7a415291756628ee1b2958`. Follow its [editing instructions](../AGENTS.md)
and keep the separate Sites source and data bindings distinct. Revert the
bounded metadata/documentation change to restore the earlier review text;
no dataset or production-state rollback is needed.
