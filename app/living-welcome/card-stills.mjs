import manifest from './card-stills.json' with { type: 'json' };

// One still per welcome card: that card's own map preview, saved from the
// production renderer by scripts/welcome-demos/capture-card-stills.mjs.
// A still is a dated sample of provider context. It admits no data, starts no
// request beyond its own image and is never presented as a current observation.
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' });
const CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
// A source that did not answer when a picture was saved is missing from it, and the picture says so.
const MISSING = /· unavailable(?: ·|$)/;

export const CARD_STILL_NOTE = manifest.note;
export const CARD_STILL_SIZE = Object.freeze({ width: manifest.width, height: manifest.height });

/** The card's saved map picture: a 640 px frame and a 160 px reduction of the same frame. */
export function cardStill(topic) {
 const entry = Object.hasOwn(manifest.stills, topic) ? manifest.stills[topic] : null;
 if (!entry) return null;
 return {
  topic, src: entry.src, small: entry.small?.src ?? entry.src, srcSet: entry.small ? `${entry.small.src} ${manifest.small.width}w, ${entry.src} ${manifest.width}w` : undefined,
  map: entry.map, layers: entry.layers, credit: entry.credit, capturedAt: entry.capturedAt, capturedOn: DAY.format(new Date(entry.capturedAt)), capturedTime: CLOCK.format(new Date(entry.capturedAt)),
  key: entry.key ?? null, partial: MISSING.test(entry.layers ?? ''), ...CARD_STILL_SIZE,
 };
}

/** A small crop of a recorded tour's own poster, for the tile that starts that tour. */
export function tourPicture(id) {
 const entry = Object.hasOwn(manifest.tours, id) ? manifest.tours[id] : null;
 return entry ? { src: entry.src, width: entry.width, height: entry.height } : null;
}
