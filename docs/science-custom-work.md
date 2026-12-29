# Connected science and custom-work inquiries

For a self-guided study, start with [source records](collection-data-lab.md), check [comparison limits](collection-browser-usability.md) and keep an [editable report](scientific-reports.md). The revenue experiment below is a proposal. It establishes no service commitment.

## Pick a question and a source

| Research question | Start here | Check before interpreting |
| --- | --- | --- |
| Which months or station runs meet my thresholds? | [Heat & Rain study reports](weather-study-reports-20261208.md) | Check qualified station-days, missing neighbors and the report cap. Corn heat accumulates over the applied date pair. |
| How does the pollen assemblage change with depth? | [Cheyenne Bottoms pollen core](kansas-pollen-core-20261208.md) | Compare group shares using the sample denominator. Inspect upper and lower sections separately across the sediment break. |
| How do indexed records vary by group or year? | [Biodiversity group figures](biodiversity-record-figures.md) | Birds, mammals and insects fall within Animalia. Summing a class with its parent counts some records twice. |
| What did a provider return for this selection? | [Kansas Record source desk](kansas-source-desk-continuity-20261208.md) | Retain the displayed page and filters. Read the unit for each row before comparing values. |
| How do I take the result with me? | [Scientific reports](scientific-reports.md) | Capture the applied investigation and export a copy with its references and limitations. |

The science hub at `/science` opens five source-backed labs and the existing
three-area year comparison report. Its question and year controls open each tool's
native window. Locations, units, observation clocks and coverage remain
specific to that tool. A soil station is not substituted for a Topeka reading.

### Taking year-to-year changes into an analysis

The comparison's CSV and JSON downloads include the same guarded change shown
on the page: the selected reference year minus the comparison year. The direction
is explicit even when the selected year is earlier. A percentage measure changes
in **percentage points**; other measures retain their original units. A reported
zero and a zero change remain numeric zero.

A change requires a finite value and complete, valid provider coverage in both
periods. Missing values, partial coverage and invalid counts produce a blank CSV
change or JSON `null`, with `missing`, `partial` or `invalid` coverage respectively.
`complete` describes provider-date support, not statistical significance or a
causal relationship. Calendar years and months can have different expected day
or assessment counts. No interpolation or common daily/spatial footprint is
introduced.

These are additive fields in the existing `kfm.science-comparison/v1` export.
CSV retains its original columns and separate selected/comparison rows, appending
`change_from_year`, `change_to_year`, `change_value`, `change_unit`,
`change_coverage`, `change_method` and `change_provider_sources_json`. Both row
roles repeat the same directed change; do not sum them. The last column retains
the provider capture records for both selected years alongside the existing
display snapshot identity. JSON adds `changeDirection` and a `change` object to
each annual/monthly pair, retaining the original values, source identities,
methods and limitations. Downloads leave the in-memory investigation unchanged.

### Directory navigation — November 29, 2026

The directory keeps its search, topic and starting year in the public page URL
(`q`, `topic`, `year`). An explicitly opened listed place adds a validated
`place=tool:id` selection. Back, Forward and reload restore these controls.
Search is bounded to 120 characters; unknown topics and years fall back to the
default. Edits replace the current history entry, retaining router state,
unrelated parameters and anchors. No browser storage or automatic data read is
added. History failures leave the controls usable; Clear returns focus to search.
Text entered while the page is still loading becomes the first search when the
directory starts. The incoming year and other compatible URL settings carry
forward with the new search.

Search matches word beginnings after case/accent normalization: `rain` finds
Rain and Rainfall rather than incidental substrings in Grain or Terrain.
Existing story instructions and limits are searchable alongside their titles
and source names, so useful questions such as `river flow` remain discoverable.
Cards label coverage and source separately. An empty search offers the source
catalogue and original-record library as well as Show all labs; it does not
imply that a missing lab means missing source data.

### Finding a covered place — December 1, 2026

