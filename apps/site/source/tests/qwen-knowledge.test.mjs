import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PROVIDERS } from "../app/api-connections-runtime/connections.mjs";
import { INQUIRY_CONTACT, SCIENCE_TOOLS } from "../app/science/science-handoff.mjs";
import { QWEN_KNOWLEDGE_PACK_PATH, renderQwenKnowledgePack } from "../scripts/build-qwen-knowledge-pack.mjs";
import { QWEN_KNOWLEDGE_PACK } from "../scripts/qwen-knowledge-pack.mjs";
import {
  QWEN_KNOWLEDGE_DIGEST,
  QWEN_KNOWLEDGE_MAX_DETAILED_CONNECTIONS,
  QWEN_KNOWLEDGE_MAX_DETAILED_SOURCES,
  QWEN_KNOWLEDGE_SURFACE_CEILING_BYTES,
  rankQwenKnowledgeSources,
  selectQwenKnowledge,
} from "../scripts/qwen-knowledge.mjs";
import {
  QWEN_LOCAL_INTERPRETATION_PROMPT_BUDGET_BYTES,
  QWEN_LOCAL_KNOWLEDGE_VERSION,
  localQwenAnswerHasOverPreciseLocation,
} from "../scripts/qwen-local-contract.mjs";

test("the committed knowledge pack matches the Site source registries", async () => {
  assert.equal(
    await readFile(QWEN_KNOWLEDGE_PACK_PATH, "utf8"),
    await renderQwenKnowledgePack(),
    "Run: node scripts/build-qwen-knowledge-pack.mjs",
  );
});

test("every pack source carries the metadata an interpretation must respect", () => {
  assert.equal(QWEN_KNOWLEDGE_PACK.version, QWEN_LOCAL_KNOWLEDGE_VERSION);
  assert.match(QWEN_KNOWLEDGE_DIGEST, /^sha256:[a-f0-9]{64}$/);
  assert.ok(QWEN_KNOWLEDGE_PACK.officialSources.length >= 40);
  for (const source of QWEN_KNOWLEDGE_PACK.officialSources) {
    for (const key of ["id", "title", "organization", "domain", "cadence", "freshness", "boundary", "fallback"]) {
      assert.ok(typeof source[key] === "string" && source[key].trim(), `${source.id}.${key}`);
    }
    assert.equal(source.evidenceRole, "EXTERNAL_CONTEXT_ONLY", source.id);
  }
  const domainSources = QWEN_KNOWLEDGE_PACK.domains.flatMap((domain) => domain.sourceIds);
  assert.deepEqual(new Set(domainSources), new Set(QWEN_KNOWLEDGE_PACK.officialSources.map((source) => source.id)));
  assert.ok(QWEN_KNOWLEDGE_PACK.domains.every((domain) => domain.ideas.length > 0), "every domain has exploration ideas");
  assert.ok(Object.isFrozen(QWEN_KNOWLEDGE_PACK.officialSources[0]));
  assert.doesNotMatch(JSON.stringify(QWEN_KNOWLEDGE_PACK), /kfm:(?:\/\/)?[A-Za-z0-9]/, "the pack never carries EvidenceRefs");
});

test("displayed sources outrank question matches, and question words find the right metadata", () => {
  const ranked = rankQwenKnowledgeSources("Where have earthquakes been recorded?", {
    officialSources: [{ id: "noaa-hms-smoke", displayed: true, selected: true }],
  });
  assert.equal(ranked[0].id, "noaa-hms-smoke");
  assert.ok(ranked.slice(0, 3).some((source) => source.id === "usgs-earthquakes"));
  assert.deepEqual(rankQwenKnowledgeSources("What is visible?", { officialSources: [] }), []);
});

