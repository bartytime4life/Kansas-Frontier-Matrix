<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/wiki/scientific-methods
title: Scientific Methods
type: wiki
version: v0.3.0
status: proposed; orientation only; review required
owners: ["@bartytime4life"]
created: 2026-10-29
updated: 2026-12-24
policy_label: public
owning_root: docs/
responsibility: Provide a reader-oriented projection of the scientific-analysis explanation and proposed Kansas studies.
truth_posture: "CONFIRMED synthetic teaching execution and cited references; PROPOSED real-world studies; historical interface inventory; NEEDS VERIFICATION qualification and integration"
related:
  - ../architecture/scientific-analysis.md
  - ./README.md
  - ./Domains.md
  - ./Development-and-Validation.md
[/KFM_META_BLOCK_V2] -->

<!--
KFM_WIKI_SOURCE
page_id: Scientific-Methods
title: Scientific Methods
status: proposed scientific program; orientation only; independent review pending
updated: 2026-12-24
authority: explanatory orientation; no scientific qualification, policy, or release authority
source_path: docs/wiki/scientific-methods.md
previous_evidence_checkpoint: main@01bf54386be6d4c727373726587e32a24a73e6af; analysis-guide@c1e0de90604c0634b30846cad4a222d2c7023f24; teaching-run: 2026-11-26 CPython 3.12.14
reviewed_sources: main@fcc5df777150e40430b7570833297a6c00fb1141; hosted@ccdf1e3d112420cf6eb82c16354a44bd289e0e09
pictures: written between the gallery comments by tools/docs/gallery/build_gallery.py
publication_effect: public documentation only; no analytical engine, source admission, deployment, or data release
-->


<a id="top"></a>

# Scientific Methods

## Can these two observations answer the same question?

Suppose the bird chart rises between two years. Start with the [GBIF query](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/biodiversity-record-figures.md). Its unit is an indexed occurrence record. More reports can result from more observers, new submissions or changes to the index. To test a population trend, seek a study with comparable effort and coverage.

1. Record the provider, edition, geography, time window and unit of analysis for each value.
2. Check the measurement method and missing-value convention. A numeric zero, the string `"0"`, a null and an absent key require separate interpretation.
3. If those checks fail, show the values side by side with their limitations. Withhold the difference or trend.
4. Retain the filters and source references with the [report](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/scientific-reports.md). Generalize sensitive locations before sharing any permitted result.

## Work through a measured example

