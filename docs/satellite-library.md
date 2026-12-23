# Satellite library

## Inspect a dated view

Choose a product, check its advertised UTC dates and select one before interpreting the map. To compare periods, retain the product and extent and record each date. During playback a missing period is a gap in the available sequence. Refresh the date list if the provider has changed it. A saved selection can reopen the view, but the returned tile content and coverage still depend on the provider.

The [catalog](../app/satellite-library-catalog.json) gives the fixed layer identifiers and units or display meaning. The [source probes](satellite-source-verification.json) record dated observations. For instance, a decodable tile with no visible snow pixels cannot establish statewide snow absence.

The `/satellites` page extends the existing four NOAA satellite products with
33 curated NASA GIBS map layers. The shared satellite selector links to the
library from desktop, fullscreen and phone welcome views and the Explorer.
The original GeoColor, infrared, water-vapor and true-color controls remain
available. Existing SMAP L4 surface/root-zone/uncertainty controls are reused,
not duplicated.

## Map layers

The library covers GOES dust, fire temperature and air masses; NOAA-20/21
true color and false color; 30 m HLS Landsat/Sentinel imagery; OPERA optical
and radar water extent, SAR backscatter and vegetation disturbance; VIIRS
NDVI/EVI and surface temperature; snow, SMAP L3 soil moisture and freeze/thaw;
MAIAC aerosol optical depth; TEMPO atmospheric chemistry; IMERG precipitation;
daily nighttime radiance and two explicitly historical products.

Layer descriptions, sampling, cadence, limitations, attribution and provider
links are in `app/satellite-library-catalog.json`. Its provider identifiers,
formats, native tile zooms and matrix sets are fixed by the application. User
input cannot select another origin or arbitrary provider URL.

## Dates and coverage

`GET /api/satellite-library/availability?layer=…` reads NASA's Web Mercator
capabilities, with an 8 MiB streamed limit and a 15-second body deadline. The
server shares an in-flight request and caches a successful catalog for ten
minutes. It returns at most 64 recent advertised UTC times for each product.
Fixed and calendar intervals retain their actual phase and gaps. Future
times are excluded; offered dates do not extend past the provider default.
Malformed ranges are excluded with an explicit partial-catalog note; a
catalog with no valid times fails.

`Refresh dates` requests `&refresh=1`. Concurrent manual checks share the
same catalog request; a successful snapshot can be renewed once it is at
least one minute old. Manual renewal attempts are limited to one per minute
per server process while a valid cached catalog exists, including after a
failed renewal. This does not impose a shared limit across hosting workers.
Manual responses use `no-store`. The displayed catalog-check timestamp is
the real successful fetch time, not the user's click time or an image's
acquisition time. A throttled check retains that timestamp.

A daily frame is a data day, not a single scan. Composite and monthly/annual
dates label periods. The initial daily selection prefers a completed UTC
data day; this does not establish complete Kansas coverage. Acquisition-based
HLS and OPERA layers may contain only a narrow swath on a selected day.

Layer changes retain a selected time only when the destination advertises
that exact time. If the product uses a different period kind, an explicit
note explains the new period interpretation; matching UTC tokens do not
establish matching observation windows. Refresh also preserves a still-
advertised selection. Unavailable times use the product's normal default
and explain the change.

`GET /api/satellite-library/tile?layer=…&time=…&z=…&x=…&y=…` requires an exact
time in that checked list, validates coordinates against the product's tile
grid and fetches only the fixed NASA endpoint. Redirects, non-image content,
oversized bodies and invalid image headers are rejected. The provider's
`Layer-Time-Actual` and `Layer-Identifier-Actual` must match the selected
observation and layer. A nearest-time, different-product or undated response
is not substituted. A missing coverage response returns 404 with no-store;
verified image responses carry their actual time and processing identity.