test("knowledge selection is bounded, indexes everything, and trims to the prompt budget", () => {
  const everything = {
    officialSources: QWEN_KNOWLEDGE_PACK.officialSources.map((source) => ({ id: source.id, displayed: true, selected: true })),
  };
  const full = selectQwenKnowledge("basemap terrain aquifer bridges", everything);
  assert.equal(full.payload.relevantSources.length, QWEN_KNOWLEDGE_MAX_DETAILED_SOURCES);
  assert.equal(
    full.payload.relevantSources.length + full.payload.otherSources.length,
    QWEN_KNOWLEDGE_PACK.officialSources.length,
  );
  assert.equal(full.payload.authority, "METADATA_NOT_EVIDENCE");
  assert.ok(full.payload.displaySources.every((source) => typeof source === "object"), "basemap questions get basemap boundaries");
  // Even this adversarial view leaves 20 KiB for map context, about twice the real
  // 48-source browser envelope; larger contexts are handled by the trimming below.
  assert.ok(Buffer.byteLength(JSON.stringify(full.payload)) <= QWEN_LOCAL_INTERPRETATION_PROMPT_BUDGET_BYTES - 20 * 1024);

  // The smallest budget the bridge can pass is 44 KiB minus a 32 KiB maximum request.
  const tight = selectQwenKnowledge("basemap terrain aquifer bridges", everything, { maxBytes: 8_000 });
  assert.ok(Buffer.byteLength(JSON.stringify(tight.payload)) <= 8_000);
  assert.deepEqual(tight.payload.domainTerms, [], "domain terms are trimmed before detailed sources");
  assert.deepEqual(tight.payload.principles, QWEN_KNOWLEDGE_PACK.principles, "principles are never trimmed");
  assert.deepEqual(tight.payload.glossary, QWEN_KNOWLEDGE_PACK.glossary, "the glossary is never trimmed");
  assert.deepEqual(tight.sourceIds, tight.payload.relevantSources.map((source) => source.id));
  assert.equal(tight.digest, QWEN_KNOWLEDGE_DIGEST);
});

test("every domain has a full set of exploration ideas that stay questions, not findings", () => {
  const domainNames = QWEN_KNOWLEDGE_PACK.domains.map((domain) => domain.name);
  for (const domain of QWEN_KNOWLEDGE_PACK.domains) {
    assert.ok(domain.ideas.length >= 6, `${domain.name} has ${domain.ideas.length} ideas`);
    assert.equal(new Set(domain.ideas).size, domain.ideas.length, `${domain.name} repeats an idea`);
  }
  assert.ok(QWEN_KNOWLEDGE_PACK.crossDomainIdeas.length > 0);
  for (const entry of QWEN_KNOWLEDGE_PACK.crossDomainIdeas) {
    assert.equal(entry.domains.length, 2, entry.idea);
    assert.ok(entry.domains.every((domain) => domainNames.includes(domain)), entry.idea);
  }
  const allIdeas = [
    ...QWEN_KNOWLEDGE_PACK.domains.flatMap((domain) => domain.ideas),
    ...QWEN_KNOWLEDGE_PACK.crossDomainIdeas.map((entry) => entry.idea),
    ...QWEN_KNOWLEDGE_PACK.projectIdeas,
  ];
  for (const idea of allIdeas) {
    assert.ok(idea.length <= 400, idea);
    assert.equal(localQwenAnswerHasOverPreciseLocation(idea), false, idea);
  }
});

