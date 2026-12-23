import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { RECORD_SUPPORTING_TOOLS, familyForStory, recordMode, recordRoute } from "../app/labs/record-catalog.mjs";
import { CONGRESS, matches, PARTY_COLORS, seatLanes, servedIn } from "../app/labs/kansas-in-congress/congress-model.ts";
import { amount, OIL_GAS, ranking, shadeClass } from "../app/labs/black-gold/oil-gas-model.ts";
import { areaState, TREATY_LANDS, treatyDates } from "../app/labs/treaty-lands/treaty-model.ts";
import { buildCongress, buildTreatyLands } from "../scripts/prepare-history-timelines.mjs";
import countyMap from "../app/kansas-county-map.generated.json" with { type: "json" };

const area = number => TREATY_LANDS.areas.find(item => item.number === number);
const fips = new Set(countyMap.counties.map(county => county.fips));

test("the record tables keep their addresses and gain a link to their new page", async () => {
  for (const [story, family, href] of [["treaty-lands", "shifting-lines", "/labs/treaty-lands"], ["black-gold", "black-gold", "/labs/black-gold"], ["kansans", "kansans", "/labs/kansas-in-congress"]]) {
    assert.equal(recordMode({ id: story }), "archive");
    assert.equal(recordRoute(story), `/labs/source-records?study=${story}`);
    assert.equal(familyForStory(story).id, family);
    const [tool] = RECORD_SUPPORTING_TOOLS[family];
    assert.equal(tool.href, href);
    assert.match(await readFile(`app${href}/page.tsx`, "utf8"), new RegExp(`/labs/source-records\\?study=${story}`), "the page links back to the table");
  }
  const dates = treatyDates(TREATY_LANDS.areas);
  assert.equal(RECORD_SUPPORTING_TOOLS["shifting-lines"][0].detail, `${TREATY_LANDS.areas.length} areas · ${dates.length} dates, ${dates[0].slice(0, 4)}–${dates.at(-1).slice(0, 4)}`);
  assert.ok(RECORD_SUPPORTING_TOOLS["black-gold"][0].detail.endsWith(OIL_GAS.years.join("–")));
  assert.ok(RECORD_SUPPORTING_TOOLS.kansans[0].detail.startsWith(`${CONGRESS.members} members`));
});

