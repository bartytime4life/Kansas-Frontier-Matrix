# Getting around the site (2026-12-23)

A crawl of the live site found no broken page links, but over 20 lab and history pages had no link back to
the map, and pages added in December could be reached from only one or two places.

## The short menu (since 2026-12-30)

- **`MENU` in `app/site-pages.ts` is the whole menu:** the five words with at most five places each, a search box, Ask KFM, and one link,
  "Everything on the site". A new page does not go in it unless another place comes out.
- **Everything on the site** (`/all-pages`) lists every page. The box shortens the list as you type; the words stay in the address (`?find=`).
- **Search belongs to no word**, so the bar marks none on `/knowledge`.
- **Three pages were joined.** `/today` is the first part of a county page. `/topics` opens the Kansas map, and `/topics#water` its Water topic; the
  list of layers by subject is the expert map's topic guide. `/explore` is the "Map guides" part of Everything; the five guides keep their addresses.

## What there is now (since 2026-12-28)

- **One menu on every page** (`app/site-menu.tsx`, placed by `app/layout.tsx`). Five choices: Map, Counties, Stories, Labs, Data, with
  Search and Ask KFM beside them. The bar marks the choice a page belongs to. On a phone it is one Menu button.
- **A small Menu button on full-screen pages** (`<SiteMenu small />`): the map, its welcome, the county arrivals, the journey, Kansas through
  time, the Light Table, the Field Lab and the Event Observatory. `hasOwnMenu` in `app/site-pages.ts` names them. The Kansas
  model at `/` and `/kansas` has it too, and its steps keep the address `/kansas` ([the Kansas model](opening-view.md)).
  `tests/opening-menu.browser.mjs` checks this.
- **One list and one name for each page.** `app/site-pages.ts` fills the menu, Everything on the site (`/all-pages`) and the short row at the end of a page. A page's browser
  title starts with the same name.
- **A page's own tools** sit in one row below its title (`<PageTools>`, and `<LabTools>` on the labs).
- **"Map" opens the Kansas model.** The older map with every layer is "Expert map", at `/?map=expert`. The welcome opens from the "?" button or from `/?welcome=1`. The setting that kept it from opening is gone.
- **Back, Forward and Reload return to the same spot** (`app/keep-place.tsx`), also on pages that fill in after they open.
- **Filters, year and county are in the address** (`useKept` in `app/kept-in-address.ts`). The address is replaced, so a slider leaves no
  trail of Back steps. A value the page does not have falls back to the page as it opens.
- **Mistyped addresses** such as `/map`, `/games`, `/counties/Johnson` go to the right page (`server/friendly-addresses.mjs`). The
  "not found" page has a search box.
- **Skip to content** is the first Tab stop on each page and moves focus to the page heading.

## The first screen of a page (since 2026-12-28)

- **Name, one sentence, tools, result.** A page opens with its name, one plain sentence saying what it is for, its tools in one row, and
  then the first real result. Notes about sources and method come after the results. They are moved, not removed.
- **One page lists the labs**: `/science`. What goes on its front, and where the two older lists went, is in `docs/labs-page.md`.
- **The guided labs share one opening** (`app/labs/lab-start.module.css`). The switch to another lab, saving and sources sit in
  "Other tools, saving and sources".
- **County pages show five or six facts, then the six topics of the map, closed until tapped** (`app/counties/county-fold.tsx`,
  sections listed in `app/counties/county-topics.ts`). A new section goes inside a topic. They are the browser's own `<details>`, so its page search can look inside. `app/counties/county-sections.tsx` opens the section a link points to, opens
  all of them for printing, and remembers which were open for Back. A new section needs a title and one line saying what is in it.
  The page ends with three choices: compare it, print or share it, or go back to Kansas.
- **The map opens on the whole state** at any screen size when the address names no place. `app/map-start.tsx` holds the short list of
  starting maps. Nothing pops up over the map by itself.
- **An empty page says what to do next** and offers one example to tap.

`tests/to-the-point.browser.mjs` checks this on a phone and a desktop. It runs like the menu test below.

## One look (since 2026-12-28)

`app/look.css` holds the site's colors, headings, buttons, fields, cards and spacing: the dark navy of the county pages.

- **A page takes the look** by putting `kfm-look` on its outer element and `kfm-start` on the box with its name and first sentence. Its own
  stylesheet then lays things out and uses the `--kfm-…` colors, never its own page, card, text or edge colors. Colors that stand for data
  stay with the chart.
- **Helpers:** `kfm-card`, `kfm-button`, `kfm-main` (the one main button), `kfm-over` (a small line above a heading), `kfm-small` (notes),
  `kfm-links` (a row of links with room to tap).
