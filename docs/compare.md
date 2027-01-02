# Compare

`/compare` is the one place to put two things side by side. It took over from three tools on December 29, 2026.

| Choice | Address | Older address | Drawn by |
| --- | --- | --- | --- |
| Two places | `/compare?what=places` | `/labs/observatory` | `app/labs/observatory/CountyObservatory.jsx` |
| Two years | `/compare?what=years` | `/science/compare` | `app/science/compare/comparison-client.tsx` |
| Two records | `/compare?what=records` | `/labs/signals` | `app/labs/signals/SignalStudio.jsx` |

`/compare` alone opens two places. The Field Lab stays the place to guess first and then test.

## Older addresses

`app/compare/compare-address.mjs` holds the three choices and the address each took over. `server/friendly-addresses.mjs` answers
an older address with a redirect that keeps everything after the `?`: counties, years, a ready-made question, a sent view, a saved entry.
Saved notebooks keep the older address inside them, and pages that show such a link pass it through `compareAddress`.
Do not rename the keys in saved views or the names of the download files: work saved before the change depends on them.

## The order of the page

1. The three choices, then the picks. The first of the two is always cream and the second always violet, with a broken line. See [chart-style.md](chart-style.md).
2. The answer: a heading that names the two, one plain sentence where it can be said, then the figures.
3. Copy a link, download, print.
4. Closed parts (`app/compare/fold.tsx`). What is inside is drawn when it is opened. A link sent for one part opens it.
   Sources and method is always the last.

The picks stay in the address, so Back, Reload and a copied address keep them. A saved entry keeps its own name there until a new pick
is made, so Reload brings back its years, notes and private figures too. In two places, choosing the county that is already on the
other side swaps the two.

## What the page says, and when

- **A missing figure** reads "No figure", and its difference "Can’t compare". It is never zero.
- **Too close to tell** (two places): both figures come from a survey with a published 90 percent margin, and the gap is no larger than the
  square root of the two margins squared and added. Figures without a margin are simply compared.
- **A change between two years** is given only where no day is missing in either year.
- **Two records**: the sentence follows the straight-line link (Pearson r) without its sign. Below 0.2, no clear pattern; from 0.2, they
  "sometimes" moved together; from 0.4, "often"; from 0.7, "mostly". These words are ours, not a test against chance, and the page
  says that moving together does not show a cause. Under ten years, it adds that chance could explain it. A record that never changes
  gets its own sentence, because more years would not help.

## Adding a measure

Two places shows eight measures, listed in `essential` in `CountyObservatory.jsx`, with their plain names in
`app/compare/places-table.jsx`. Add a name there with every new measure. All other measures stay in the closed parts and the download.

## Tests

`tests/compare.test.mjs`, `tests/compare.browser.mjs` (needs Playwright), and the comparison and county tests in
`tests/explorer-startup.browser.mjs`.

## Why it opens quickly

Two places needs a few figures about each county's bridges, not the 24,877 records on the state list. They are
worked out ahead of time by `scripts/prepare-county-bridges.mjs`, with the same function the page used
(`countyBridges` in `app/labs/county-model.mjs`), and saved in `app/labs/county-bridges.generated.json`.
Run the script again whenever the state list changes; `tests/county-bridges-light.test.mjs` fails until you do, and
checks that every figure for all 105 counties matches the whole list.

The whole list is fetched only when someone chooses **Download every figure and step**, because that record names
every request behind it. The other three files are named in the page itself so they start coming at once.
