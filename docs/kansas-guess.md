# Kansas Guess

`/kansas-guess` is a daily puzzle: name the county from its census population line or its shape. The rules are in `app/kansas-guess.ts`.

- The answer comes from a fixed shuffle of the 105 counties, starting December 22, 2026. No server or database picks it. Changing `FIRST_DAY`, the seed or the shuffle changes every past and future answer, and a test pins the first five.
- The day turns over at midnight Central Time for everyone.
- Clues alternate daily. Because 105 is odd, a county returns after 105 days with its other clue.
- Two misses show the other clue. Four show the founding year and the largest city. Each miss gives the miles and direction between county centers.
- Extra rounds pick a random county, never the current day's, and do not count.
- Guesses and streaks are kept in the visitor's browser under `kfm-kansas-guess-v1`. If storage is blocked, the game still plays.
- The answer can be found in the page's code. It is a game, so nothing is hidden.
- The link picture and the result picture are described in [county-poster.md](county-poster.md#pictures-to-send).

Clues come from the released county history (census counts 1860–2020, Newberry atlas outlines) and Kansas places. The outline is framed
again for the puzzle, because the county drawings share a scale with earlier, sometimes much larger, boundaries.