test("each treaty area has names, a shape and ordered dates, and small areas are drawn last", () => {
  assert.equal(TREATY_LANDS.held, 58);
  for (const [i, item] of TREATY_LANDS.areas.entries()) {
    assert.ok(item.nations.length && item.path.startsWith("M") && item.dates.length, item.number);
    assert.deepEqual(item.dates.map(row => row.date), [...new Set(item.dates.map(row => row.date))].sort());
    for (const url of [...item.documents, ...item.dates.flatMap(row => [...row.royce, ...row.kappler])]) assert.match(url, /^https?:\/\//);
    if (i) assert.ok(TREATY_LANDS.areas[i - 1].size >= item.size);
  }
});

test("an area's state follows only its own recorded dates", () => {
  const shawnee = area("318");
  assert.deepEqual(shawnee.dates.map(row => row.date), ["1825-11-07", "1854-05-10"]);
  assert.deepEqual(["1825-06-02", "1825-11-07", "1840-11-28", "1854-05-10", "1867-02-18"].map(date => areaState(shawnee, date)), ["ahead", "now", "between", "now", "past"]);
});

test("treaty areas outside the Kansas list are left out and a doubled date is kept once with both links", () => {
  const square = JSON.stringify({ type: "Polygon", coordinates: [[[-99, 38], [-98, 38], [-98, 39], [-99, 39], [-99, 38]]] });
  const row = (cessnum, state) => ({ provenance: { sha256: "a".repeat(64) }, values: { cessnum, state, schdtrb: "One; Two", presdaytrb: null, cessdate1: "1850-01-02", date1link_kappler_treaty: "https://x.test/1", cessdate2: "1850-01-02", date2link_kappler_treaty: "https://x.test/2", date2link_royce_schedule: "javascript:1" } });
  const shape = cessnum => ({ provenance: { sha256: "b".repeat(64) }, values: { cessnum, geometry_geojson: square } });
  const kansas = [{ type: "Polygon", coordinates: [[[-102, 37], [-94.6, 37], [-94.6, 40], [-102, 40], [-102, 37]]] }];
  const built = buildTreatyLands({ records: [row("1", "KS; OK"), row("2", "OK")], shapes: [shape("1"), shape("2")], kansas, capturedAt: "2026-12-23" });
  assert.deepEqual(built.areas.map(item => item.number), ["1"]);
  assert.deepEqual(built.areas[0].dates, [{ date: "1850-01-02", royce: [], kappler: ["https://x.test/1", "https://x.test/2"] }]);
  assert.throws(() => buildTreatyLands({ records: [row("3", "KS")], shapes: [], kansas, capturedAt: "" }), /No shape/);
});

test("oil and gas county figures add up to the printed totals and sit in real counties", () => {
  const [first, last] = OIL_GAS.years;
  assert.equal(OIL_GAS.checks.length, 2 * (last - first + 1));
  for (const { product, year, printedTotal, gap, edition } of OIL_GAS.checks) {
    const sum = Object.keys(OIL_GAS[product]).reduce((total, id) => total + (amount(OIL_GAS, product, id, year) ?? 0), 0);
    assert.equal(sum - printedTotal, gap, `${product} ${year}`);
    assert.ok(Math.abs(gap) <= printedTotal * 0.0002);
    assert.ok(OIL_GAS.editions.some(row => row.edition === edition));
    // The statewide series is a separate, later table; a misread column would be far outside this.
    assert.ok(Math.abs(printedTotal / OIL_GAS.state[product][year - OIL_GAS.state.years[0]] - 1) < 0.02, `${product} ${year}`);
  }
  for (const product of ["oil", "gas"]) for (const id of Object.keys(OIL_GAS[product])) assert.ok(fips.has(id), id);
  assert.equal(amount(OIL_GAS, "oil", "20051", 2025), 1984976, "Ellis County, edition 60");
  assert.equal(amount(OIL_GAS, "gas", "20189", 2025), 18137229, "Stevens County, edition 60");
  assert.equal(ranking(OIL_GAS, "oil", 2025)[0].fips, "20051");
});

test("a county with nothing listed is not shaded as low production", () => {
  assert.equal(amount(OIL_GAS, "oil", "20209", 2025), null);
  assert.equal(shadeClass("oil", null), null);
  assert.equal(shadeClass("oil", 0), null);
  assert.deepEqual([1, 49999, 50000, 2000000].map(value => shadeClass("oil", value)), [0, 0, 1, 5]);
});

test("the Congress timeline keeps every term and joins only back-to-back terms in one seat", () => {
  assert.equal(CONGRESS.spans.reduce((sum, span) => sum + span.terms, 0), CONGRESS.terms);
  assert.equal(new Set(CONGRESS.spans.map(span => span.id)).size, CONGRESS.members);
  assert.ok(CONGRESS.spans.every(span => PARTY_COLORS[span.party] && span.start < span.end));
  assert.deepEqual(Object.keys(CONGRESS.spans[0]).sort(), ["end", "id", "name", "party", "seat", "start", "terms"], "no birth dates or contact details");
  const lanes = seatLanes(CONGRESS.spans);
  assert.equal(lanes.flatMap(row => row.lanes.flat()).length, CONGRESS.spans.length);
  const term = (start, end, extra = {}) => ({ provenance: { sha256: "a".repeat(64) }, values: { bioguide: "X1", state: "KS", type: "rep", district: 1, party: "Republican", start, end, ...extra } });
  const members = [{ provenance: { sha256: "a".repeat(64) }, values: { bioguide: "X1", first: "A", last: "B" } }];
  const { spans } = buildCongress({ members, terms: [term("1901-12-02", "1903-03-03"), term("1903-11-09", "1905-03-03"), term("1911-04-04", "1913-03-03"), term("1913-04-07", "1919-03-03", { type: "sen", class: 2, district: null })], capturedAt: "" });
  assert.deepEqual(spans.map(span => [span.seat, span.start, span.end, span.terms]), [["house-1", "1901-12-02", "1905-03-03", 2], ["house-1", "1911-04-04", "1913-03-03", 1], ["senate-2", "1913-04-07", "1919-03-03", 1]]);
});

test("a year lists everyone serving in it, and a term ending on January 3 does not count for that year", () => {
  assert.equal(servedIn(CONGRESS.spans, 2026).length, 6);
  assert.equal(servedIn(CONGRESS.spans, 1975).length, 7);
  assert.ok(!servedIn(CONGRESS.spans, 2021).some(span => span.name.includes("Roberts")));
  assert.ok(matches(CONGRESS.spans.find(span => span.id === "D000401"), "dole rob"));
});
