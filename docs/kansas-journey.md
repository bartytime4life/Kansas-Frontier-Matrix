# The Kansas journey

`/journey` is one guided story: a 3D map stays on screen while eleven chapters scroll past, and the county the visitor picks
is followed through all of them. `?county=<slug>` opens it on a county; without one, the first county kept in My places
comes along.

| Piece | File |
| --- | --- |
| Data for the page, from the released county tables | `app/journey-data.ts` |
| Chapters, what the map shows at each point, county sentences | `app/journey-model.ts` |
| Live "Right now" chapter: weather, then rivers | `app/journey-now.ts` |
| Page, scrolling, Play, county picker | `app/journey/journey.tsx` |
| 3D map | `app/journey/scene.ts` |
| Ground elevation | `scripts/prepare-journey-ground.mjs` |

## Rules it keeps

- Every height and color is a released figure. A county without one is gray and low. Nothing is filled in between years.
- The dust, the lightning glow and the sky color are mood only, and the page says so.
- Figures inside the story text are computed from the tables, not typed. The flood and Dust Bowl accounts reuse the
  sources checked for `kansas-stories.md`.
- The treaty chapter shows the public Forest Service layer for the whole state. It makes no claim about whose land a
  single county was. Royce area 430 is left out because its dates belong to another nation's treaties.
- River columns stop growing at 16 times a usual year (1991 to 2020), because some gauges on the Arkansas River have
  since nearly dried up.
- "Right now" reads the same two feeds as Today on a county page (airport weather, USGS river flow), only once the visitor is two
  chapters away, then every 5 and 15 minutes. A county shows its nearest station's own temperature and its largest
  reporting gauge's own flow, never an average or a filled-in value. A source that does not answer leaves the map gray,
  says so and offers a retry; a failed refresh keeps the last answer and says that. Warnings stay on the county page, and the
  card says this is not a warning service.
- Reduced motion: no camera flight, dust or lightning, and Play moves in still steps. Without WebGL a flat map shows the same figures, and
  the text reads without either.

## Ground

The ground is USGS 3D Elevation Program data read from this site's own tile route at zoom 8 and averaged onto a grid of
321 by 168 points (about 1.3 miles apart), stretched about 40 times. The file is named by its own hash, so never edit it
in place: run `node scripts/prepare-journey-ground.mjs`.

Test: `node --test tests/journey.test.mjs`.
