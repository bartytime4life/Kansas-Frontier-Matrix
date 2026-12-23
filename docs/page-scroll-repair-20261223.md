# Page scrolling repair (2026-12-23)

About 25 public pages could not be scrolled with a mouse wheel or the keyboard when opened directly: every
county page, About, Privacy, Kansas records, Kansas through time, the map guides, Civic atlas, Knowledge
search, Data lab, Curated snapshots, Today in my county, Kansas Guess, My places, Which map is older? and
the County family tree. Confirmed on the live site in Chromium before the fix.

**Cause.** `globals.css` put the Explorer map's full-screen lock (`overflow: hidden`) on `body`, so every page
started locked. Labs, Science and Topics had each added their own override; newer pages had not.

**Fix.** Pages now scroll by default. Only the two full-screen workspaces, the Explorer map (`.site-root`) and
the Event Observatory (`.event-workspace`), lock the page, and only while they are mounted. New pages need
no override. The older per-page overrides are harmless and were left in place.

Wide county tables used to spill past the right edge on phones. They now scroll inside their own box,
which can be reached with the keyboard. The "more seismometers" label on the earthquakes chart no longer runs off the edge.

**Checks.** `tests/page-scroll.test.mjs` fails if the lock returns to `body`. The `labs scroll: every public page`
cases in `tests/explorer-startup.browser.mjs` open each page in the sitemap at desktop and phone size and turn
the mouse wheel, so a new public page is covered as soon as it is listed.
