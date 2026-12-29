# Labs

`/science` is the one page that lists the labs. It took over from three pages on December 29, 2026.

| What it shows | Address | Older address | Drawn by |
| --- | --- | --- | --- |
| The Field Lab and eight labs | `/science` | | `app/science/labs-front.tsx` |
| Every lab | `/science?show=all` | `/science` with a search or a filter | `app/science/science-launcher.jsx` |
| Charts and studies | `/science?show=charts` | `/labs` | `app/science/charts.jsx` |
| Subjects and map sources | `/science?show=sources` | `/research` | `app/research/workspace.tsx` |

The front page has the Field Lab first, eight labs, one row called "All labs" and three next steps. Nothing else goes there.

## The eight labs

`BEST_LABS` in `labs-front.tsx` holds them. Each is a question its lab answers, in plain words, with a small picture of the lab's own
records and the source under it. To put another lab on the front, take one off: eight is the most the page shows.

The pictures are drawn from `lab-marks.json`, which `node scripts/build-lab-marks.mjs` writes from the files the labs use. A year with a
missing part is left out. `tests/labs-page.test.mjs` fails when the pictures and the records no longer agree.

## Older addresses

`app/science/labs-address.mjs` holds the three parts, the address each took over, and the sections other pages link to.

- `server/friendly-addresses.mjs` sends `/labs` and `/research` here with everything after the `?`: a chart, a saved view of it, a search,
  a set of map sources to compare. The browser keeps the `#` part.
- An older link to a section, such as `/science#data-coverage`, is sent to the part that holds it, and a closed section opens (`open-section.tsx`).
- `recordRoute()` still answers `/labs?story=…`, on purpose: reports saved before the change are checked against it. Pages that show such
  a link pass it through `labsAddress`.

The labs themselves did not move: `/labs/river-flow` and the rest keep their addresses.
