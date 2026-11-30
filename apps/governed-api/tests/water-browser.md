# Water browser boundary check

The opt-in [native browser test](test_water_browser.py) runs Chrome against the
actual Python governed API and a private, disposable serving store. Every
observation and review in this test is synthetic. Requests remain on loopback;
the browser sandbox stays enabled and the test adds no application routes.

| Transition or request | Required observation |
| --- | --- |
| Staged package, no activation | All three public views abstain without data. |
| Synthetic approved package | Bootstrap, layers and evidence bind the same package; station filtering preserves identity and exact observation values. |
| RAW, WORK, quarantine, candidate, object and database paths | HTTP 404 with a safe envelope; private sentinel bytes never reach the browser. |
| File/root/package query parameters or write methods | HTTP 400 or 405, with no data and no reflected private paths. |
| Withdrawn package | Previously visible observations are withheld on the next read. |
| Corrupt immutable object | HTTP 503 with a finite error and no data. |
| Original object restored | The same package answers again without reloading the browser. |

Every read batch compares all files in both temporary stores before and after.
Only explicit fixture setup changes the store between batches. Responses retain
`no-store` and `nosniff`; health continues to report readiness as
`NOT_ESTABLISHED`, even when synthetic views answer. Older fixture observations
remain marked `stale-accepted`; the test does not rewrite their source clocks.

## Run and inspect

The `water-browser-boundary` job in [water-pilot.yml](../../../.github/workflows/water-pilot.yml)
uses Python 3.12, the existing hash-locked Playwright driver and the runner's
installed Chrome. Opt-in launch failures fail the job. The ordinary Python
suite skips this browser check explicitly.

```bash
python tools/ci/install_python_ci.py water-pilot
python tools/ci/install_python_ci.py intake-browser
KFM_WATER_BROWSER_TESTS=1 \
KFM_WATER_TEST_CHROMIUM="$(command -v google-chrome)" \
KFM_WATER_BROWSER_ARTIFACTS=/tmp/kfm-water-browser \
python -m pytest -q -s -p no:cacheprovider apps/governed-api/tests/test_water_browser.py
```

The report records the exact source commit/tree, listed input hashes, synthetic
package and decision identity, native browser requests, exact response text and
digests, store comparisons and browser version. CI retains it for 14 days and
prints checksum-verifiable base64 chunks when browser assertions fail as well.
Verify the declared byte count and SHA-256 before interpreting a report; a green
test at one commit does not qualify another revision.

## Acceptance still required

This is the Python API's browser/HTTP boundary. The actual Explorer interface,
Worker adapter/private Site, human accessibility, hosted predecessor and
rollback remain separate. The [November 28 real-USGS package](../../../docs/runbooks/water-pilot.md#real-usgs-candidate-and-local-api-readback--2026-11-28)
still requires its retained capture for exact replay and accountable review.
Synthetic decisions here do not approve that package or alter its HOLD state.
Track those remaining requirements in [#4415](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4415),
[#3400](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/3400) and
[#4416](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4416).
