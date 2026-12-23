# County posters and postcards

`/county-poster` makes a poster (18 × 24 in) or postcard (6 × 4 in) of any county in three pictures: climate stripes, census population and
county shape. `app/county-poster.ts` draws one SVG. The preview, the print and both downloads all use that same text.

- The address holds the choice: `?county=riley&design=climate&size=poster`. Unknown values fall back to Riley County, climate and poster.
- Every sheet prints its source and the Kansas date it was made. Do not remove that line. The shape sheet also carries the atlas's
  CC BY-NC-SA 2.5 terms, which do not allow sale. The other two pictures do not use the atlas, so keep outlines off them.
- The stripes use the same classes as the county pages (`TEMP_EDGES`) with paper colors: pale in the middle, dark at the ends.
- The population line breaks where a census has no count.
- Fonts are whatever the device has, so `wrap` allows wide letters. Check long names such as Pottawatomie after changing sizes.
- The PNG is drawn in the visitor's browser, below the 16.7 million pixel limit of Safari on phones. The SVG has no size limit.
- The latest count's label is left out where it would touch the peak's (Haskell, Kearny, Lyon and Stanton, for example). The caption always gives it.
