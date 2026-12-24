<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/installation
title: Install and configure KFM locally
type: guide
version: v1.2.0
status: repository-grounded; local-development-only
owners: ["@bartytime4life"]
created: 2026-09-27
updated: 2026-12-24
policy_label: public-documentation
current_path: docs/installation.md
owning_root: docs/
responsibility: current local dependency installation and configuration paths
truth_posture: CONFIRMED command definitions inspected at main@d4d84171653a2f2582b48ece511dc010857fde15; quick start, update and uninstall steps run from a clean copy of main@4bf2e4e9 on 2026-12-23; recorded runtime results retain their exact application revision; deployment and provider acceptance require separate evidence
related:
  - ../README.md
  - ../apps/site/README.md
  - ../tools/ci/README.md
  - ../scripts/dev/BOOTSTRAP.md
  - help/README.md
  - help/uninstall.md
  - help/troubleshooting.md
[/KFM_META_BLOCK_V2] -->

<!-- kfm-showcase:start -->
<p align="center">
  <a href="../README.md#see-it-in-action"><picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-banner-installation-dark.svg" /><img src="brand/readme/kfm-banner-installation.svg" alt="Installation banner: pick the piece you need, install only that." width="100%" /></picture></a>
</p>
<!-- kfm-showcase:end -->

# Install and configure KFM locally

<!-- kfm-showcase:start -->
<p>
  <a href="#install-and-configure-kfm-locally"><img src="https://img.shields.io/badge/guide-installation-1f3a66?style=flat-square" alt="guide page" /></a>
  <a href="#install-and-configure-kfm-locally"><img src="https://img.shields.io/badge/read-~9%20min-6b6b6b?style=flat-square" alt="About 9 minutes to read" /></a>
  <a href="../README.md"><img src="https://img.shields.io/badge/%E2%86%A9-project%20home-0b1f3a?style=flat-square" alt="Back to the project home" /></a>
  <a href="../README.md#take-the-tour"><img src="https://img.shields.io/badge/tour-10%20workspaces-2f6f4e?style=flat-square" alt="Take the Explorer tour" /></a>
</p>
<!-- kfm-showcase:end -->