- **On paper:** a page with its own print layout adds `kfm-paper` to its outer element, so the shared rules print dark ink on white.
- **Every lab has it already:** `app/labs/layout.jsx` puts `kfm-look` around them all, so a new lab only adds `kfm-start` and its own layout.
- **Buttons that are part of a picture**, such as the days of a calendar or the marks of a chart, keep their own shape inside `kfm-own`.
- **Wide charts on a phone** slide sideways inside a box that takes the keyboard; they do not shrink until the numbers are unreadable.
- **Sizes:** no text under 12 pixels, reading text 16, and anything to tap at least 44 pixels tall on a phone.
- **Loading, nothing found, failed:** use `<Notice>` (`app/notice.tsx`). The title says what happened, the text what it means, and the
  buttons what to do next. A status line that updates while you work stays a plain line.
  Say "Loading …" and "… could not be loaded", and offer "Try again". `app/look.css` gives older messages of a page's own the same box.
  `app/error.tsx` and `app/global-error.tsx` are what a visitor sees when a page stops working.
- **Ask KFM is in the shared menu bar**, also on a phone. Nothing floats over a page.
- **Full-screen pictures keep their own look:** the opening, county arrivals, the Light Table, the journey, Kansas through time.

`tests/one-look.browser.mjs` checks this on every page, on two phones and a desktop. Add a new page to its list.

## Checked like a visitor (2026-12-28)

- The search (`/knowledge`, `docs/site-search.md`) gives the answer or the page first. It reads titles and descriptions in `app/site-pages.ts`, so write a
  description with the words a visitor would type.
- County Observatory starts with both county lists side by side. County pages link to it with their own county chosen.
- A list that opens another view when picked uses `PickSelect` (`app/pick-select.tsx`): a hand or mouse choice shows at once, the keyboard keeps the button.

## One page for each job (since 2026-12-29)

County Observatory, Compare years and Signal Studio are one page, [Compare](compare.md). Their older addresses open the matching choice.

## The end of a page (since 2026-12-30)

- A page ends with **Where to go next**: one to three pages that fit it, from `STEPS` in `app/next-steps.ts`. A page whose own last lines already say that, or
  that fills the screen, is in `ENDS_ITSELF` instead. Every listed page must be in exactly one of the two; `tests/site-navigation.test.mjs` checks it.
- Below that is one short row, the same everywhere: `FOOTER_PAGES` in `app/site-pages.ts`, six links at most. Everything else is one tap away in
  Everything on the site. Do not add a list of links to the end of a page.
- Long notes go in one closed "Sources and method" section.
- **Write for a visitor.** Say what happened and what to do next: "NOAA's records did not load. Try again, or open the source below." No software names, code
  names, file formats as explanations, or reports about our own process. The Expert map's Status panel is the one place for technical detail.
- While its records load, a section keeps a screen of room (`aria-busy="true"` or `data-loading`, see the end of `app/look.css`), so nothing below it jumps.
- A record collection's name is written in plain words by `recoveredTitle` in `app/recovered-topics.mjs`; its source code stays in its ID, which search reads.

## Adding a page

Add it to `app/site-pages.ts`, and to `PUBLIC_PAGES` in `app/crawler-discovery.ts` if search engines should see it.
`tests/site-navigation.test.mjs` fails until it is listed. A page that works but has nothing to show yet goes in `QUIET_PAGES`, which
keeps it out of the list. Give it one to three next steps in `app/next-steps.ts`. Give it `kfm-look`. Do not give a page its own top bar: put its tools in `<PageTools>` under the title. Give a filter that
changes what the page shows a name in the address with `useKept`.

## Testing it

`tests/site-menu.browser.mjs` uses the built site like a visitor, on a desktop, on a phone and with the keyboard only. It needs Playwright:

    npm run build && PORT=5182 HOST=127.0.0.1 node server/start.mjs &
    NODE_PATH=$(npm root -g) node --test tests/site-menu.browser.mjs

## Accessibility repairs (2026-12-23)

Checked with axe (WCAG 2.2 A and AA, plus its best-practice rules) on every page at 1280 and 360 pixels wide.

- The report and notebook panels on Sunlight and sky had dark text on a dark background.
- Links inside sentences are underlined where only colour set them apart.
- Three small text colours were darkened, small link targets on About were enlarged, and lab summary figures use valid list markup.
- County Observatory, Signal Studio and Earth Engine had blank space below the page end. It is gone.

An automated scan does not replace a check by someone who uses a screen reader. That is still to do.