The browser clears the prior raster while changing products and ignores
stale requests. Failed or transparent tiles mean incomplete/unknown coverage.
Each raster attempt has distinct map source and layer IDs. Obsolete errors
cannot change the new selection's status. Map startup is bounded to twenty
seconds; a raster with no loaded tile is bounded to thirty seconds. Restart
map and Retry imagery preserve the selected layer, date and opacity, without
claiming that missing coverage has been repaired. Request, map and raster
owners remove their timers/listeners when replaced or disposed.
Neither catalog availability nor an image loading establishes valid pixels
across the view, absence of a phenomenon, scientific accuracy or KFM evidence
admission. Rendered imagery is for visual context; quantitative analysis
requires the original bands, scaling and quality flags.

The two archive views stay explicitly historical: the simple Black Marble
mosaic offers 2012/2016, while the selected GRACE service defaults to 2022
and contains inconsistent catalog intervals. Daily nighttime radiance is a
separate product. GRACE total water storage is not a local groundwater or
well measurement. TEMPO columns are not ground-level AQI; surface temperature
is not air temperature; soil retrievals are not field measurements.

## Sharing a view

`Copy view link` carries the verified layer/time, map camera and opacity.
Camera changes update the address bar after movement ends; they do not
request a new provider date list or replace the raster. Reload and browser
history restore those fields, and map restart preserves the camera.

The optional `view` query holds longitude, latitude, zoom, bearing and pitch.
It is bounded to the renderer's Mercator latitude limit, zoom 2–17 and
pitch 0–60. Opacity accepts 0–100 in five-percent steps, including zero.
Malformed or duplicate fields fall back independently. Native neighboring
world copies are normalized; coordinates are rounded to six decimal places
for URL stability. These are camera coordinates, not claimed image precision.
Visible extent still depends on the recipient's screen dimensions.

Clipboard access occurs only after the copy action. The copied URL contains
only the satellite selection and view fields; unrelated queries, fragments
and credentials are excluded. A read-only selectable URL remains available
when the browser cannot write to the clipboard. A late copy completion
cannot claim that a newer view was copied.

Links recheck the current provider catalog and do not freeze an image's
processing version or establish an immutable archive. A date that is no
longer advertised follows the existing explicit default-period explanation.

## Playing recent history

`Play history` forms a finite snapshot of up to 6, 12 or 24 advertised
periods, ending at the selected date. It starts at the earliest period in
that snapshot and advances only after a genuine image tile succeeds, the
current source finishes loading its visible tiles, and a two-second hold
elapses. Metadata-only completion cannot advance a frame. The final period stays selected.
There is no autoplay, loop, interpolation or preloading of future frames.

The actual provider periods remain visible. Unequal gaps stay unequal;
the two-second hold controls playback, not observation cadence. A loaded
image still does not prove complete coverage or scientific validity.

Layer/date changes, refresh, sharing, map recovery, browser history and a
hidden tab pause playback. Imagery failure also pauses it with a recovery
message. Returning to the tab or retrying coverage does not resume it;
the user starts a new run explicitly. Generation guards discard timers
from an older run or disposed map. Camera and opacity remain unchanged,
and advancing a frame does not reread the provider date catalog.

## Additional source discovery

Eight expandable source entries cover NOAA cloud microphysics, GOES GLM,
Landsat surface temperature, OpenET, ECOSTRESS, SWOT/Hydrocron, CyAN and NOAA
vegetation health. Their provider links, access notes and limitations are
available, but they do not have new KFM raster or feature adapters in this PR.
No account, API key or Earth Engine activation is fabricated or required to
browse the public GIBS map layers. Original science-file downloads may use
different authentication and quotas. SWOT Level-2 measurement integrations
must use current Version D rather than retired v2.0 measurements.

## Verification

See [the dated research](satellite-feed-research.md) and
[`satellite-source-verification.json`](satellite-source-verification.json).
The reduced capabilities fixture exercises all 33 layer definitions. Tests
cover daily gaps, leap days, composite/subdaily phase, calendar periods,
historical dates, malformed metadata, request allowlists, exact provider
identity/time, streamed bounds, cache recovery, bounded manual refresh and
API failure responses. Component-hook tests exercise selection, obsolete
requests and map recovery; they do not substitute for browser/WebGL review.

These records concern source discovery and local behavior. PR creation,
CI results, merge and hosted deployment remain separate states.
