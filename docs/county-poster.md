# County posters and postcards

`/county-poster` makes a poster (18 × 24 in) or postcard (6 × 4 in) of any county in three pictures: climate stripes, census population and
county shape. `app/county-poster.ts` draws one SVG. The preview, the print and both downloads all use that same text.

- The address holds the choice: `?county=riley&design=climate&size=poster`. Unknown values fall back to Riley County, climate and poster.
- Every sheet prints its source and the Kansas date it was made. Do not remove that line. The shape sheet also credits the
  Newberry Library, whose atlas may be used in paid work ([terms](https://publications.newberry.org/ahcb/downloads/states.html)).
- The stripes use the same classes as the county pages (`TEMP_EDGES`) with paper colors: pale in the middle, dark at the ends.
- The population line breaks where a census has no count.
- Fonts are whatever the device has, so `wrap` allows wide letters. Check long names such as Pottawatomie after changing sizes.
- The PNG is drawn in the visitor's browser, below the 16.7 million pixel limit of Safari on phones. The SVG has no size limit.
- The latest count's label is left out where it would touch the peak's (Haskell, Kearny, Lyon and Stanton, for example). The caption always gives it.

## Pictures to send

A sent link to a county shows that county's own picture: its name, its one checked fact, the figure, the source and its land.
The same picture, tall (1080 × 1350) or wide (1200 × 630), can be shared or saved from the **Share** button on the county page.

- `shareSvg` in `app/county-poster.ts` draws every card. `countyCard`, `journeyCard`, `guessCard` and `olderMapCard` say what is on it.
- `scripts/prepare-share-pictures.mjs` turns those into `public/share/*.jpg` and the list `app/share-pictures.generated.json`. It needs
  a running build. Run it for a county after its fact changes, or for a page after its look changes; `tests/share-pictures.test.mjs` fails until you do.
- The front page, the Light Table and Kansas through time have pictures of their own 3D views (`PAGE_CARDS`). Every other page shows
  the front page's Kansas through `generalPreview`. When Kansas through time opens on a new warmest year, the script stops and
  says to change that card.
- Each file is named by its own bytes, because the apps that show links keep a picture by its address.
- `app/share-pictures.ts` writes the tags a link reader looks for. A page needs both kinds (Open Graph and X), or it inherits the
  site's general picture. `/journey`, `/county-family-tree` and `/county-poster` show the county's picture when the
  address names one.
- `robots.txt` keeps addresses with a question mark away from search engines. A second group lets link readers open `?county=`.
- `app/share-picture/share-picture.tsx` is the button and its window. The picture stays in the visitor's browser until they send it.

**The games never give an answer away.** The Kansas Guess picture draws every county alike. A result shows only arrows and the
number of guesses, never a county, a map or a distance. The older map picture shows a pair without its years, as the game does, and
a score names no place. The tests check this.

The county outline is from the Newberry atlas, so each picture carries that credit. Do not remove it. The atlas may be used in
paid work, and so may these pictures.