test("cross-domain ideas appear only when both of their domains are in view", () => {
  const view = (ids) => ({ officialSources: ids.map((id) => ({ id, displayed: true, selected: true })) });
  const riverOnly = selectQwenKnowledge("What is visible?", view(["usgs-streamflow"]));
  assert.ok(riverOnly.payload.crossDomainIdeas.every((idea) => !/aquifer/i.test(idea)));
  // Asking about aquifers pulls aquifer metadata into the prompt but does not put an aquifer layer in view.
  const askedOnly = selectQwenKnowledge("How does this river interact with the alluvial aquifer?", view(["usgs-streamflow"]));
  assert.ok(askedOnly.payload.relevantSources.some((source) => source.domain === "Aquifers & groundwater"));
  assert.deepEqual(askedOnly.payload.crossDomainIdeas, []);
  const selectedNotDisplayed = selectQwenKnowledge("What is visible?", {
    officialSources: [
      { id: "usgs-streamflow", displayed: true, selected: true },
      { id: "kgs-aquifer-alluvial", displayed: false, selected: true },
    ],
  });
  assert.deepEqual(selectedNotDisplayed.payload.crossDomainIdeas, []);
  const riverAndAquifer = selectQwenKnowledge("What is visible?", view(["usgs-streamflow", "kgs-aquifer-alluvial"]));
  const expected = QWEN_KNOWLEDGE_PACK.crossDomainIdeas.find((entry) =>
    entry.domains.includes("Living waters") && entry.domains.includes("Aquifers & groundwater")).idea;
  assert.ok(riverAndAquifer.payload.crossDomainIdeas.includes(expected));
  const trimmed = selectQwenKnowledge("What is visible?", view(["usgs-streamflow", "kgs-aquifer-alluvial"]), { maxBytes: 9_000 });
  assert.deepEqual(trimmed.payload.crossDomainIdeas, [], "cross-domain ideas are trimmed before domain ideas");
});

test("the glossary defines the context fields, states and kinds the model reads, plus terms for every domain", () => {
  const { glossary } = QWEN_KNOWLEDGE_PACK;
  const officialKinds = new Set(QWEN_KNOWLEDGE_PACK.officialSources.map((source) => source.kind));
  const displayKinds = new Set(QWEN_KNOWLEDGE_PACK.displaySources.map((source) => source.kind));
  for (const kind of [...officialKinds, ...displayKinds]) assert.ok(glossary.sourceKinds[kind], `source kind ${kind}`);
  for (const state of ["idle", "loading", "ready", "empty", "partial", "error"]) assert.ok(glossary.connectionStates[state], state);
  for (const field of ["officialSources.selected", "officialSources.displayed", "officialSources.retrievedAt", "camera.locationRedacted"]) {
    assert.ok(glossary.contextFields[field], field);
  }
  for (const domain of QWEN_KNOWLEDGE_PACK.domains) {
    assert.ok(Object.keys(domain.terms).length >= 3, `${domain.name} has domain terms`);
  }
  const definitions = [
    ...Object.values(glossary).flatMap((section) => Object.values(section)),
    ...QWEN_KNOWLEDGE_PACK.domains.flatMap((domain) => Object.values(domain.terms)),
  ];
  for (const definition of definitions) {
    assert.ok(typeof definition === "string" && definition.length > 0 && definition.length <= 300, definition);
    assert.equal(localQwenAnswerHasOverPreciseLocation(definition), false, definition);
  }
});

test("domain terms follow the relevant domains and are trimmed before detailed sources", () => {
  const view = (ids) => ({ officialSources: ids.map((id) => ({ id, displayed: true, selected: true })) });
  const river = selectQwenKnowledge("What is the discharge at these gauges?", view(["usgs-streamflow"]));
  assert.deepEqual(river.payload.domainTerms.map((entry) => entry.domain), ["Living waters"]);
  assert.ok(river.payload.domainTerms[0].terms.Discharge);
  assert.deepEqual(selectQwenKnowledge("What is visible?", view([])).payload.domainTerms, []);
});

