# Browser tests

Files named `tests/*.browser.mjs` open the built site in a real Chrome. `npm test` doesn't run them, because they need a running site. GitHub runs all of them on every pull request and on every change to the live branch.

| Workflow | What it opens |
| --- | --- |
| `pages-browser.yml` | Front page, menu, page look, Compare, county arrival, labs, map dates, smoke playback, research journeys |
| `public-core-repair.yml` | The big map and the pages around it (`explorer-startup.browser.mjs` and the files it imports), rivers, county search, aviation, fires, sky |
| `reviewed-water-browser.yml`, `evidence-drawer-continuity.yml`, `hosted-terrain-retry.yml` | One part of the big map each |

`tests/browser-tests-run.test.mjs` fails when a browser test runs in none of them. Add a new file to the list in `pages-browser.yml`.

A new commit on a pull request cancels the runs of the commit before it. Runs on the live branch are never canceled.

## Run one here

Build and start the site, then run the file:

```
npm run build
NODE_ENV=production PORT=5182 node server/start.mjs
NODE_PATH=$(npm root -g) node --test tests/opening-menu.browser.mjs
```

Most of them need Playwright. `KFM_TEST_CHROME` names another Chrome, and `KFM_NODE_TEST_ORIGIN` another address.
