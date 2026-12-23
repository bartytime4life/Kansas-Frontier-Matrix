# Getting around the site (2026-12-23)

A crawl of the live site found no broken page links, but over 20 lab and history pages had no link back to
the map, and pages added in December could be reached from only one or two places.

## What there is now

- **All pages** (`/all-pages`) lists every page by subject. `app/site-pages.ts` is the one list behind it.
- **The same links under every page** (`app/site-footer.tsx`): map, counties, labs, games, search and help. Pages that
  scroll inside their own frame place it themselves; `FRAMED_PAGES` names them. The map and the Event
  Observatory fill the screen, so their menus link to All pages instead.
- **Skip to content** is the first Tab stop on each page and moves focus to the page heading.
- The welcome screen's "Options" button is now "Menu" and holds links to All pages, Kansas counties and Today in my county.

## Adding a page

Add it to `app/site-pages.ts`, and to `PUBLIC_PAGES` in `app/crawler-discovery.ts` if search engines should see it.
`tests/site-navigation.test.mjs` fails until it is listed.

## Accessibility repairs

Checked with axe (WCAG 2.2 A and AA, plus its best-practice rules) on every page at 1280 and 360 pixels wide.

- The report and notebook panels on Sunlight and sky had dark text on a dark background.
- Links inside sentences are underlined where only colour set them apart.
- Three small text colours were darkened, small link targets on About were enlarged, and lab summary figures use valid list markup.
- County Observatory, Signal Studio and Earth Engine had blank space below the page end. It is gone.

An automated scan does not replace a check by someone who uses a screen reader. That is still to do.