test("cross-domain ideas are distinct, reach every domain, and favour the question's domains under the cap", () => {
  const ideas = QWEN_KNOWLEDGE_PACK.crossDomainIdeas;
  assert.equal(new Set(ideas.map((entry) => entry.idea)).size, ideas.length, "no repeated cross-domain idea");
  for (const entry of ideas) assert.notEqual(entry.domains[0], entry.domains[1], entry.idea);
  for (const domain of QWEN_KNOWLEDGE_PACK.domains) {
    const pairs = ideas.filter((entry) => entry.domains.includes(domain.name));
    assert.ok(pairs.length >= 3, `${domain.name} appears in ${pairs.length} cross-domain ideas`);
  }

  const view = { officialSources: ["usgs-streamflow", "kgs-aquifer-alluvial", "noaa-hms-smoke", "nws-forecast-wind"]
    .map((id) => ({ id, displayed: true, selected: true })) };
  const smokeAndWind = QWEN_KNOWLEDGE_PACK.crossDomainIdeas.find((entry) =>
    entry.domains.includes("Fire, smoke & hazards") && entry.domains.includes("Atmosphere")).idea;
  const selected = selectQwenKnowledge("Which way is the smoke drifting with the forecast wind?", view);
  assert.ok(selected.payload.crossDomainIdeas.length <= 3);
  assert.equal(selected.payload.crossDomainIdeas[0], smokeAndWind, "the pair matching the question comes first");
});

test("among displayed domains, the pair the question names outranks pairs it only shares a view with", () => {
  const view = { officialSources: ["fema-flood-zones", "kgs-aquifer-alluvial", "usgs-streamflow"]
    .map((id) => ({ id, displayed: true, selected: true })) };
  const floodAndAquifer = QWEN_KNOWLEDGE_PACK.crossDomainIdeas.find((entry) =>
    entry.domains.includes("Weather & hazards") && entry.domains.includes("Aquifers & groundwater")).idea;
  const asked = selectQwenKnowledge("How do flood zones relate to the alluvial aquifer?", view);
  assert.equal(asked.payload.crossDomainIdeas[0], floodAndAquifer);
  // Without a question match, list order still decides, so the cap is stable.
  const general = selectQwenKnowledge("What is visible?", view);
  assert.equal(general.payload.crossDomainIdeas.length, 3);
  assert.ok(!general.payload.crossDomainIdeas.includes(floodAndAquifer));
});

test("question words match metadata and idea text across simple plurals", () => {
  assert.ok(rankQwenKnowledgeSources("Which county is this?", { officialSources: [] })
    .slice(0, 3).some((source) => source.id === "census-counties"), "county finds the counties source");
  const view = { officialSources: ["usgs-streamflow", "census-counties", "kdot-bridges-state", "fema-flood-zones"]
    .map((id) => ({ id, displayed: true, selected: true })) };
  const gaugesPerCounty = QWEN_KNOWLEDGE_PACK.crossDomainIdeas.find((entry) =>
    entry.domains.includes("Living waters") && entry.domains.includes("Reference boundaries & locators")).idea;
  const selected = selectQwenKnowledge("How many gauges are active in each county?", view);
  assert.equal(selected.payload.crossDomainIdeas[0], gaugesPerCounty, "the idea the question describes comes first");
});

test("plural forms of stop words stay stopped", () => {
  for (const question of ["What maps are visible?", "Which views show this?", "What do these layers show?", "What does this show?"]) {
    assert.deepEqual(rankQwenKnowledgeSources(question, { officialSources: [] }), [], question);
  }
});