Native cards now search the station, county and modeled-point names and IDs in
the same manifests the labs use. For example, `Wichita rain`, `Finney drought`,
`Oakley moisture`, `Shawnee AQI`, `Topeka solar` and `Sedgwick comparison` find
the relevant tools. This searches catalogue metadata, not observation rows or
live source health. The existing word-prefix, case/accent and topic behavior is
preserved; starting years are selected with the year control.

Each native card offers a listed-place chooser and an explicit open link. A
unique named match prepares that choice; generic or multi-place matches require
a choice. Changing the select never navigates or reads data. The visitor must
activate the named link. That explicit open retains the choice in the directory
return URL; ordinary modified/new-tab opens keep their tab behavior. A new search,
topic change or Clear removes the previous choice. Options show source IDs and label the support as a
weather station, assessed/reporting county, soil station, modeled query point
or the report's existing registered area association.

An unopened place choice belongs to the current search and topic. Leaving that
view discards it; typing the earlier query again does not restore an old draft.
Back/Forward restores the URL's explicit place even after an unopened select
edit, including navigation between equal URL values. Changing only the starting
year retains the prepared place and updates its destination. A place-only return
also offers Clear filters, which removes the choice and returns focus to search.

Similar names remain distinct: Wichita County is not the Wichita/Sedgwick report
association or the Wichita weather station. No city-to-county expansion, nearest
station, coordinates or private attributes are inferred. Finney does not become
an EPA reporting county and Topeka does not become a soil station. Other Atlas
workspaces keep their own controls; no new location coverage is assigned to them.

A listed-place link reuses the public science allowlist and existing context
handoff. It replaces the tool's primary place while retaining supported time
and same-tool measurement controls. An explicit new year clears incompatible
dates. Selecting the old comparison county as the new primary clears that
comparison selector and lets the native reader choose a distinct default.
Unsupported metadata cannot create a guessed or unsafe link. Comparison places
are offered only when their recorded station, drought county, AQI county and
modeled point are all present in the corresponding manifests.

Source files, observations, scientific calculations and admission/release states
are unchanged. The index and controls stay in existing `app/science`, tests and
this guide under Directory Rules / accepted ADR-0029. Reverting these consumer
files restores the previous description-only search; no data migration is needed.
Model/component tests check named retrieval, ambiguous supports, all listed
places in all six starting years against the actual native parsers, retained
context and fail-safe destinations. The existing isolated desktop/phone journey
also defines a keyboard place-selection and handoff check; an authored definition
is not a claim of local browser acceptance or deployment.

The starting year applies only to the dated native labs and year comparison.
Other workspaces keep their own controls and coverage. The newer map-backed
welcome layout, packaged observations and scientific calculations are unchanged.
Existing `app/science/`, `tests/` and `docs/` own these changes under the
responsibility placement basis of Directory Rules v2 / accepted ADR-0029.
Revert the directory component, model, stylesheet and tests together; no data
migration is required. Local validation and deployment remain separate.

The shared science navigation identifies the active tool and offers a custom
work inquiry tied to its current normalized selectors. Thresholds retain their
native stored units; inspected dates travel only where the lab already supports
them in its URL. Navigation does not certify that a snapshot has loaded or that
a finding has passed scientific review.

### Context continuity — December 1, 2026

Switching science tools carries the inspected calendar year and supported month
or date selectors. A daily date is carried into County Drought only when it is an
actual Tuesday assessment date; navigation never rounds it to a nearby week.
An inspected date inside a multi-year drought window selects that date's year
for the destination. A two-year report or drought range remains intact when
reopening the current tool; other tools use their own native clock windows.

Location handoff reuses the comparison report's three recorded area associations:
Topeka/Shawnee, Wichita/Sedgwick, and Dodge City/Ford. County identity can also
travel directly between drought and AQI where the target's registered coverage
permits it. These are navigation associations between specific station, county
and modeled-grid supports, not collocation, interchangeable measurements or
evidence of scientific compatibility. No nearest station is inferred. Soil
keeps its two registered sites; an unmatched handoff tells the visitor to choose
a destination site. Only the primary location crosses tools. Measurement
thresholds, units and secondary places remain specific to their own tool.

