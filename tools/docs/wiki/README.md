<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-docs-wiki-readme
title: tools/docs/wiki — Native GitHub Wiki Synchronization Helper
type: readme
version: v0.2.0
status: proposed; review-required; manual-operator-tool; derived-mirror-only
owners: OWNER_TBD — Docs steward · Documentation tooling steward · Repository owner
created: 2026-08-07
updated: 2026-12-23
policy_label: public-documentation-tooling; explicit-remote-write; dry-run-first
current_path: tools/docs/wiki/README.md
owning_root: tools/
responsibility: provide a bounded operator tool that mirrors reviewed docs/wiki pages into the separate native GitHub Wiki repository
truth_posture: cite-or-abstain; the tool transports reviewed bytes but does not approve content, create doctrine, establish release authority, or make the native wiki canonical
related:
  - ../README.md
  - ../gallery/README.md
  - ../../../docs/wiki/README.md
  - ../../../docs/wiki/Wiki-Maintenance.md
  - ../../../docs/doctrine/directory-rules.md
  - ../../../SECURITY.md
  - ../../../data/receipts/generated/README.md
notes:
  - "The native GitHub Wiki is a derived public orientation mirror, not a KFM authority root."
  - "Default execution is a dry run; remote mutation requires the explicit -Publish switch."
  - "The helper never force-pushes, deletes native-wiki pages, changes repository settings, or writes to the main KFM repository."
[/KFM_META_BLOCK_V2] -->

# `tools/docs/wiki/` — Native GitHub Wiki synchronization helper

> Manual, dry-run-first transport for copying the reviewed `docs/wiki/` page set into the separate `Kansas-Frontier-Matrix.wiki.git` repository.

## Authority boundary

This lane owns **documentation synchronization tooling**, not documentation authority. The controlling sources remain the reviewed files under `docs/wiki/` and the canonical repository materials they cite. The native GitHub Wiki is a derived public orientation mirror.

The helper may transport reviewed bytes after an authorized operator selects `-Publish`. It does not:

- approve or review wiki content;
- adopt doctrine, contracts, schemas, policy, evidence, or release decisions;
- change the KFM default branch or repository settings;
- merge a pull request;
- activate a live source or publish KFM lifecycle data;
- delete native-wiki pages;
- force-push or rewrite shared history;
- store credentials or tokens.

## Tools

[`build_wiki_pages.py`](build_wiki_pages.py) makes ten of the pages in `docs/wiki/` from the guides in `docs/help/`,
`docs/gallery/` and `docs/installation.md`. The words are written once. The tool changes only the addresses, because a link
such as `../installation.md` leads nowhere from the native wiki, which is a separate repository. It stops if a link leads to
a file or a heading that does not exist. It never contacts the wiki.

```bash
python3 tools/docs/wiki/build_wiki_pages.py            # write the pages again
python3 tools/docs/wiki/build_wiki_pages.py --check    # only report what is out of date
```

Run it after [`tools/docs/gallery/build_gallery.py`](../gallery/README.md), which fills in the charts. A new page also needs
its name in `$Pages` and `$SourcePageNames` in the script below; `tests/docs/test_wiki_pages.py` checks that the two lists
agree.

[`sync_kfm_github_wiki.ps1`](sync_kfm_github_wiki.ps1) publishes the pages. It performs this bounded flow:

```text
immutable KFM source commit
  -> allowlisted docs/wiki pages
  -> temporary clone of the native wiki
  -> staged path and whitespace validation
  -> dry-run plan by default
  -> explicit -Publish commit and push
  -> remote commit readback
```

The default source revision is the reviewed wiki-foundation merge:

```text
3b2c4dc05a2a30ed045e7a04a6d15d103ce83a0d
```

That first edition holds fewer pages than the list below, so always name a newer commit with `-SourceCommit`. Use an
immutable commit whose `docs/wiki/` source set has completed the intended repository review.

## Native navigation projection

The finite page set has 30 pages. Ten are copies made by `build_wiki_pages.py`; the
rest are written by hand in `docs/wiki/`.
Source links retain `.md` filenames for repository browsing. At synchronization,
`Convert-WikiLinks` maps exact allowlisted local Markdown and HTML links to the
native Wiki's extensionless routes, retaining fragments. External URLs and unknown
paths stay unchanged. The source-only README link points to the selected immutable
repository commit. Existing extra native pages are preserved.

