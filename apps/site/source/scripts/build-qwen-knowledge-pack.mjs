/**
 * Generates scripts/qwen-knowledge-pack.mjs from the Site's own source
 * registries plus the curated vocabulary in qwen-knowledge-curated.mjs.
 *
 *   node scripts/build-qwen-knowledge-pack.mjs          # write the pack
 *   node scripts/build-qwen-knowledge-pack.mjs --check  # exit 1 when stale
 *
 * The output is deterministic (no timestamps) so a test can prove the
 * committed pack still matches the registries the map actually renders.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import {
  QWEN_KNOWLEDGE_CROSS_DOMAIN_IDEAS,
  QWEN_KNOWLEDGE_DOMAIN_IDEAS,
  QWEN_KNOWLEDGE_DOMAIN_TERMS,
  QWEN_KNOWLEDGE_GLOSSARY,
  QWEN_KNOWLEDGE_PRINCIPLES,
  QWEN_KNOWLEDGE_SITE_SURFACE_BOUNDARY,
  QWEN_KNOWLEDGE_PROJECT_IDEAS,
} from "./qwen-knowledge-curated.mjs";

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const QWEN_KNOWLEDGE_PACK_PATH = path.join(sourceRoot, "scripts", "qwen-knowledge-pack.mjs");
export const QWEN_KNOWLEDGE_PACK_VERSION = "kfm-qwen-knowledge-v1";

const modules = new Map();
async function moduleUrl(file) {
  const resolved = path.resolve(file);
  if (modules.has(resolved)) return modules.get(resolved);
  let javascript = ts.transpileModule(await readFile(resolved, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const match of [...javascript.matchAll(/from ["'](\.[^"']+)["']/g)]) {
    javascript = javascript.replace(
      match[0],
      `from ${JSON.stringify(await moduleUrl(path.resolve(path.dirname(resolved), match[1]) + ".ts"))}`,
    );
  }
  const url = `data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`;
  modules.set(resolved, url);
  return url;
}

const CAPTURE_SLOTS = new Map([[3_600_000, "hour"], [86_400_000, "day"], [604_800_000, "week"]]);
const anyListed = (lists) => Object.values(lists ?? {}).some((list) => list.length > 0);

/**
 * The science tools and owner API connections are other surfaces of the Site.
 * Their own registries say what each offers and what it cannot show, so the
 * companion can point to them. No value, coordinate, credential name or query
 * default is copied: only titles, scope and limits.
 */
async function buildDataSurfaces() {
  const { SCIENCE_TOOLS } = await import(pathToFileURL(path.join(sourceRoot, "app", "science", "science-handoff.mjs")).href);
  const { PROVIDERS } = await import(pathToFileURL(path.join(sourceRoot, "app", "api-connections-runtime", "connections.mjs")).href);
  const scienceTools = [];
  for (const tool of SCIENCE_TOOLS) {
    const lab = /^\/labs\/([a-z0-9-]+)$/.exec(tool.path);
    const manifest = lab
      ? JSON.parse(await readFile(path.join(sourceRoot, "app", "labs", lab[1], "snapshot-manifest.json"), "utf8"))
      : null;
    scienceTools.push({
      id: tool.id,
      title: tool.label,
      path: tool.path,
      question: tool.question,
      support: tool.support,
      ...(manifest ? {
        provider: manifest.provider,
        period: `${manifest.period.from} to ${manifest.period.to}`,
        scope: manifest.scope,
      } : {}),
    });
  }
  const connections = PROVIDERS.map(({ spec }) => {
    const slot = CAPTURE_SLOTS.get(spec.intervalMs);
    if (!slot) throw new Error(`Connection ${spec.id} has an unnamed capture interval.`);
    const keyed = Boolean(spec.secrets?.length) || anyListed(spec.productSecrets);
    const confirmed = Boolean(spec.confirmations?.length) || anyListed(spec.productConfirmations);
    return {
      id: spec.id,
      title: spec.name,
      kind: spec.kind,
      cadence: `At most one stored capture per query each ${slot}.`,
      access: `${keyed ? "Needs an owner-held API key" : "No API key"}${confirmed ? "; the owner must first confirm the provider's terms" : ""}.`,
      boundary: spec.limitation,
      documentation: spec.docs,
      releaseState: "unreleased",
      evidenceRole: "EXTERNAL_CONTEXT_ONLY",
    };
  });
  return { scienceTools, connections };
}

