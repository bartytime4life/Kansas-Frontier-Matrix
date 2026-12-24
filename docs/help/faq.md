<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/help/faq
title: KFM questions and answers
type: guide
version: v1.0
status: active
owners: ["project-owner"]
created: 2026-12-23
updated: 2026-12-23
policy_label: public
owning_root: docs/
responsibility: "Answer the questions people ask first, in one or two sentences each."
truth_posture: "CONFIRMED against the website, the released data and the code on 2026-12-23; system support not tested is marked."
related:
  - docs/help/README.md
  - docs/help/how-it-works.md
  - docs/help/work-with-kfm.md
  - docs/gallery/data-catalog.md
[/KFM_META_BLOCK_V2] -->

# Questions and answers

[About KFM](#about-kfm) · [The data](#the-data) · [Using it](#using-it) · [Installing it](#installing-it)

## About KFM

### What is Kansas Frontier Matrix?

A website, a set of free datasets and the tools behind them, all about Kansas. It brings together public records on
people, water, weather, farms, land and history, and shows where each number came from.

### Is it free?

Yes. The website, the released datasets, the charts and the code are free. Custom work is separate and priced by quote.
See [Use KFM for a project](work-with-kfm.md).

### Is it an official government site?

No. KFM is an independent project built by its owner. It uses records that agencies publish, and no agency runs it or
endorses it. For anything official, use the agency's own page, which KFM links to.

### What is "the KFM suite"?

The website, the released data, the guides, and the optional tools you can run on your own computer. See
[how the parts fit together](suite.md).

## The data

### Where do the numbers come from?

From the U.S. Census Bureau, USGS, NOAA, USDA, FEMA, the University of Kansas and the Newberry Library. The
[data catalog](../gallery/data-catalog.md) names the source of every table.

### How current is it?

The map asks agencies for their latest records when you open it. The 17 released datasets are fixed copies from
December 2026, and each one covers different years. The [catalog](../gallery/data-catalog.md) lists them.

### How do I know a number is right?

You can check that KFM did not change it: every file has a fingerprint and a link to its source.
[How KFM works](how-it-works.md#check-it-yourself) shows how to do that in a few seconds. KFM cannot promise that the
agency was right, so each dataset's page also lists what it cannot tell you.

### Why is there a gap in a chart?

The agency published no figure, sometimes to protect the privacy of a few farms or businesses. KFM shows the gap and never
fills it with a guess.

### Can I use the data in my report, class or business?

Yes, for all but two files. Name the source, as the catalog shows. The exceptions are `county_boundaries.geojson` and
`county_versions.csv`, which are for non-commercial use only. Most flat county maps on the website are drawn from the same
outlines, so the same limit covers them. See [what you may reuse](work-with-kfm.md#what-you-may-reuse).

### How should I cite it?

Name the agency first, then KFM and the version. For example:

> U.S. Census Bureau, Population Estimates Program, in Kansas Frontier Matrix, *Kansas county population estimates* v1,
> released December 22, 2026. https://github.com/bartytime4life/Kansas-Frontier-Matrix

GitHub's **Cite this repository** button gives a citation for the project as a whole.

### Do you have data for other states?

No. KFM covers Kansas only. The programs that read each source are open, so they are a good starting point for another
state.

### I found a mistake. What happens now?

Send it with the [correction form](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/new?template=evidence_correction.md).
Released files are never edited. A fix becomes a new version, and the old one stays available.

## Using it

### Do I need an account?

No. There is no sign-up and no key.

### Does it work on a phone?

Yes. The map, county pages, labs and games all work on a phone.

### Can I put a chart or map on my own site?

Charts, yes. Link to the picture, keep its source line, and follow the examples in
[Link KFM to your own work](suite.md#link-kfm-to-your-own-work). For a map view, use **Share current view** and link to it.

### Can I trust Chat with KFM?

Use it to find and understand things. It can be wrong or incomplete, and its answers are not released data. Check any
number against the source it names before you use it.

### Does the website track me?

There is no account, and the places you keep stay in your browser. Outside services that supply map pictures can see
your connection, as with any web map. The [privacy page](https://kansasfrontiermatrix.com/privacy) explains it in full.

## Installing it

### Do I need to install anything?

No. Open [the website](https://kansasfrontiermatrix.com). Install KFM only if you want to check the data with its own
tools, change the code, or run the private tools.

### Which computers does it run on?

The website, the data files and the charts work on anything. The rest was tested on Linux:

| Part | Linux | Mac and Windows |
|---|---|---|
| Python tools and data checks | Tested | Not tested |
| Site copy | Tested | Not tested. It uses Linux tools such as `flock`. |
| Private Studio | Tested | Not tested. It is written for Linux. |

On Windows, the Windows Subsystem for Linux is the likeliest way to run the last two. We have not tried it.

### How much space does it need?

About 1 GB for the repository with its full history, and up to 1.6 GB more if you install every part.

### Does it work without the internet?

The data files, the charts and the checks do. The map does not, because its layers come from outside services.

### How do I remove it?

Run `python3 scripts/dev/uninstall.py` to see what it would remove, then add `--yes`. Your private files stay unless you
ask. See [Uninstall KFM](uninstall.md).

---

[Help](README.md) · [Troubleshooting](troubleshooting.md) · [How KFM works](how-it-works.md) · [Use KFM for a project](work-with-kfm.md)