The ten copies and four older mapped source files use lowercase paths. The four are
`builder-profile.md`, `visual-tour.md`, `engineering-case-studies.md`, and
`scientific-methods.md`.
The explicit source-name map projects them to `Builder-Profile`, `Visual-Tour`,
`Engineering-Case-Studies`, and `Scientific-Methods`. The three existing native
URLs remain stable; Scientific Methods is an additive page.
For the three renamed portfolio pages, the former source filenames remain
supported. Old and current local link destinations resolve to the same native
URLs. The selected source commit must contain the complete requested page set;
the historical default pin is not a target for publishing this 30-page edition.

Single-line Git outputs are captured as arrays before indexing so a commit SHA
cannot be truncated to its first character by PowerShell scalar enumeration.

## Requirements

- Git available on `PATH`.
- PowerShell 5.1 or PowerShell 7 (`pwsh`).
- The native GitHub Wiki initialized with at least one page.
- Git credentials authorized to push to `bartytime4life/Kansas-Frontier-Matrix.wiki.git`.
- No expectation that script execution supplies content approval or publication authority.

## Safe execution

Run the full preparation and validation path without committing or pushing. This names the newest commit on `main`:

```powershell
git fetch origin main
pwsh -File tools/docs/wiki/sync_kfm_github_wiki.ps1 -SourceCommit "$(git rev-parse origin/main)"
```

After reviewing the immutable source commit and staged page list, perform the explicit remote synchronization:

```powershell
pwsh -File tools/docs/wiki/sync_kfm_github_wiki.ps1 -SourceCommit "$(git rev-parse origin/main)" -Publish
```

Use a different reviewed source commit only when deliberate:

```powershell
pwsh -File tools/docs/wiki/sync_kfm_github_wiki.ps1 `
  -SourceCommit <40-character-commit-sha> `
  -Publish
```

`-KeepWorkspace` retains the temporary clones for troubleshooting. Without it, the temporary directory is removed in `finally` after success or failure.

## Page allowlist

The helper synchronizes exactly these native-wiki pages:

- `Home.md`
- `Kansas-in-Charts.md`
- `Data-Catalog.md`
- `Website-Tour.md`
- `How-It-Works.md`
- `The-KFM-Suite.md`
- `Install-and-Update.md`
- `Uninstall.md`
- `Troubleshooting.md`
- `FAQ.md`
- `Work-with-KFM.md`
- `Builder-Profile.md`
- `Visual-Tour.md`
- `Engineering-Case-Studies.md`
- `Getting-Started.md`
- `Project-Status.md`
- `Architecture.md`
- `Repository-Map.md`
- `Governance-and-Evidence.md`
- `Data-Lifecycle.md`
- `Domains.md`
- `Scientific-Methods.md`
- `Map-UI-and-AI.md`
- `Security-and-Sensitivity.md`
- `Development-and-Validation.md`
- `Contributing.md`
- `Glossary.md`
- `Wiki-Maintenance.md`
- `_Sidebar.md`
- `_Footer.md`

`docs/wiki/README.md` is intentionally excluded because it governs the source packet rather than serving as a native-wiki reader page.

## Safety and finite outcomes

| Outcome | Meaning |
|---|---|
| `NOOP` | The allowlisted native pages already match the selected source commit. |
| `PLANNED` | Staged diff validated; no commit or push occurred. |
| `APPLIED` | Commit pushed and the remote wiki branch read back at the same commit. |
| PowerShell error | Preconditions, clone, allowlist, staging, commit, push, or readback failed; no failure is converted into success. |

The helper verifies that no path outside the allowlist changed, runs `git diff --cached --check`, pushes without force, and verifies the resulting remote branch SHA.

## Validation boundary

Repository checks can verify the committed source, explicit publish gate, page allowlist, no-force posture, and remote-readback logic. They do not prove that:

- PowerShell is installed on every operator machine;
- Git credentials are valid;
- GitHub is available;
- the native wiki was synchronized in a particular run;
- the synchronized content is correct merely because transport succeeded.

A real publish run should retain the source commit, resulting wiki commit, operator, timestamp, and review reference in the relevant maintenance record or pull request.

## Correction and rollback

Before native-wiki synchronization, correct `docs/wiki/` through the normal repository review path. After an incorrect synchronization:

1. stop additional sync attempts;
2. identify the source and native-wiki commits;
3. revert the native-wiki commit or commit a corrected reviewed source set;
4. read back every affected page and link;
5. backport any emergency native-wiki correction into `docs/wiki/`;
6. follow `SECURITY.md` immediately if restricted or sensitive content was exposed.

Do not rewrite shared history merely to make the wiki appear clean.
