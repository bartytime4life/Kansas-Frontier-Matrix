# County family tree

`/county-family-tree` shows which older counties each Kansas county was created from, how much of its first land each one gave, and which counties were later created from it. `?county=` picks one; dissolved counties have the year they began in their address, such as `howard-1867`.

- `scripts/prepare-county-family-tree.mjs` builds `app/county-family-tree.generated.json` from the released county history. It uses no network. Run it again if `data/county-history-v1/` changes.
- **Parents are measured, then checked against the atlas's words.** The script lays each county's first boundary over the boundaries in force the day before. The test requires the result to name exactly the counties that the atlas names.
- **A county that was dissolved and created again has two entries**, because its second parents differ. There are nine, including Kiowa and Meade. Washington was created again in 1857 on different land with no day between, so the script splits it by name.
- **Only creations are in the tree.** Counties also traded land later; the county pages list those changes.
- Land in no county was often home to Native nations. Do not call it empty or unsettled.
- Overlaps under 0.5% of a county are treated as redrawn lines. The smallest real share is 2.5% (Lane to Finney, 1883).

The page has no browser code of its own: the picker is a plain form and every county is a link. The chart is replaced by nested lists on phones.