test("the pack names every science tool and API connection without values, credentials or coordinates", () => {
  const { scienceTools, connections } = QWEN_KNOWLEDGE_PACK;
  assert.deepEqual(scienceTools.map((tool) => tool.id), SCIENCE_TOOLS.map((tool) => tool.id));
  assert.deepEqual(connections.map((connection) => connection.id), PROVIDERS.map(({ spec }) => spec.id));
  for (const tool of scienceTools) {
    for (const key of ["id", "title", "path", "question", "support"]) {
      assert.ok(typeof tool[key] === "string" && tool[key].trim(), `${tool.id}.${key}`);
    }
    // Every lab states whose data it charts, for which period, and that it is provider context.
    if (tool.path.startsWith("/labs/")) {
      assert.ok(tool.provider.trim(), tool.id);
      assert.match(tool.period, /^\d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/, tool.id);
      assert.equal(tool.scope, "provider-context", tool.id);
    }
  }
  for (const connection of connections) {
    assert.deepEqual(Object.keys(connection),
      ["id", "title", "kind", "cadence", "access", "boundary", "documentation", "releaseState", "evidenceRole"]);
    for (const value of Object.values(connection)) assert.ok(typeof value === "string" && value.trim(), connection.id);
    assert.equal(connection.releaseState, "unreleased", connection.id);
    assert.equal(connection.evidenceRole, "EXTERNAL_CONTEXT_ONLY", connection.id);
  }
  const keyed = PROVIDERS.filter(({ spec }) => spec.secrets?.length || Object.values(spec.productSecrets ?? {}).some((list) => list.length));
  assert.ok(keyed.length > 0 && keyed.length < PROVIDERS.length, "the registry has keyed and open connections");
  for (const { spec } of PROVIDERS) {
    const { access } = connections.find((connection) => connection.id === spec.id);
    assert.equal(access.startsWith("Needs an owner-held API key"), keyed.some((provider) => provider.spec.id === spec.id), spec.id);
  }

  const surfaces = JSON.stringify([scienceTools, connections, QWEN_KNOWLEDGE_PACK.siteSurfaceBoundary]);
  const secretNames = PROVIDERS.flatMap(({ spec }) => [
    ...(spec.secrets ?? []),
    ...Object.values(spec.productSecrets ?? {}).flat(),
    ...(spec.confirmations ?? []),
    ...Object.values(spec.productConfirmations ?? {}).flat(),
  ]);
  assert.ok(secretNames.length > 0);
  for (const name of secretNames) assert.ok(!surfaces.includes(name), `${name} stays out of the pack`);
  assert.ok(!surfaces.includes(INQUIRY_CONTACT), "the inquiry address stays out of the pack");
  assert.doesNotMatch(surfaces, /"(?:fields|defaults?|latitude|longitude|lat|lon)"/, "no query fields or coordinates");
  const strings = [...scienceTools, ...connections].flatMap((entry) => Object.values(entry));
  for (const value of strings) assert.equal(localQwenAnswerHasOverPreciseLocation(value), false, value);
  assert.equal(localQwenAnswerHasOverPreciseLocation(QWEN_KNOWLEDGE_PACK.siteSurfaceBoundary), false);
});

test("a question that names a science tool or connection gets its limits, and everything else is still named", () => {
  const view = (ids) => ({ officialSources: ids.map((id) => ({ id, displayed: true, selected: true })) });
  const { siteSurfaces: drought } = selectQwenKnowledge("Is there drought here?", view(["usgs-streamflow"])).payload;
  assert.equal(drought.boundary, QWEN_KNOWLEDGE_PACK.siteSurfaceBoundary);
  assert.deepEqual(drought.relevantScienceTools.map((tool) => tool.id), ["drought"]);
  assert.deepEqual(Object.keys(drought.relevantScienceTools[0]), ["id", "title", "path", "offers", "support", "provider", "period", "scope"]);
  assert.deepEqual(drought.relevantConnections.map((connection) => connection.id), ["usdm-statistics"]);
  assert.ok(drought.relevantConnections[0].boundary.length > 0);
  assert.equal(drought.relevantConnections[0].documentation, undefined, "links stay in the pack");
  assert.equal(
    drought.relevantScienceTools.length + drought.otherScienceTools.length,
    QWEN_KNOWLEDGE_PACK.scienceTools.length,
  );
  assert.equal(
    drought.relevantConnections.length + drought.otherConnections.length,
    QWEN_KNOWLEDGE_PACK.connections.length,
  );

  // No surface named: nothing in detail, all of them indexed.
  const { siteSurfaces: general } = selectQwenKnowledge("What is visible?", view([])).payload;
  assert.equal(general.relevantScienceTools, undefined);
  assert.equal(general.relevantConnections, undefined);
  assert.equal(general.otherScienceTools.length, QWEN_KNOWLEDGE_PACK.scienceTools.length);
  assert.equal(general.otherConnections.length, QWEN_KNOWLEDGE_PACK.connections.length);
  assert.ok(general.otherConnections.every((entry) => typeof entry === "string"));

  const { siteSurfaces: labs } = selectQwenKnowledge("What labs are there?", view([])).payload;
  assert.deepEqual(
    labs.relevantScienceTools.map((tool) => tool.path),
    QWEN_KNOWLEDGE_PACK.scienceTools.filter((tool) => tool.path.startsWith("/labs/")).map((tool) => tool.path),
  );
  // A generic word that many connections describe does not pull their long limits into the prompt.
  const { siteSurfaces: county } = selectQwenKnowledge("Which county is this?", view([])).payload;
  assert.equal(county.relevantConnections, undefined);
  const { siteSurfaces: many } = selectQwenKnowledge("NASS Census EIA NCEI AirNow KDOT statistics", view([])).payload;
  assert.equal(many.relevantConnections.length, QWEN_KNOWLEDGE_MAX_DETAILED_CONNECTIONS);
});

