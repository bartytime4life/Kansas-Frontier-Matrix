> Hosted research foundation. The repository validation command is `node --test tests/newspaper-pulse-v2-*.test.mjs`. The standalone HTML/build package accompanies this design separately and is not added to the production application. The existing public route does not import the new module.

# Newspaper Pulse: a reproducible historical research workbench

**Prepared:** December 2, 2026, America/Chicago.  
**Delivery:** isolated research prototype and additive hosted measurement foundation; the read-only archive diagnostic belongs to a separate PR against `main`.  
**Decision state:** the original hosted foundation merged in [PR #6328](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6328). The archive diagnostic is tracked separately in [PR #6330](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6330). This follow-up keeps the measurement foundation isolated from the production route; source admission, production integration and publication remain separate decisions.

## 1. Recommendation and completed work

Expand Newspaper Pulse around a frozen, versioned historical cohort whose membership is selected before any words are searched. Replace the page bitmask with stable page identifiers and sorted posting lists. Preserve the current two-edition experiment as a named legacy release, and build a separate, seasonally balanced panel from retained archive material only after its inventory, provenance and permitted use have been checked.

The isolated prototype implements that foundation without adding historical source material. It keeps the original twenty pages, all 20,812 indexed words and all 42,678 word-to-page memberships. It provides A/B cohort filters, the eight existing topic starters, custom literal words, page-share and equal-issue views, unique page evidence, original-source links, source/rights inspection, deterministic JSON receipts and CSV measurements. Frequency and token denominators remain unavailable for the legacy snapshot; the engine supports those measurements only when complete counts actually exist.

The original standalone package recorded **45 passing Node tests and 8 passing Python tests**. The merged hosted foundation's 48 focused tests also passed in [GitHub CI](https://github.com/bartytime4life/Kansas-Frontier-Matrix/actions/runs/46982311420/job/143826484853). The inventory-reconciliation follow-up now has **52 passing Node tests**, with no failures or skips on Node v24.22.3, and identifies its engine as `pulse-research-2.0.1-prototype`. The separately reviewed archive diagnostic records its own current validation. Synthetic scale tests use 10,000 artificial pages and 200 artificial issues. These records are not historical evidence and never appear in the historical comparison. The original package's single local Linux x64 container run on Node v24.22.3 took 228.931 ms to validate/build the synthetic index and 46.506 ms to compare two full selections. These are observations from this environment, not GoDaddy or owner-machine performance claims.

The package contains a self-contained HTML prototype, source modules, tests, the exact original snapshot, the derived posting index, a sample comparison receipt, an archive diagnostic, test logs, a benchmark receipt and two additive proposed patches. No downloads, migrations, timers, model runs, source admissions, repository writes or publication commands are part of prototype execution.

## 2. Evidence inspected and source identities

[PR #6309](https://github.com/bartytime4life/Kansas-Frontier-Matrix/pull/6309) merged at `84e29ef222a907dd0e178d8b32abf3f2b0b8bb5d`. Inspection used the newer hosted branch revision `75378d253f7676a0a5a470aa0ab7ab4fac402d0f` and the separate main source/feed revision `8a26d9de54bc7a70504e1cc8544350774e3471b1`. These identify reviewed source, not the installed PC database or the currently published GoDaddy build.

The [current cohort implementation](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/75378d253f7676a0a5a470aa0ab7ab4fac402d0f/app/labs/newspaper-pulse/cohort.mjs) still declares `MAX_INDEXED_PAGES = 24` and uses numeric bitwise membership. The [preserved snapshot](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/75378d253f7676a0a5a470aa0ab7ab4fac402d0f/app/labs/newspaper-pulse/reflector-cohort.json) contains eight pages dated January 2, 1890 and twelve dated January 4, 1900 from the Abilene Weekly Reflector, LCCN `sn84029386`.

The original snapshot is 300,239 bytes. Its Git blob SHA-1 is `a234b2bb5b0b54f34c4bd88b49489f52231544f1`; its independently computed SHA-256 is `e7fd8db60fcae4b299fed36285c3ae9f5eb3e14ed8101f65685870a7683e2479`. The preparation date recorded inside the snapshot is `2026-11-18T07:59:19.019Z`. All twenty original page links and recorded OCR digests, both issue-inventory URLs and digests, provider/digitizer attribution and the rights URL are retained.

There is a crucial distinction in the original [preparation script](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/75378d253f7676a0a5a470aa0ab7ab4fac402d0f/scripts/prepare-newspaper-pulse.mjs): `ocrSha256` hashes the original text-service **JSON response bytes**, not just extracted OCR text. The migration names this representation explicitly. This work verified the preserved index snapshot and Git identity; it did not re-download or verify the original inventory/JSON response bytes. A preserved recorded digest must not be relabeled as a newly verified raw-text digest.

The LOC [title record](https://www.loc.gov/item/sn84029386/?st=calendar) describes an English weekly published in Abilene, Dickinson County. It also records relationships to other titles. Those bibliographic relationships need explicit versioned crosswalks before titles are pooled. Publication place describes where a newspaper was issued, not where every reported event occurred.

## 3. Existing archive lanes and what each can contribute

| Existing source lane | Verified implementation | Appropriate role | Evidence still required |
| --- | --- | --- | --- |
| Bundled Reflector snapshot | Two issue inventories and twenty page-presence records | Preserved baseline and exact compatibility tests | Original response bytes were not reverified here |
| `newspaper-text` | `chronam-kansas-titles`, `chronam-ocr-batches`, `chronam-ocr-pages`; newspaper page tables and FTS5 | Primary retained OCR lane for future cohorts | Installed rows, retained bytes, receipt chain, current approval and per-operation rights |
| `loc-kansas` | LOC title/issue and other collection metadata | Sampling-frame discovery and contextual metadata | Particular issue/page OCR availability and permission |
| `newspaper-directory` | Title descriptions, publishing spans, languages, frequency and related-title records | Bibliographic crosswalks, selection strata, title history | Digitized/retained page coverage; directory presence alone is insufficient |
| `archive-texts` | IA items and text split into approximately 100,000-character parts | Separate books/documents context | Individual rights and retained versions; text parts cannot count as newspaper pages |
| Hosted historical source catalog | Links to institutions and collections | Discovery and item selection | Item-specific data, size and rights review |
| `connectors/newspapers` | Scaffolding, not a demonstrated operational governed admission lane | Future connector work | Activation, descriptors and acceptance remain unestablished |
| Kansas State Archives connector | Admission explicitly raises `CONNECTOR_ADMISSION_NOT_ADMITTED` | Preserve HOLD | Separate review of unresolved role/rights before activation |

The [bulk newspaper feed](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/8a26d9de54bc7a70504e1cc8544350774e3471b1/tools/local_data/sql_feed_bulk.py) already checks provider bulk file size and digest, preserves Kansas-filtered raw artifacts and writes provenance receipts. The [hosted full-text reader](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/75378d253f7676a0a5a470aa0ab7ab4fac402d0f/scripts/local-data/texts.mjs) records prior owner authorization for existing archive records. Neither source declaration establishes which files are currently installed, intact and usable for a new measurement release.

The source lifecycle is particularly consequential: [version replacement and retirement](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/8a26d9de54bc7a70504e1cc8544350774e3471b1/tools/local_data/sql_feed_hazards.py) can replace or remove current table rows while older source files remain retained. A research comparison must therefore bind specific retained versions and page membership. Re-running a query against whatever happens to be current in FTS5 cannot reproduce an earlier historical result reliably.

The full inventory and its pinned source/blob/digest manifest are included in the package. Current owner-machine archive coverage and publication identity remain unverified.

## 4. Scalable source index and provenance model

Use a stable logical page identity based on provider, LCCN, issue date, edition and sequence. Pair it with a separate OCR artifact version. Local `page_rowid`, database row order, download filename and browser ordinal are storage details rather than research citation identifiers.

| Record | Required information | Why it exists |
| --- | --- | --- |
| Title version | Provider identifier, title, language, cadence, publication place, validity dates and predecessor/successor evidence | Makes title continuity and grouping inspectable |
| Issue inventory version | Date, edition, captured inventory, listed pages, pagination completeness and digest | Establishes what pages were actually enumerated |
| Page identity | Provider/title/date/edition/sequence and original source URLs | Prevents duplicate retrievals from becoming additional evidence |
| OCR artifact version | Raw representation type/digest/size, extracted-text digest, acquisition time, source batch and derivation | Distinguishes changed OCR from historical change |
| Policy decision | Source/record scope, decision reference, allowed operations, validity and withdrawal state | Keeps permission separate from accessibility and source metadata |
| Index shard | Tokenizer version, stable ordinal map, sorted postings, optional complete term counts, byte and membership digests | Supports bounded, repeatable search and measurement |
| Cohort release | Selection plan, ordered members, exclusions, source and policy versions, manifest/index hashes | Freezes the observation frame before searching |
| Comparison receipt | Query, cohort selections, denominators, weighting, metrics, caveats, provenance and digest | Makes each displayed result reproducible |

The prototype uses sorted posting lists keyed by normalized word and a stable page-ID map. It contains no numeric page bitmask in the new index. The small legacy importer uses arithmetic extraction only to interpret the existing v1 snapshot. A larger JavaScript number or a larger `MAX_INDEXED_PAGES` would not resolve the existing bitwise representation's limits.

For production, create immutable shards by title and calendar period, with a proposed initial maximum of 8,192 pages or 4 MiB compressed per shard, whichever comes first. Those are design budgets to measure against real archives, not achieved deployment limits. Use bounded ordinal arrays within a shard; keep global identity as explicit strings. Validate increasing, unique, in-range postings and reject conflicting page versions before release. Only load the selected manifest and necessary shards into the browser. Larger comparisons belong in the owner's local analysis service with paginated evidence, rather than an ever-growing JavaScript bundle.

Keep FTS5 for exploratory discovery and ranked context. Its tokenizer and BM25 ranking must not silently define scientific word counts. Literal analytics retain a named tokenizer: Unicode NFKC normalization, lowercase, whole letter/number tokens of one to forty characters. Stemming, spelling expansion, hyphen repair and OCR correction are distinct versioned modes with side-by-side sensitivity results.

The prototype caps input at 50,000 pages, 250,000 terms, 5,000,000 postings and 64 MiB serialized input, and caps each query cohort at 10,000 pages. Exceeding a query bound returns ABSTAIN without partial results presented as complete. The tested scale is 10,000 pages; the larger input ceiling is a validation bound, not a performance certification.

## 5. Cohort design for the first historical expansion

Keep the existing sample as `Reflector: preserved January 1890/1900`. Do not rewrite its receipt, replace its source data, or silently widen its denominator.

After inventory verification and owner approval, propose a separate calendar panel of **up to four already eligible newspaper titles, the same two calendar years, and one predetermined regular issue per month**: at most 96 selected issues. Use complete issue inventories. A proposed initial release ceiling is 2,000 pages and 32 MiB compressed index data, with a separate measured raw-OCR storage budget. If a selected issue or release exceeds a budget, HOLD the affected release for an explicit revised plan; never silently discard the end of a newspaper.

Freeze the selection rule before inspecting topic counts. A concrete pilot rule is the second inventoried regular edition of each month; if only one regular edition is inventoried, select that issue and record the fallback. If none exists, record an unavailable stratum. Disclose that this is deterministic archive selection, not a probability sample of all historical printing. Missing editions, unknown inventories, ambiguous supplements and publication schedule changes stay visible.

First compare months within each title. Then define a common panel of title × language × publication cadence × month for the two periods. Report pooled page shares separately from equal-issue averages. A standardized cross-title measure can be added only after fixing common-support strata and weights in the cohort release. If a required stratum is missing, the standardized measure abstains or invokes a separately named, predeclared reduced-support analysis. It does not silently renormalize away the missing evidence.

Title choice should consider places, editorial perspectives and communities represented in the eligible inventory. A newspaper's presence in a directory does not prove its pages survive or are admitted. Do not add a title because it contains a desired term, merge a daily and weekly solely because they share a place, or call an available four-title panel representative of Kansas. Broader language and community coverage is a discovery goal whose actual availability remains to be demonstrated.

Subsequent releases may expand dates and places after the same checks. The cohort manifest should make that expansion explicit, rather than allowing a changing background archive to alter old comparisons.

## 6. Comparable measurements and scientific limits

Separate catalog titles, historically expected issues, captured digitized pages, retained OCR, permitted indexed pages and the selected query denominator. These populations answer different questions. Missing inventory is unknown coverage. An inventoried page lacking OCR is missing text. Empty or corrupt OCR is excluded. None is a negative word match.

Every known `inventoriedPageCount` must equal the number of represented page metadata records for that issue. A mismatch or malformed count is rejected before comparison. Missing OCR still requires a page metadata record; a builder cannot discard those pages and claim a complete issue. An unknown count remains unknown even if the corpus declares a complete selected frame. Selected issues with zero represented pages remain visible in issue coverage and receipt provenance, with zero or null inventory counts preserved and null searchable hit/share measurements. Their source's metric-export permission is checked for both JSON and CSV. This behavior is versioned as `pulse-research-2.0.1-prototype`; previously emitted 2.0.0 receipts remain historical artifacts.

| Measurement | Definition | Prototype behavior and interpretation |
| --- | --- | --- |
| Page hits | Eligible pages containing the exact normalized word at least once | Implemented; does not count articles or occurrences |
| Page share | Page hits divided by eligible searchable pages | Implemented with explicit numerator/denominator; null when denominator is zero |
| Mean issue page share | Arithmetic mean of each searchable issue's page share | Implemented; each issue has equal weight, and zero-OCR issues are excluded |
| Issue presence | Searchable issues with any matching page divided by searchable issues | Implemented in engine and receipts; distinct from mean issue page share |
| OCR frequency | Word occurrences per 10,000 retained eligible OCR tokens | Implemented for complete count records; unavailable for the real legacy snapshot |
| Same-page co-occurrence | Both terms present on the same eligible page | Evidence filter implemented; no assertion that words share an article or causal relationship |
| Standardized panel rate | Prespecified weighted mean across matched strata | Proposed; requires an expanded eligible panel and fixed weights |
| Articles, sentiment, entities and events | Separate versioned extraction with source locations and validation | Proposed; not inferred from the existing page-presence index |

The preserved counts illustrate the distinction:

| Starter pair | Jan 2, 1890: 8 pages | Jan 4, 1900: 12 pages |
| --- | ---: | ---: |
| school / teacher | 4 / 4 | 8 / 4 |
| election / council | 3 / 4 | 3 / 3 |
| hospital / fever | 1 / 6 | 3 / 4 |
| wedding / church | 3 / 4 | 4 / 6 |
| bank / merchants | 4 / 2 | 6 / 1 |
| snow / storm | 3 / 4 | 3 / 2 |
| wheat / cattle | 4 / 5 | 5 / 4 |
| railroad / depot | 7 / 2 | 4 / 1 |

These values were independently recalculated from the preserved snapshot and are enforced by tests. For `teacher`, four hits correspond to 50% in 1890 and 33.33% in 1900. For `school`, pooling both issues gives 12/20 = 60%, while the equal-issue mean is (4/8 + 8/12)/2 = 58.33%. Neither result establishes a change in education, readership, editorial attention statewide or the decade as a whole.

Historical newspapers can support research into discourse about medicine, schools, business, elections, weather, agricultural life and local communities. A `fever` match is printed language, not a disease case. A `storm` match is not a verified meteorological observation. An article may describe another state or a reprinted event. A price, rainfall amount, crop yield or casualty count requires a separate extraction retaining unit, date, place, quoted evidence and interpretation status before it can be compared with scientific records.

Avoid population significance labels or confidence intervals for this purposive two-issue selection. More pages alone do not eliminate survival, digitization, editorial or OCR bias. A future sampling design must account for clustering within issues/titles and repeated syndicated content. Deduplicate multiple representations of the same physical page; retain genuine reprints across different pages and offer a separate reprint-cluster sensitivity analysis.

## 7. Interactive discovery experience

The delivered prototype preserves Newspaper Pulse's parchment, dark ink, teal and gold visual language. It organizes the workflow around a question, its observation frame, a supported measurement and the original page.

The opening screen states the actual evidence boundary: twenty digitized pages, two editions, one title. All eight topics remain available, with editable exact words. Cohort A and B have explicit title/date selections. The result cards show page hits, searchable denominators, issue counts and missing/excluded records. A measurement selector distinguishes page share from the mean of issue shares. A date range with no captured pages produces an unavailable result, never a zero-valued historical trend.

The evidence view filters either word, a specific word, both words and the two cohorts. It deduplicates overlapping A/B membership and paginates the cards. Every page can open its original scan and an evidence inspector containing canonical IDs, recorded original-response hash, digest representation, eligibility and verification scope. No OCR passage, quotation or article boundary is fabricated from a bitmask.

The Sources & Coverage tab explains the observation frame, unknown historical coverage, rights references and preserved snapshot identity. The Prototype Checks tab contains only engineering evidence; it never places synthetic test pages alongside real historical results. Exports capture applied selections, not unfinished form edits. Generation checks suppress obsolete asynchronous results and receipt previews.

Semantic forms, tabs, focus styles, skip navigation, native dialog handling, responsive grids and readable unavailable states are implemented. Rendered QA is reported separately below. No external fonts, images, analytics or data fetches are needed to open the assembled HTML. Original-source links make a deliberate external navigation when clicked.

For the later expanded archive, add a coverage calendar showing title/month availability before word trends, a publication-place map whose labels explicitly describe publication geography, and linked scan/OCR views only when retained text, coordinates and permissions exist. Local AI may propose annotated entities, historical spelling suggestions or summaries with page/offset evidence, model identity and review status. Such annotations remain separate from literal measurements and admission decisions.

## 8. Rights, OCR changes and trustworthy receipts

The [LOC rights statement](https://www.loc.gov/collections/chronicling-america/about-this-collection/rights-and-access/) describes the collection's public-domain/no-known-restriction position but also warns about third-party material in more recent newspapers. Preserve item and collection rights evidence. Do not convert public access or a broad collection statement into blanket permission for new copying, snippets, images, embeddings or redistribution.

Keep a separately supplied, reviewed decision for metadata discovery, analysis, linking, metric export, snippets, raw OCR, images and derived annotations. The prototype tests that corpus metadata cannot grant itself analysis permission and that measurement permission does not automatically grant export permission. Its supplied policy objects demonstrate enforcement behavior; they are **not authenticated production admission receipts**. Production must validate actual authority at the trusted service boundary and recheck withdrawals before serving a release.

The original source snapshot is preserved. JSON comparison receipts bind corpus/manifest/source-index hashes, source revision, retrieval time, source and policy references, selected page identities, issue inventories, the literal query, denominators, weighting, results and limitations. Repeat semantic queries produce identical hashes. Changing recorded OCR identity changes the receipt even if the displayed counts happen to stay the same. A checksum detects changes; it does not prove accuracy, legal permission, approval or authorship.

The LOC now uses the [loc.gov API](https://www.loc.gov/apis/additional-apis/chronicling-america-api/) and has documented [OCR reprocessing](https://blogs.loc.gov/thesignal/2026/08/yarasavage-new-ocr-reprocessing/). A corrected OCR response must become a new artifact/cohort version; it must not overwrite the version behind a saved comparison. The [migration notice](https://www.loc.gov/ndnp/migration/) also distinguishes newly available online content from bulk files being brought up to date. Online, catalog, bulk and retained coverage need independent checks.

Any later authorized retrieval should use provider bulk access where suitable, bounded requests, size/content-type checks, retries with backoff and stop-on-429/CAPTCHA behavior. Current [API documentation](https://www.loc.gov/apis/json-and-yaml/working-within-limits/) lists endpoint ceilings, while the [general legal guidance](https://www.loc.gov/legal/) recommends no more than ten aggregate automated requests per minute. Start conservatively at the lower general rate and recheck current applicable guidance before acquisition. No acquisition is performed by this package.

## 9. Read-only diagnostic for the existing archive

`diagnose_archive.py` accepts one explicitly named existing SQLite database. It reads known schemas, bounded row/source-version counts, and limited internal receipt-identity fields. With `--scan-pages`, it inspects at most 5,000 page metadata rows by default, reporting canonical duplicates, title/issue/date distributions, nonpositive stored character counts and cautiously labeled sequence gaps. It never selects OCR text or follows source/receipt paths.

It uses URI `mode=ro`, `query_only`, an authorizer denying writes/attach, memory-only temporary work, one read transaction, a ten-second query-work budget and two seconds per query. It does not use `immutable=1`; live WAL content stays visible. Existing regular WAL and SHM sidecars are required for a WAL database; missing sidecars or a rollback journal produce HOLD without recovery. SQLite may update coordination read marks in an existing SHM file, a documented distinction from changing database content.

From the unpacked prototype directory:

```bash
python3 -B diagnose_archive.py /absolute/path/to/existing/bulk.sqlite \
  --scan-pages --row-limit 5000 --seconds 10 --query-seconds 2
```

The example path must be replaced with the actual existing database. Standard output is the report; the diagnostic creates no output file itself. Exit 0 means the requested checks completed within their scope, not admission or release acceptance. Partial/HOLD states return exit 2. Source rights, complete receipt-file verification, retained byte integrity, installed revision and publication remain unknown until their corresponding evidence is checked. This diagnostic has only run against isolated fixtures, not the owner's archive.

## 10. Validation, draft foundations and approval boundary

The 52 hosted Node tests cover every legacy membership, all starter counts, bit-boundary positions through page 9,999, query-independent denominators, pooled versus equal-issue weights, Unicode normalization, unavailable frequencies, zero/missing/empty OCR, invalid dates, duplicate identity, policy denial, export permission, resource caps, immutable state, source-version drift, canonical receipts, altered CSV results and stale/cancelled responses. They also verify that receipts include only selected, allowlisted metadata; denied links and arbitrary attached fields are omitted; caller mutation during asynchronous hashing cannot alter a receipt; and an issue with no searchable OCR reports unavailable hit counts rather than zero. Four inventory regressions cover declared-count reconciliation, unknown counts, selected issues with no page records, and their export permissions. The original standalone package's eight Python tests cover its diagnostic fixtures; the separate `main` work adds its own final diagnostic tests and validation record.

**Rendered verification:** Blocked for the new prototype: the supported cloud-browser preview returned HTTP 503 (upstream connection termination). JavaScript syntax and assembly passed; prototype desktop/mobile rendering, keyboard interaction, downloads and browser console acceptance remain untested. The current public reference lab rendered, but its exact deployment revision was not established. The package includes eleven reproducible UI checks.

Not established by these tests: owner-machine installed coverage, actual retained receipt/source verification, authentic admission decisions for expanded use, live GoDaddy publication identity, production FTS/analytics reconciliation, a complete expanded cohort, screen-reader acceptance, physical phone behavior or large-archive service performance.

This hosted foundation adds the v2 engine, focused tests, an artificial fixture and this design document. It does not import the engine into the current production route or modify the preserved snapshot. The separate `main` PR adds the read-only diagnostic, synthetic tests, an operator runbook and a generated-work receipt to the local-data composition. These are independent review units for the two existing branches. Their GitHub state, exact commits and hosted checks are authoritative for repository delivery; the original package's unapplied patch files remain historical preparation artifacts.

The owner's approval covers creating these additive foundation draft PRs and documentation. It does not authorize source downloads/admission, changing the public lab, merging, deploying or starting scheduled jobs. Historical expansion is a later concrete decision backed by the read-only inventory, proposed cohort manifest, exclusions, byte budgets and rights/retention evidence.

## 11. Reproduction

From this hosted repository, no package installation is required for the focused foundation tests:

```bash
node --test tests/newspaper-pulse-v2-*.test.mjs
```

The following commands apply only to the separately delivered standalone prototype package; its build files and UI are not included in this foundation PR. Use Node 22.13 or newer and Python 3 with SQLite support. The original package's recorded validation runtime was Node v24.22.3 and Python 3.12.16.

```bash
node --test test/*.test.mjs
python3 -B -m unittest discover -s test -p test_diagnostic.py -v
node build.mjs
```

The build refuses a legacy snapshot with a different SHA-256. It writes only the local `output/` directory. Open `output/Newspaper_Pulse_Prototype.html` in a browser; no server or network fetch is needed for the comparison. Receipt hashing requires Web Crypto support in the browser context; failure is explicit. `node benchmark.mjs` optionally repeats the clearly labeled synthetic benchmark. Runtime numbers will vary.

The package's evidence folder supplies the detailed archive inventory, measurement methodology, diagnostic instructions, design/QA record and pinned source identities. `output/` contains the sample receipt, CSV, source index, validation record and test logs. `proposed/` contains unapplied patches and their base identities. SHA-256 file manifests make the delivered bundle inspectable.