export async function buildQwenKnowledgePack() {
  const { OFFICIAL_CONTEXT_SOURCES } = await import(await moduleUrl(path.join(sourceRoot, "app", "live-context.ts")));
  const { EXTERNAL_CONTEXT_SOURCES } = await import(await moduleUrl(path.join(sourceRoot, "app", "external-context-sources.ts")));
  const { scienceTools, connections } = await buildDataSurfaces();
  const domains = [...new Set(OFFICIAL_CONTEXT_SOURCES.map((source) => source.domain))];
  const unknownIdeaDomains = Object.keys(QWEN_KNOWLEDGE_DOMAIN_IDEAS).filter((domain) => !domains.includes(domain));
  const unknownCrossDomains = QWEN_KNOWLEDGE_CROSS_DOMAIN_IDEAS.flatMap((entry) => entry.domains)
    .filter((domain) => !domains.includes(domain));
  const unknownTermDomains = Object.keys(QWEN_KNOWLEDGE_DOMAIN_TERMS).filter((domain) => !domains.includes(domain));
  const unknown = [...new Set([...unknownIdeaDomains, ...unknownCrossDomains, ...unknownTermDomains])];
  if (unknown.length) throw new Error(`Curated ideas name unknown domains: ${unknown.join(", ")}`);
  return {
    version: QWEN_KNOWLEDGE_PACK_VERSION,
    generatedBy: "scripts/build-qwen-knowledge-pack.mjs",
    derivedFrom: [
      "app/live-context.ts#OFFICIAL_CONTEXT_SOURCES",
      "app/external-context-sources.ts#EXTERNAL_CONTEXT_SOURCES",
      "app/science/science-handoff.mjs#SCIENCE_TOOLS",
      "app/labs/*/snapshot-manifest.json",
      "app/api-connections-runtime/connections.mjs#PROVIDERS",
      "scripts/qwen-knowledge-curated.mjs",
    ],
    principles: QWEN_KNOWLEDGE_PRINCIPLES,
    glossary: QWEN_KNOWLEDGE_GLOSSARY,
    domains: domains.map((domain) => ({
      name: domain,
      sourceIds: OFFICIAL_CONTEXT_SOURCES.filter((source) => source.domain === domain).map((source) => source.id),
      ideas: QWEN_KNOWLEDGE_DOMAIN_IDEAS[domain] ?? [],
      terms: QWEN_KNOWLEDGE_DOMAIN_TERMS[domain] ?? {},
    })),
    crossDomainIdeas: QWEN_KNOWLEDGE_CROSS_DOMAIN_IDEAS,
    projectIdeas: QWEN_KNOWLEDGE_PROJECT_IDEAS,
    officialSources: OFFICIAL_CONTEXT_SOURCES.map((source) => ({
      id: source.id,
      title: source.title,
      shortTitle: source.shortTitle,
      organization: source.organization,
      domain: source.domain,
      kind: source.kind,
      cadence: source.cadence,
      freshness: source.freshness,
      boundary: source.boundary,
      fallback: source.fallback,
      attribution: source.attribution,
      sourceUrl: source.sourceUrl,
      evidenceRole: source.evidenceRole,
    })),
    displaySources: EXTERNAL_CONTEXT_SOURCES.map((source) => ({
      id: source.id,
      title: source.title,
      organization: source.organization,
      kind: source.kind,
      boundary: source.boundary,
      fallback: source.fallback,
      evidenceRole: source.evidenceRole,
    })),
    siteSurfaceBoundary: QWEN_KNOWLEDGE_SITE_SURFACE_BOUNDARY,
    scienceTools,
    connections,
  };
}

export async function renderQwenKnowledgePack() {
  const pack = await buildQwenKnowledgePack();
  return [
    "// GENERATED by scripts/build-qwen-knowledge-pack.mjs. Do not edit by hand.",
    "// Regenerate after changing source registries or qwen-knowledge-curated.mjs.",
    "const deepFreeze = (value) => {",
    "  if (value && typeof value === \"object\") {",
    "    for (const item of Object.values(value)) deepFreeze(item);",
    "    Object.freeze(value);",
    "  }",
    "  return value;",
    "};",
    "",
    `export const QWEN_KNOWLEDGE_PACK = deepFreeze(${JSON.stringify(pack, null, 2)});`,
    "",
  ].join("\n");
}

const invokedDirectly = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (invokedDirectly) {
  const rendered = await renderQwenKnowledgePack();
  if (process.argv.includes("--check")) {
    const current = await readFile(QWEN_KNOWLEDGE_PACK_PATH, "utf8").catch(() => "");
    if (current !== rendered) {
      process.stderr.write("qwen-knowledge-pack.mjs is stale. Run: node scripts/build-qwen-knowledge-pack.mjs\n");
      process.exit(1);
    }
    process.stdout.write("qwen-knowledge-pack.mjs is current.\n");
  } else {
    await writeFile(QWEN_KNOWLEDGE_PACK_PATH, rendered);
    process.stdout.write(`Wrote ${path.relative(sourceRoot, QWEN_KNOWLEDGE_PACK_PATH)} (${Buffer.byteLength(rendered)} bytes).\n`);
  }
}