The destination preview says what is carried and when a date or location cannot
be carried. Reopening the same tool retains its complete normalized controls,
including Heat & Rain's consecutive-day event kind and duration. Changing the
starting year retains that tool's measurement controls but clears dates and
corn windows outside the new year.

The Science & Labs brand link returns through `/science` with a bounded public
`context` selector. Search, topic and starting-year edits retain that context;
Back/Forward restores it. An early input before hydration does not erase it.
The directory explains which investigation is being continued. Clear filters
deliberately removes the context as well as the filters. Only native science
links consume it; notebooks and other workspaces retain their existing routes.
Each native card describes its destination handoff before navigation. The year
comparison shortcut says to choose an area when the source has no registered
report-area association.
Unknown, foreign, repeated and private context fields are refused by the same
public selector allowlist used for inquiries. This adds no browser storage,
provider acquisition or private data transfer.

Existing `app/science/`, `tests/` and this guide own the change under Directory
Rules v2 and accepted ADR-0029. Revert the handoff, directory and navigation
change together to restore year-only switching; no data migration is involved.

## What a visitor can request

`/science/services` offers three separately scoped conversations:

- A **custom evidence brief**: one useful question with source-linked figures,
  explicit coverage and a reproducible data appendix.
- A **reusable data pack**: a documented table, units, quality flags, source
  lineage and preparation steps for an agreed use.
- A **guided team walkthrough**: a question-led session using the public tools,
  with a reading guide and next steps.

The existing `/compare?what=years` report is the free worked example. All public
science tools, self-service reports and downloads remain free. The inquiry page
quotes no prices or delivery dates and takes no payment. Availability, scope,
data suitability, deliverables and pricing must be agreed before work begins.

## Draft handling

The inquiry builder composes text on the visitor's device. It does not submit a
form, save the fields to browser storage, add analytics or send an email. The
visitor can copy or download a text brief, or explicitly open an email draft to
the existing public contact `Andy.barta.pro@gmail.com`. Their email application
controls the eventual send. A selectable text fallback remains available when
clipboard access fails. Form text and feedback follow the current selection.

Only exact public science routes and documented, bounded selectors can enter
the starting-analysis link. Arbitrary URLs, repeated keys, credentials,
coordinates, fragments and unknown selectors are rejected. The link contains
settings, not private data or an assertion of a verified result. Visitors should
describe a general area and omit sensitive records from an initial inquiry.

## First revenue experiment

Start with a small custom evidence brief because the existing comparison report
already demonstrates the deliverable. Offer one agreed question, place and
period using suitable available data. Discuss the effort, revision boundary and
quote directly; do not promise a county, field or time period the source cannot
support. Reusable data preparation and team walkthroughs are adjacent options
to qualify through actual inquiries.

This is a proposed business experiment, not evidence of buyer demand, booked
revenue or guaranteed earnings. Kansas organizations already offer related GIS,
cartography, data development and custom web mapping services; that establishes
an existing service category rather than demand for KFM specifically.
[K-State GISSAL services](https://www.k-state.edu/gissal/services/),
[Johnson County AIMS](https://www.jocogov.org/department/aims).

Use conversations to learn the buyer's question, current alternative and desired
output before expanding the service. This follows the SBA's guidance to assess
demand, competition and customer needs. Track qualified inquiries, agreed scopes,
completed paid work and actual delivery effort separately; a draft email or page
visit is not a sale.
[SBA market research guidance](https://www.sba.gov/business-guide/plan-your-business/market-research-competitive-analysis).

No checkout, paid data API, subscription, sponsorship promise or automatic
outreach is part of this implementation. Source terms, attribution, data quality
and scientific limitations remain attached to any proposed deliverable.

## Validation and delivery boundaries

`tests/science-handoff.test.mjs` checks native route windows, manifest coverage,
selection retention, URL rejection and inquiry text. Component tests cover
launcher/navigation and copy/download/email behavior. Source parity receipts,
CI, local browser review and public deployment each have their own evidence.
Scientific review and dataset admission remain pending; dataset release remains
unreleased. Reverting the connected-science change removes the inquiry surface
without a database migration or payment cleanup.