test("science tools and connections only use the room map sources leave, and go first when space is short", () => {
  const size = (value) => Buffer.byteLength(JSON.stringify(value));
  const everything = {
    officialSources: QWEN_KNOWLEDGE_PACK.officialSources.map((source) => ({ id: source.id, displayed: true, selected: true })),
  };
  assert.equal(QWEN_KNOWLEDGE_SURFACE_CEILING_BYTES, QWEN_LOCAL_INTERPRETATION_PROMPT_BUDGET_BYTES - 20 * 1024);
  const questions = [
    "basemap terrain aquifer bridges",
    "Is there drought here?",
    "How is the air quality and smoke?",
    "What labs and API connections cover soil, weather, census and imagery?",
  ];
  for (const question of questions) {
    for (const context of [everything, { officialSources: [] }]) {
      const { siteSurfaces, ...sources } = selectQwenKnowledge(question, context).payload;
      if (siteSurfaces) {
        assert.ok(size({ ...sources, siteSurfaces }) <= QWEN_KNOWLEDGE_SURFACE_CEILING_BYTES, question);
        assert.ok(Object.keys(siteSurfaces).length > 1, "the boundary never travels alone");
      }
      // The map-source metadata is exactly what it is without the surfaces.
      assert.deepEqual(sources, selectQwenKnowledge(question, context, { maxBytes: size(sources) }).payload, question);
    }
  }

  // A named connection that does not fit in detail is still named first in the index.
  const smoky = { officialSources: [{ id: "noaa-hms-smoke", displayed: true, selected: true }] };
  const { siteSurfaces: air, ...airSources } = selectQwenKnowledge("How is the air quality and smoke?", smoky).payload;
  const airNow = QWEN_KNOWLEDGE_PACK.connections.find((connection) => connection.id === "air-quality");
  const partial = selectQwenKnowledge("How is the air quality and smoke?", smoky, { maxBytes: size(airSources) + 900 }).payload;
  assert.ok(size(partial) <= size(airSources) + 900);
  assert.deepEqual(partial.siteSurfaces.relevantScienceTools.map((tool) => tool.id), ["air"]);
  assert.equal(partial.siteSurfaces.relevantConnections, undefined);
  assert.equal(partial.siteSurfaces.otherConnections[0], `${airNow.title} · ${airNow.kind}`);
  assert.ok(air.relevantScienceTools.some((tool) => tool.id === "air"));
  // With too little room for the boundary and one entry, nothing is added.
  assert.equal(selectQwenKnowledge("How is the air quality and smoke?", smoky, { maxBytes: size(airSources) + 200 })
    .payload.siteSurfaces, undefined);

  // Once anything else has to be trimmed, the surfaces are left out entirely.
  const tight = selectQwenKnowledge("Is there drought here?", everything, { maxBytes: 12_000 });
  assert.ok(size(tight.payload) <= 12_000);
  assert.equal(tight.payload.siteSurfaces, undefined);
  assert.deepEqual(tight.payload.otherSources, []);
});
