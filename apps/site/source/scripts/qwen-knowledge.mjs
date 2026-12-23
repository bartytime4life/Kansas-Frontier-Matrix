import { createHash } from "node:crypto";
import { QWEN_KNOWLEDGE_PACK } from "./qwen-knowledge-pack.mjs";
import { QWEN_LOCAL_INTERPRETATION_PROMPT_BUDGET_BYTES, QWEN_LOCAL_KNOWLEDGE_VERSION } from "./qwen-local-contract.mjs";

/**
 * Bridge-side knowledge selection. The pack is source metadata (what each
 * source is, how often it updates, what it is NOT) plus KFM vocabulary and
 * exploration ideas, and what the Site's science tools and owner API
 * connections offer. It ships with the companion, so a browser cannot alter
 * it, and its digest is recorded in every interpretation receipt.
 */
if (QWEN_KNOWLEDGE_PACK.version !== QWEN_LOCAL_KNOWLEDGE_VERSION) {
  throw new Error("The local Qwen knowledge pack does not match the bridge contract.");
}

export const QWEN_KNOWLEDGE_VERSION = QWEN_KNOWLEDGE_PACK.version;
export const QWEN_KNOWLEDGE_DIGEST = `sha256:${createHash("sha256").update(JSON.stringify(QWEN_KNOWLEDGE_PACK)).digest("hex")}`;
export const QWEN_KNOWLEDGE_MAX_DETAILED_SOURCES = 8;
const MAX_IDEA_DOMAINS = 3;
const MAX_CROSS_DOMAIN_IDEAS = 3;
export const QWEN_KNOWLEDGE_MAX_DETAILED_CONNECTIONS = 3;
/**
 * Science tools and API connections only use prompt space that the map
 * sources leave free: with them the payload never passes this size, which
 * keeps 20 KiB of the prompt budget for the map context in every view.
 */
export const QWEN_KNOWLEDGE_SURFACE_CEILING_BYTES = QWEN_LOCAL_INTERPRETATION_PROMPT_BUDGET_BYTES - 20 * 1024;
const DOMAIN_BY_SOURCE_ID = new Map(QWEN_KNOWLEDGE_PACK.officialSources.map((source) => [source.id, source.domain]));

/** Domains of the sources the map is actually displaying; question words do not count. */
const displayedDomains = (context) => new Set((Array.isArray(context?.officialSources) ? context.officialSources : [])
  .filter((source) => source?.displayed === true)
  .map((source) => DOMAIN_BY_SOURCE_ID.get(source.id))
  .filter(Boolean));

const STOP_WORDS = new Set([
  "about", "and", "are", "can", "does", "for", "from", "has", "have", "how", "into", "its", "kansas",
  "map", "show", "shows", "should", "that", "the", "this", "view", "visible", "what", "when", "where",
  "which", "who", "why", "with", "would", "you", "your", "there", "these", "those", "data", "layer", "layers",
]);

const normalize = (value) => typeof value === "string"
  ? value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  : "";
/**
 * Fold simple English plurals so "county" meets "counties" and "gauge" meets
 * "gauges". Applied to both questions and metadata, so the rare over-fold
 * (for example "news" to "new") stays consistent on both sides.
 */