In the [Cheyenne Bottoms pollen study](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/kansas-pollen-core-20261208.md), choose a depth interval, inspect the counted pollen groups and denominator, then compare the dated controls with the modeled ages. Keep the break in the sediment record visible. In the [weather study](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/ccdf1e3d112420cf6eb82c16354a44bd289e0e09/docs/weather-study-reports-20261208.md), keep the station and period with the result and distinguish zero qualifying runs from unavailable observations. The [local Studio Research guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/fcc5df777150e40430b7570833297a6c00fb1141/tools/local_data/intake_studio/README.md#research) explains which questions a private archive can support.

**Turn an interesting map pattern into a question that can be tested.**

KFM's scientific opportunity is to connect Kansas observations, models, and
historical records without losing how each was obtained or what it can support.
The four real-world studies below and application integration remain
**PROPOSED**. The separate synthetic teaching run is reproducible; an installed
Science Pack and scientific qualification remain unestablished.

The [repository scientific-analysis guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/c1e0de90604c0634b30846cad4a222d2c7023f24/docs/architecture/scientific-analysis.md)
contains the detailed explanations, nine primary references, repository anchors,
assumptions, and validation limits. It is the maintained explanation; this page
is its shorter reading path.

## Seven ideas worth building carefully

| Scientific direction | What a KFM study would examine | A useful challenge to the result |
|---|---|---|
| Measurement support | What quantity was observed, over which place and interval, using which procedure? | Does the conclusion survive restoring each source's actual support and units? |
| Uncertainty propagation | How do input errors, shared calibration, and transformations affect a derived value? | Does the conclusion depend on an unjustified independence assumption? |
| Spatial and temporal validation | How well does a method predict a withheld region, station, or future period? | Does it outperform a simple baseline without neighboring-record or future-data leakage? |
| Bayesian model checking | Which assumptions, priors, and likelihoods explain the observations? | Do prior sensitivity, computational diagnostics, or held-out checks expose a weak model? |
| Causal study design | What would differ under a defined intervention and comparison? | Could confounding, selection, timing, or spillovers explain the association? |
| Inverse problems | Which different subsurface or process explanations fit the available evidence? | Do alternative parameter choices fit equally well but predict differently? |
| Experimental design | Which permitted observations or controlled comparisons would distinguish hypotheses? | Would the proposed study actually discriminate between the alternatives? |

The guide connects these directions to
[OGC observation concepts](https://www.ogc.org/standards/om/),
[JCGM measurement uncertainty](https://www.bipm.org/en/publications/guides),
[structured cross-validation](https://onlinelibrary.wiley.com/doi/full/10.1111/ecog.02881),
[Bayesian workflow](https://arxiv.org/abs/2011.01808),
[causal inference](https://miguelhernan.org/whatifbook),
[USGS inverse-model uncertainty](https://www.usgs.gov/publications/approaches-highly-parameterized-inversion-a-guide-using-pest-model-parameter-and),
and [NIST experimental design](https://www.itl.nist.gov/div898/handbook/pri/section1/pri11.htm).
These are methodological references, not adopted KFM standards.

## Four Kansas investigations to propose

| Investigation | A bounded first question | Keep this limit visible |
|---|---|---|
| Rainfall and river flow | Does a declared method improve a specified flow prediction over persistence or seasonality? | Test held-out catchments and future periods; do not infer flood safety or causal land-use effects. |
| Soil, vegetation, and heat | How does a stated vegetation proxy compare with its seasonal baseline? | Retain phenology, cloud gaps, aggregation, and proxy limits; avoid field-level diagnosis. |
| Groundwater and geology | Which alternative models remain compatible with withheld observations? | Display uncertainty and identifiability limits; a smooth 3D surface is not independent evidence. |
| Historical roads | Is a feature difference supported across two registered source editions? | Separate registration error and missing coverage from actual change; do not invent an event date. |

These are designs for review. No live data was acquired and none of these
real-world studies was executed by this documentation update. The synthetic
teaching run below is a first exercise before proposing any source or collection.

## A number with its assumptions attached

In the guide's **synthetic** water-level example, the change is `-0.5 m`.
With a stated positive error correlation, the derived standard uncertainty is
approximately `0.1414 m`; assuming independent errors gives `0.2828 m`.
Neither value is automatically a 95% interval. The point is to disclose and test
the error model, rather than pick the more attractive number.

## Run a first comparison

The guide now includes a [complete runnable rainfall/flow example](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/c1e0de90604c0634b30846cad4a222d2c7023f24/docs/architecture/scientific-analysis.md#run-a-synthetic-rainfallflow-comparison)
using Python's standard library and invented catchments. It fits 80 target days
from catchment A, then evaluates 40 future A days and 80 target days from unseen
catchment B separately. A training-mean comparator accompanies persistence and
the linear candidate; the guide declares units, forecast origin, split membership,
error metrics, and the unequal information requirements of those methods.

A teaching execution on November 26, 2026 with CPython 3.12.14 gave:

| Evaluation | Persistence RMSE (`m³/s`) | Candidate RMSE (`m³/s`) | Reading |
|---|---|---|---|
| Future period, same catchment A | 7.290 | 0.112 | Small candidate error under a deliberately favorable generator |
| Unseen catchment B, training period | 1.053 | 6.318 | Candidate fails the declared transfer rule |

The author knows and constructs the generating relationships, including B's
changed level and response. These results illustrate evaluation mechanics and
one constructed transfer failure. They establish no hydrological law, Kansas
forecast accuracy, calibrated uncertainty, or independently reviewed study.

The documented block was executed, its coefficients and metrics independently
recomputed, and fitting checked to remain unchanged after held-out target labels
were replaced. Previously observed flow remains allowed at each persistence
forecast origin. The guide explains this audit intervention and why post-result
changes need another exploratory record and fresh confirmatory evidence.

## How a study would become inspectable

<!-- gallery:start picture study -->

<picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/study-dark.svg"><img src="https://raw.githubusercontent.com/bartytime4life/Kansas-Frontier-Matrix/main/docs/gallery/pictures/study.svg" width="100%" alt="How a study is planned. The way to judge the result is written down before anyone sees the result. 1. Question: What is measured, where and when, and what data supports it. 2. Plan the test: How it will be scored, and what would count as failure. 3. A simple baseline: The plain answer that a better method has to beat. 4. Held-out data: Judged on places and years the method has not seen. 5. Shake it: Change the assumptions and see if the answer survives. 6. Report it either way: Limits and failures included, reviewed by someone qualified."></picture>

<!-- gallery:end -->

Keep exploratory work separate from the final evaluation. Record rejected models,
missing coverage, and deviations from the plan. Review scientific fitness
separately from software correctness and KFM release eligibility.

Existing repository candidates provide narrower pieces: precommitted synthetic
evaluation, proxy-disclosure coherence, and model documentation. They do not
establish authentic observations, calibrated predictions, or an integrated
scientific engine. Follow the guide's
[implementation-boundary table](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/c1e0de90604c0634b30846cad4a222d2c7023f24/docs/architecture/scientific-analysis.md#existing-repository-anchors-and-their-limits)
before proposing code. AI can assist an investigation; it cannot supply missing
measurements, independent review, or permission to release.

**Continue:** [Domains](Domains.md) · [Development and Validation](Development-and-Validation.md) · [Governance and Evidence](Governance-and-Evidence.md) · [Glossary](Glossary.md).
