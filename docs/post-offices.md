# Kansas post offices, 1850 to 2000

`/labs/post-offices` plays 4,239 post offices opening and closing. `scripts/prepare-post-offices.mjs` builds its figures and the public
CSV from `data/lab-sources/post-offices/`. It is a lab page, not a released dataset.

- An office is open in a year if it was open when the year ended. One that opened and closed in the same year is never counted.
- **A closing can be a new name.** The list ends one record and starts another. Never write that a town died because its office closed.
- About a third have no known place. They are counted and get no dot. Do not use the source's random places inside a county.
- `CORRECTED` in the script holds every misprinted county. Add one only when a single county fits. `UNKNOWN` holds the ones that fit none.
- Offices of Arapahoe County, Kansas Territory, are left out. They were around Denver.
- Eleven have a missing, cut short or impossible year. They are listed and never counted.
- The source gives no meaning for an empty closing year. The page counts those offices as open through 2000 and says so.
- The list ends in 2000. Do not use it for the post offices of today.