<!-- wiki:start -->
**You do not need to install anything to use KFM.** Open [kansasfrontiermatrix.com](https://kansasfrontiermatrix.com), or
download a table from the [data catalog](gallery/data-catalog.md). This page is for people who want to check the data with
its own tools, run the site copy, keep private files, or change the code.

<!-- gallery:start picture paths -->

<picture><source media="(prefers-color-scheme: dark)" srcset="gallery/pictures/paths-dark.svg"><img src="gallery/pictures/paths.svg" width="100%" alt="Five ways to use KFM. Just look: Open the website. It works on a phone and needs no account. Needs: Nothing to install. Time: seconds. Use the data: Download a table, or clone the repository and open the CSV files. Needs: A browser, or Git. Time: about a minute. Run the checks: Install the Python tools and prove the released files are intact. Needs: Python 3.11 or newer. Time: about 5 minutes. Run the site copy: Build the preserved website and open it on your own computer. Needs: Linux and Node.js 22. Time: about 5 minutes. Keep private files: Start the Studio to read and hold photos and PDFs locally. Needs: Linux and Python 3. Time: about 10 minutes."></picture>

<!-- gallery:end -->

[Check the data](#quick-start-check-the-data) · [Run the site copy](#quick-start-run-the-site-copy) · [Start the Studio](#start-the-private-studio-on-linux) · [Update](#update) · [Uninstall](#uninstall) · [Full details](#evaluate-one-component-before-installing-everything) · [Troubleshooting](help/troubleshooting.md)

## Quick start: check the data

You need Git and Python 3.11 or newer. Copy the whole block into a terminal:

```bash
git clone https://github.com/bartytime4life/Kansas-Frontier-Matrix.git
cd Kansas-Frontier-Matrix
python3 -m venv .venv
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
python tools/validators/release/validate_published_release.py --all
```

Every line at the end should say `"outcome":"PASS"`. That means the 17 released datasets on your computer are exact
copies of what was released.

| Step | Time in our test | Space |
|---|---|---|
| Copy the repository | 31 seconds | 940 MB, more than half of it history |
| Install the Python tools | 5 seconds | 33 MB |
| Check every release | about a second | |

**Short on space?** Add `--depth 1` to the first command. The copy is then about 490 MB and everything above still works.
Only `make validate`, the full check of the project's rules, needs the history.

The next time you open a terminal, go back to the folder and run `. .venv/bin/activate` before anything else.

## Quick start: run the site copy

This runs an older, preserved copy of the website on your own computer. It is for testing. The newest pages are on the
[public website](https://kansasfrontiermatrix.com). You need Linux and Node.js 22.13 or newer in the 22 series.

```bash
cd apps/site/source
npm run install:ci
npm run build
../serve-local.sh
```

Open <http://127.0.0.1:4173>. The first start takes up to 40 seconds. Press Ctrl+C to stop it.

In our test the install took 27 seconds, the build 18, and both together used 1.5 GB. Map layers still come from outside
services, so the map needs the internet. [More about the site copy](#explorer-site-mirror).

## Update

Save or commit your own changes first. Then, from the repository folder:

```bash
git pull --ff-only
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
```

If you use the site copy, build it again from `apps/site/source` with `npm run install:ci` and `npm run build`.

If `git pull` stops, you have changes of your own that it will not overwrite. `git status` lists them. To go back to how
things were before an update, run `git switch --detach` with the ID of the earlier change, and `git switch main` to return.

## Uninstall

```bash
python3 scripts/dev/uninstall.py
```

This lists what the installers added and removes nothing. Add `--yes` to remove it. Your private files stay unless you ask
for them to go. [Uninstall KFM](help/uninstall.md) covers every option.

<!-- wiki:end -->

---

The rest of this page has the full detail for each part.

This guide covers the current repository checkout. Choose the component you need; the root Python tools, root JavaScript workspace, and Explorer Site have separate dependency installs. Run commands from the repository root unless a step changes directory.

**Setting up a second PC?** [Set up a second Linux machine](runbooks/local-pc-data-store.md#set-up-a-second-linux-machine) covers a test capture, storage, the Studio, scheduled data loads, backups and checking the website connection.

## Start the private Studio on Linux

**Trying it for the first time?** [Connect the Studio to a data store](help/suite.md#connect-the-studio-to-a-data-store)
has the short version. The rest of this section is about replacing an installation you already use.

Use a qualified checkout and an existing owner-local configuration. Inspect the revision and compile the capture module before starting a replacement:

```bash
git rev-parse HEAD
python3 -m py_compile tools/local_data/manage.py
```

**Check the capture module before replacing an installation.** From the repository root, run `python3 -m py_compile tools/local_data/manage.py`. Stop on error and retain the working installation. The [December 8 failure](reports/documentation-review-20261208.md) was specific to `d0192637`. Compilation succeeded at `fcc5df77` with Python 3.14.4. That check exercises syntax only. Verify imports, a disposable capture and its receipt separately before using a private store.

From a qualified checkout, `./tools/local_data/intake_studio/start-local.sh` opens the signed-in Studio at `http://127.0.0.1:8776/studio`. On first use the interactive launcher supplies the setup code. Reuse requires a matching source fingerprint. An administrator can inspect the workspace settings with `./tools/local_data/intake_studio/studio-admin.sh workspace show`. Connect only the intended private roots. A clean checkout alone contains neither the owner's archive nor its observations. [Studio workflow](runbooks/local-intake-studio.md) · [First-owner setup and recovery](runbooks/private-studio-accounts-recovery.md)

## Evaluate one component before installing everything

For a first technical review, follow one feature from its guide to code and tests.
The [wiki development guide](wiki/Development-and-Validation.md) connects the
installation choices below to an evidence-based evaluation path; the
[architecture guide](wiki/Architecture.md) explains the component boundaries.

| Your immediate goal | Choose | A useful first result |
|---|---|---|
| Inspect a user flow | Public feature source and regression tests | Identify expected behavior and failure states before starting a runtime |
| Run the map application | Explorer Site mirror | A locally built page with explicit unavailable-data states where assets are absent |
| Check repository contracts | Hash-locked Python profile | A result tied to the selected validator and revision |
| Examine local source holdings | Local-data tools | An inventory with source identity and bounded storage implications |

For an existing installation, record the source revision, listening origin and
physical state directory before making changes. A new source tree must not
silently replace the persistent store or reset browser-local records. The
[local operation guide](../apps/site/source/docs/local-pc-consolidation.md)
contains dated recovery examples; inspect the actual service configuration
instead of treating historical machine paths as defaults for your installation.

## Prerequisites

<!-- kfm-showcase:start -->
<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="brand/readme/kfm-install-paths-dark.svg" /><img src="brand/readme/kfm-install-paths.svg" alt="Four installable components — local data store, validators and fixture API, shared JavaScript and MapLibre, and the Explorer Site — each with its tools and the command that starts it." width="100%" /></picture>
</p>

<sub>Illustration, not a data product — this page's text is authoritative. See <a href="brand/readme/README.md">README artwork</a>.</sub>
<!-- kfm-showcase:end -->

| Component | Required tools | Dependency source |
| --- | --- | --- |
| Local data inventory and storage | Python 3.11 or newer | Python standard library; no package install |
| Repository validators and fixture API | Python 3.11 or newer, Git, and Make for Make targets | `tools/ci/python-test.lock` through `tools/ci/install_python_ci.py` |
| Shared JavaScript packages and MapLibre tooling | Node `>=22.13 <23`, pnpm `11.17.0` | Root `pnpm-lock.yaml` and `pnpm-workspace.yaml` |
| Explorer Site mirror | Node `>=22.13.0` on Linux; `flock`, `curl`, `sha256sum`, GNU `timeout` | `apps/site/source/package-lock.json` through `npm run install:ci` |

The Site's `apps/site/source/` tree is outside the root pnpm workspace. Its own `package.json` declares the runtime and development dependencies, including a locally vendored Vinext tarball. Do not run root pnpm commands as a substitute for the Site install. Root `lint`, `test`, and `build` are intentional `WORKFLOW_HOLD` scripts; `make ui-build` is also a hold for the retired Explorer Web app.

## Checkout and Python checks

Clone once, or enter your existing checkout without replacing local edits:

```bash
git clone https://github.com/bartytime4life/Kansas-Frontier-Matrix.git
cd Kansas-Frontier-Matrix
git status --short
python3 -m venv .venv
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
make validate
```

The installer selects the committed, SHA-256 hash locked test profile and installs the local metadata-only root distribution. It may contact the package index. `make validate` runs the current repository validator and schema/contract test baseline; use the target README and focused checks for the area you change. The root wheel does not contain the Site, an importable KFM SDK, datasets, or a deployed service.

On Ubuntu 24.04, `scripts/dev/bootstrap.sh --check --json` inspects the Python, Node, pnpm, and Git prerequisites without installing. Its default apply mode also installs root dependencies and tries to register pre-commit hooks. The root test extra does not declare `pre-commit`, so use `--no-hooks` unless a compatible `pre-commit` executable is already in `.venv`. The helper's Python install uses the version ranges in `pyproject.toml`; use the hash locked command above when reproducibility matters. See [bootstrap details](../scripts/dev/BOOTSTRAP.md).

## Repository-wide Python test setup

For repository-wide Python collection, create and activate a **new** virtual
environment using CPython 3.12 on Linux x86_64, then run from the repository root:

```bash
python tools/ci/install_full_local_test.py --plan
python tools/ci/install_full_local_test.py
python -m pytest --collect-only -q -p no:cacheprovider tests
```

`--plan` validates the committed inputs and prints the fixed commands without
installing anything. The default command requires a virtual environment, checks
every lock and local package before installation, delegates to the existing
`all-local-test`, `water-pilot`, `geo-transforms`, `nwm-netcdf` and
`geoparquet-pyarrow-25` profiles and the separate CLI installer, then runs
`pip check`. A failed step stops setup; discard the disposable environment or
resolve the failure before retrying. Installation may contact the package index.

The complete bundle targets CPython 3.12 because the experimental PyArrow profile
pins a `cp312` wheel and producer identity. Its hash is not relaxed for Python
3.11. Smaller component profiles retain their own supported interpreters. This
does not change the root distribution's Python requirement, install the Site's
JavaScript dependencies, fetch source datasets, or start services.

The `python-dependency-lock` workflow installs this bundle into a fresh 3.12
virtual environment, and its `collect-full-local` job collects `tests/` under
the existing bounded Python network guard, which proves the tests can be
imported. The separate `full-python-suite` workflow, which has no path filter
and so runs on every pull request and push to `main`, installs the same bundle
and its `test-full-local` job runs all of `tests/` with
`KFM_NO_NETWORK=1`, `PROJ_NETWORK=OFF` and `OPA_BIN` set to a checksum-pinned
OPA 1.19.0. It leaves `tools/ci/kfm_no_network` off `PYTHONPATH` because the
serving tests bind loopback HTTP servers, which that guard denies. The run takes
about 12 minutes. To reproduce it locally, set the same variables and run
`python -m pytest -q -p no:cacheprovider tests`. Browser acceptance,
native-process isolation and release remain separate checks.

## Shared JavaScript workspace

For changes to the remaining root workspace packages or MapLibre tooling, use Node 22 and the declared pnpm version:

```bash
node --version
pnpm --version
pnpm install --frozen-lockfile
```

The committed `allowBuilds` policy in `pnpm-workspace.yaml` controls dependency build scripts. Stop on a lockfile mismatch or an unreviewed build request; review the exact package and version before changing the policy. Use a package-specific command that exists in that package's `package.json`. There is no root Explorer Web install or runnable `explorer-web` filter in this checkout.

## Explorer Site mirror

The runnable repository Explorer is the preserved Site source mirror, including
subsequent repository safety and recovery overlays. It uses its own npm lockfile;
it is distinct from the public Node composition described above. On Linux:

```bash
cd apps/site/source
npm run install:ci
npm run build
../serve-local.sh
```

The launcher prints its URL and defaults to `127.0.0.1:4173`. It serves through
the Site's protected direct Miniflare runtime and never falls back to raw
`wrangler dev`. It accepts only `SITE_HOST=127.0.0.1`, ports 1024–65535 and
Node 22.13 or newer. Unsupported settings or `.env`, `.env.*`, `.dev.vars` or
`.dev.vars.*` files in `apps/site/source/` stop startup before local storage
setup or migrations. Keep private configuration files outside this Site
checkout. Set `SITE_PORT` to a supported unused port if the default is occupied.

On first use, it initializes an empty local D1 schema, reapplies the additive
`drizzle/` migrations on every launch, and retains local D1/R2 simulator state
in ignored `.wrangler/local-state/` (set `SITE_STATE_DIR` to use another
directory). It refuses to start if the migration files and
`drizzle/meta/_journal.json` disagree. `npm run dev` is a separate development
command; the launcher above exercises the built local Worker. The source tree
and local bindings contain no hosted private D1 rows, R2 uploads, or live
provider snapshot.

To check the Site the same way the `explorer-site` workflow does, run `make site-check` from the repository root. It installs from the Site's lockfile, then runs lint, typecheck, the build with its node tests, and `apps/site/smoke-local.sh`, which checks every API route that can answer without a provider against a temporary local state. Neither the tests nor the smoke need provider network. See [Site setup](../apps/site/README.md) and the Site's [feature notes](../apps/site/source/README.md).

For manual verification, build before running tests that import generated
`dist/server` output. From `apps/site/source/`, after installation:

```bash
npm run build
node_modules/.bin/tsc --noEmit --incremental false
node --test tests/*.test.mjs
npm run lint
SITE_PORT=4191 ../smoke-local.sh
```

Choose an unused smoke port. This is an explicit manual sequence; the existing
`make site-check` orchestration remains unchanged. Use `../serve-local.sh` for
the built Worker; a raw `vinext start` command does not supply its Cloudflare
runtime/binding environment. [Explorer guides](../apps/site/source/docs/README.md)
and the [current review](reports/documentation-currentness-review-20261111.md)
separate source checks, native browser acceptance, installed state and deployment.

## Local data and configuration

> **Water pilot setup — 2026-09-30:** use supported Python and the hash-locked
> `water-pilot` installer profile. The setup doctor, runnable read API, external
> candidate store and separate Site npm boundary are documented in
> [the water runbook](runbooks/water-pilot.md). No service or timer is installed
> merely by installing the packages.

The [curated baseline runbook](runbooks/github-data-baseline.md) documents the
historical source-data snapshot. Its GitHub data archives have been retired;
the offline plan and manifest remain available for provenance. An existing local
copy retains its source dates and unadmitted context status.

Keep private files outside the Git checkout. The local data tools need no third-party Python packages:

```bash
python3 tools/local_data/doctor.py
export KFM_DATA_ROOT="$HOME/KFM-data"
python3 tools/local_data/manage.py init
```

Use [the local data runbook](runbooks/local-pc-data-store.md) before moving originals or preparing imports. Storage initialization is not source admission, map display, or publication.

The root [`.env.example`](../.env.example) is a reference template, not an automatically loaded file. Export a value explicitly for the program that reads it. The current fixture API starts with `make governed-api-dev` on `127.0.0.1:8000`; `KFM_API_BIND` and `KFM_API_PORT` in the template are illustrative and do not change that listener. `KFM_MODEL_RUNTIME=mock` is the local readiness default; the template's `OLLAMA_HOST` is inactive under mock mode. Site runtime settings, such as the steward, Earth Engine and historical-map owner allowlists, the historical-map worker token and the Qwen endpoint, belong in private server configuration, never tracked files. The [Site setup](../apps/site/README.md#local-configuration) table lists each one and what its routes answer when it is unset. Site local D1/R2 bindings are simulated separately from production bindings.

Do not commit `.env`, credentials, downloaded source files, local D1/R2 state, or external data archives. A successful install or local launch proves only that the named local command worked; it does not establish hosted availability, admitted data, release, or publication.

<!-- kfm-showcase:start -->
<p align="center">
  <img src="brand/readme/kfm-divider.svg" alt="" width="100%" />
</p>

<p align="center">
  <a href="../README.md"><b>↩ Project home</b></a> ·
  <a href="../README.md#see-it-in-action">See it in action</a> ·
  <a href="../README.md#take-the-tour">Tour</a> ·
  <a href="../README.md#things-to-try">Things to try</a> ·
  <a href="../README.md#faq">FAQ</a> ·
  <a href="brand/readme/README.md">Artwork</a>
</p>
<!-- kfm-showcase:end -->