const singular = (word) => {
  if (word.length >= 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length >= 4 && word.endsWith("s") && !/(?:ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
};
const searchText = (value) => ` ${normalize(value).split(" ").map(singular).join(" ")} `;
// Stop words are checked before and after folding, so "maps" stays as stopped
// as "map" and "does" cannot fold into an unstopped "doe".
const isSearchToken = (token) => token.length >= 3 && !STOP_WORDS.has(token);
const tokensOf = (value) => [...new Set(normalize(value).split(" ")
  .filter(isSearchToken)
  .map(singular)
  .filter(isSearchToken))];

const SOURCE_SEARCH_TEXT = new Map(QWEN_KNOWLEDGE_PACK.officialSources.map((source) => [source.id, {
  heading: searchText([source.id, source.title, source.shortTitle, source.domain, source.organization].join(" ")),
  body: searchText([source.cadence, source.freshness, source.boundary].join(" ")),
}]));
const DOMAIN_SEARCH_TEXT = new Map(QWEN_KNOWLEDGE_PACK.domains.map((domain) => [domain.name, searchText(domain.name)]));
const CROSS_DOMAIN_SEARCH_TEXT = new Map(QWEN_KNOWLEDGE_PACK.crossDomainIdeas.map((entry) => [entry, searchText(entry.idea)]));

const SCIENCE_TOOL_SEARCH_TEXT = new Map(QWEN_KNOWLEDGE_PACK.scienceTools.map((tool) => [tool.id, {
  heading: searchText([tool.id, tool.title, tool.path, tool.provider].join(" ")),
  body: searchText([tool.question, tool.support].join(" ")),
}]));
const CONNECTION_SEARCH_TEXT = new Map(QWEN_KNOWLEDGE_PACK.connections.map((connection) => [connection.id, {
  heading: searchText([connection.id, connection.title].join(" ")),
  body: searchText([connection.kind, connection.boundary].join(" ")),
}]));
/** A surface is relevant when the question names it: one word of its name, or several words of its description. */
const SURFACE_MATCH_SCORE = 8;

const DISPLAY_SOURCE_TOPICS = /\b(?:basemap|imagery|satellite|aerial|street|streets|topo|topographic|terrain|elevation|3d|building|buildings|attribution)\b/;

/**
 * Score every official source. `score` adds what the user is looking at to what
 * they asked; `questionScore` is the question and selection match alone, so
 * displayed sources do not all look equally relevant to the question.
 */
function scoreQwenKnowledgeSources(question, context) {
  const questionTokens = tokensOf(question);
  const normalizedQuestion = searchText(question);
  const contextSources = new Map((Array.isArray(context?.officialSources) ? context.officialSources : [])
    .map((source) => [source?.id, source]));
  const selectionTokens = tokensOf([context?.selection?.domain, context?.selection?.layerTitle].join(" "));
  return QWEN_KNOWLEDGE_PACK.officialSources.map((source, index) => {
    const text = SOURCE_SEARCH_TEXT.get(source.id);
    const active = contextSources.get(source.id);
    let questionScore = 0;
    if (normalizedQuestion.includes(DOMAIN_SEARCH_TEXT.get(source.domain))) questionScore += 20;
    for (const token of questionTokens) {
      if (text.heading.includes(` ${token} `)) questionScore += 8;
      else if (text.body.includes(` ${token} `)) questionScore += 3;
    }
    for (const token of selectionTokens) if (text.heading.includes(` ${token} `)) questionScore += 4;
    const viewScore = active?.displayed ? 100 : active?.selected ? 60 : 0;
    return { source, index, questionScore, score: viewScore + questionScore };
  });
}

const rankScored = (scored) => scored
  .filter((entry) => entry.score > 0)
  .sort((left, right) => right.score - left.score || left.index - right.index)
  .map((entry) => entry.source);

/** Rank official sources by what the user is looking at and what they asked. */
export function rankQwenKnowledgeSources(question, context) {
  return rankScored(scoreQwenKnowledgeSources(question, context));
}

const byteLength = (value) => Buffer.byteLength(JSON.stringify(value));

/** Entries the question names, best match first, in registry order among equals. */
function matchSurfaces(entries, searchTexts, questionTokens) {
  return entries
    .map((entry, index) => {
      const text = searchTexts.get(entry.id);
      let score = 0;
      for (const token of questionTokens) {
        if (text.heading.includes(` ${token} `)) score += 8;
        else if (text.body.includes(` ${token} `)) score += 3;
      }
      return { entry, index, score };
    })
    .filter((scored) => scored.score >= SURFACE_MATCH_SCORE)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((scored) => scored.entry);
}

const describeScienceTool = ({ id, title, path, question, support, provider, period, scope }) => ({
  id, title, path, offers: question, support, provider, period, scope,
});
const describeConnection = ({ id, title, kind, cadence, access, boundary, releaseState, evidenceRole }) => ({
  id, title, kind, cadence, access, boundary, releaseState, evidenceRole,
});

/**
 * Describe the Site's other data surfaces in whatever room is left: first the
 * science tools and API connections the question names, in detail, then a
 * one-line index of the rest so the model can say what exists without
 * guessing. An entry is added only while the payload stays inside the budget,
 * so a wide map view or a large context simply gets fewer of them. The
 * boundary text goes with the entries; with no entry nothing is added.
 */
function addSiteSurfaces(payload, question, maxBytes) {
  const limit = Math.min(maxBytes, QWEN_KNOWLEDGE_SURFACE_CEILING_BYTES);
  const questionTokens = tokensOf(question);
  const surfaces = { boundary: QWEN_KNOWLEDGE_PACK.siteSurfaceBoundary };
  const fill = (key, entries) => {
    const kept = [];
    for (const entry of entries) {
      if (byteLength({ ...payload, siteSurfaces: { ...surfaces, [key]: [...kept, entry] } }) > limit) break;
      kept.push(entry);
    }
    if (kept.length > 0) surfaces[key] = kept;
    return kept.length;
  };
  const tools = matchSurfaces(QWEN_KNOWLEDGE_PACK.scienceTools, SCIENCE_TOOL_SEARCH_TEXT, questionTokens);
  const connections = matchSurfaces(QWEN_KNOWLEDGE_PACK.connections, CONNECTION_SEARCH_TEXT, questionTokens)
    .slice(0, QWEN_KNOWLEDGE_MAX_DETAILED_CONNECTIONS);
  const detailedTools = tools.slice(0, fill("relevantScienceTools", tools.map(describeScienceTool)));
  const detailedConnections = connections.slice(0, fill("relevantConnections", connections.map(describeConnection)));
  // Whatever is not described in detail is still named, the question's matches first.
  const rest = (all, matched, detailed) => [...matched, ...all.filter((entry) => !matched.includes(entry))]
    .filter((entry) => !detailed.includes(entry));
  fill("otherScienceTools", rest(QWEN_KNOWLEDGE_PACK.scienceTools, tools, detailedTools)
    .map((tool) => `${tool.title} · ${tool.path}`));
  fill("otherConnections", rest(QWEN_KNOWLEDGE_PACK.connections, connections, detailedConnections)
    .map((connection) => `${connection.title} · ${connection.kind}`));
  return Object.keys(surfaces).length > 1 ? { ...payload, siteSurfaces: surfaces } : payload;
}

/**
 * Trim the least specific sections first until the payload fits the byte
 * budget the bridge has left after the map context: the source index, then
 * basemap details, then project, cross-domain and domain ideas, then domain
 * terms, then detailed sources from the least relevant.
 */
function fitToBudget(payload, maxBytes) {
  if (!Number.isFinite(maxBytes) || byteLength(payload) <= maxBytes) return payload;
  const fitted = { ...payload, otherSources: [] };
  const steps = [
    () => { fitted.displaySources = []; },
    () => { fitted.projectIdeas = []; },
    () => { fitted.crossDomainIdeas = []; },
    () => { fitted.domainIdeas = []; },
    () => { fitted.domainTerms = []; },
  ];
  for (const step of steps) {
    if (byteLength(fitted) <= maxBytes) return fitted;
    step();
  }
  while (fitted.relevantSources.length > 0 && byteLength(fitted) > maxBytes) {
    fitted.relevantSources = fitted.relevantSources.slice(0, -1);
  }
  return fitted;
}

/**
 * Select a bounded, relevance-ordered slice of the pack. Detailed metadata is
 * capped; every other source still appears in a one-line index so the model
 * can name what exists without guessing. Principles and the glossary are never
 * trimmed: they are what keeps an interpretation inside KFM's rules. Science
 * tools and API connections come last and never displace map-source metadata:
 * they are left out entirely once anything else has had to be trimmed.
 */
export function selectQwenKnowledge(question, context, { maxBytes = Infinity } = {}) {
  const scored = scoreQwenKnowledgeSources(question, context);
  const detailed = rankScored(scored).slice(0, QWEN_KNOWLEDGE_MAX_DETAILED_SOURCES);
  const detailedIds = new Set(detailed.map((source) => source.id));
  const ideaDomains = [...new Set(detailed.map((source) => source.domain))].slice(0, MAX_IDEA_DOMAINS);
  const wantsDisplaySources = DISPLAY_SOURCE_TOPICS.test(normalize(question));
  const inView = displayedDomains(context);
  const questionTokens = tokensOf(question);
  // A domain's question match is its best-matching source's question score.
  const domainMatch = new Map();
  for (const { source, questionScore } of scored) {
    domainMatch.set(source.domain, Math.max(domainMatch.get(source.domain) ?? 0, questionScore));
  }
  const untrimmed = {
    knowledgeVersion: QWEN_KNOWLEDGE_VERSION,
    authority: "METADATA_NOT_EVIDENCE",
    principles: QWEN_KNOWLEDGE_PACK.principles,
    glossary: QWEN_KNOWLEDGE_PACK.glossary,
    relevantSources: detailed.map(({ id, title, organization, domain, kind, cadence, freshness, boundary, fallback, attribution, evidenceRole }) => ({
      id, title, organization, domain, kind, cadence, freshness, boundary, fallback, attribution, evidenceRole,
    })),
    otherSources: QWEN_KNOWLEDGE_PACK.officialSources
      .filter((source) => !detailedIds.has(source.id))
      .map((source) => `${source.id} · ${source.shortTitle} · ${source.domain}`),
    displaySources: wantsDisplaySources
      ? QWEN_KNOWLEDGE_PACK.displaySources.map(({ id, title, organization, kind, boundary }) => ({ id, title, organization, kind, boundary }))
      : QWEN_KNOWLEDGE_PACK.displaySources.map((source) => `${source.title} · ${source.kind}`),
    domainIdeas: (ideaDomains.length ? ideaDomains : QWEN_KNOWLEDGE_PACK.domains.map((domain) => domain.name).slice(0, MAX_IDEA_DOMAINS))
      .map((name) => ({ domain: name, ideas: QWEN_KNOWLEDGE_PACK.domains.find((domain) => domain.name === name)?.ideas ?? [] })),
    domainTerms: ideaDomains
      .map((name) => ({ domain: name, terms: QWEN_KNOWLEDGE_PACK.domains.find((domain) => domain.name === name)?.terms ?? {} }))
      .filter((entry) => Object.keys(entry.terms).length > 0),
    // Eligibility comes from what is displayed. Order prefers the pair the
    // question matches most strongly, through its domains' sources and the
    // idea's own words, then pairs touching the relevant domains, so the cap
    // keeps the most useful ideas.
    crossDomainIdeas: QWEN_KNOWLEDGE_PACK.crossDomainIdeas
      .filter((entry) => entry.domains.every((domain) => inView.has(domain)))
      .map((entry, index) => ({
        entry,
        index,
        match: entry.domains.reduce((sum, domain) => sum + (domainMatch.get(domain) ?? 0), 0)
          + 8 * questionTokens.filter((token) => CROSS_DOMAIN_SEARCH_TEXT.get(entry).includes(` ${token} `)).length,
        relevance: entry.domains.filter((domain) => ideaDomains.includes(domain)).length,
      }))
      .sort((left, right) => right.match - left.match || right.relevance - left.relevance || left.index - right.index)
      .slice(0, MAX_CROSS_DOMAIN_IDEAS)
      .map(({ entry }) => entry.idea),
    projectIdeas: QWEN_KNOWLEDGE_PACK.projectIdeas,
  };
  const fitted = fitToBudget(untrimmed, maxBytes);
  const payload = fitted === untrimmed ? addSiteSurfaces(fitted, question, maxBytes) : fitted;
  return Object.freeze({
    version: QWEN_KNOWLEDGE_VERSION,
    digest: QWEN_KNOWLEDGE_DIGEST,
    sourceIds: Object.freeze(payload.relevantSources.map((source) => source.id)),
    payload,
  });
}
