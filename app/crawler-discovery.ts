// Public discovery metadata for this GoDaddy composition, not release authority.
import { COUNTY_PAGES } from "./county-pages";
import { LANDING_GUIDES } from "./landing-guides";
import { PUBLIC_SITE_ORIGIN } from "./public-site-origin";
export { PUBLIC_SITE_ORIGIN };

export const ROBOTS_TEXT = `# Guidance only. Authentication and release controls remain separate.
User-agent: *
Disallow: /api/
Disallow: /acquisition
Disallow: /earth-engine
Disallow: /knowledge/record
Disallow: /governed/
Disallow: /*?*

# These read one address when someone sends it, to show its picture. A county's address may end in ?county=.
User-agent: facebookexternalhit
User-agent: Facebot
User-agent: Twitterbot
User-agent: LinkedInBot
User-agent: Slackbot-LinkExpanding
User-agent: Discordbot
User-agent: WhatsApp
User-agent: TelegramBot
User-agent: Pinterestbot
Allow: /*?county=
Disallow: /api/
Disallow: /acquisition
Disallow: /earth-engine
Disallow: /knowledge/record
Disallow: /governed/
Disallow: /*?*

Sitemap: ${PUBLIC_SITE_ORIGIN}/sitemap.xml
`;

// Public reading pages that were reachable from the site but missing from the sitemap. Pages robots.txt
// disallows, and sign-in and status pages, are left out.
export const PUBLIC_PAGES = Object.freeze(["/records", "/knowledge", "/latest", "/datasets", "/topics", "/civic", "/curated", "/data-library", "/observatory", "/observatory/sources", "/research",
  "/labs", "/labs/county-coverage", "/labs/observatory", "/labs/signals", "/labs/river-flow", "/labs/earthquakes", "/labs/tornado-season", "/labs/drought-replay", "/labs/ghost-towns", "/labs/newspaper-pulse", "/labs/water-chemistry", "/labs/pollen-core", "/labs/harvest-history", "/labs/harvest-since-1866", "/labs/weather-twin", "/labs/treaty-lands", "/labs/black-gold", "/labs/kansas-in-congress", "/labs/paper-towns", "/labs/where-from-1875", "/labs/flint-hills-fires",
  "/history/people-events", "/history/prentis-1909", "/science", "/science/compare", "/science/services", "/science/wheat-trade", "/labs/heat-and-rain", "/labs/county-drought", "/labs/soil-profile", "/labs/daily-air-quality", "/labs/sunlight-and-sky",
  "/farm-season", "/terrain", "/labs/terrain", "/data-lab", "/satellites", "/kansas-through-time", "/journey", "/light-table", "/field-lab", "/today", "/kansas-guess", "/older-map", "/sanborn", "/field-notes", "/county-family-tree", "/county-poster", "/my-places", "/all-pages"]);

export const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${PUBLIC_SITE_ORIGIN}/</loc></url>
  <url><loc>${PUBLIC_SITE_ORIGIN}/about</loc></url>
  <url><loc>${PUBLIC_SITE_ORIGIN}/privacy</loc></url>
  <url><loc>${PUBLIC_SITE_ORIGIN}/explore</loc></url>
${LANDING_GUIDES.map(guide => `  <url><loc>${PUBLIC_SITE_ORIGIN}/explore/${guide.slug}</loc></url>
`).join("")}  <url><loc>${PUBLIC_SITE_ORIGIN}/counties</loc></url>
${COUNTY_PAGES.map(county => `  <url><loc>${PUBLIC_SITE_ORIGIN}/counties/${county.slug}</loc></url>
`).join("")}${PUBLIC_PAGES.map(path => `  <url><loc>${PUBLIC_SITE_ORIGIN}${path}</loc></url>
`).join("")}</urlset>
`;
