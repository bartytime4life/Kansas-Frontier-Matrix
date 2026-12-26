import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const compile = async (name, replacements = {}) => {
  let source = await readFile(new URL(`../app/${name}`, import.meta.url), "utf8");
  for (const [from, to] of Object.entries(replacements)) source = source.replaceAll(`"${from}"`, `"${to}"`);
  return `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }, fileName: name,
  }).outputText).toString("base64")}`;
};
const boundedUrl = await compile("bounded-json.ts");
const { readBoundedJson, JsonLimitError } = await import(boundedUrl);
const { POST } = await import(await compile("api/qwen/route.ts", {
  "../../bounded-json": boundedUrl,
  "../../qwen-context-safety.mjs": new URL("../app/qwen-context-safety.mjs", import.meta.url).href,
}));
const request = (body, headers = {}) => new Request("https://site.test/api/qwen", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
});

test("streaming JSON enforces actual bytes and cancels without reading to EOF", async () => {
  let canceled = false;
  let pulls = 0;
  const response = new Response(new ReadableStream({
    pull(controller) { pulls++; controller.enqueue(new TextEncoder().encode("x".repeat(40))); },
    cancel() { canceled = true; },
  }), { headers: { "content-length": "1" } });
  await assert.rejects(readBoundedJson(response, 64), JsonLimitError);
  assert.equal(canceled, true);
  assert.ok(pulls <= 3);
  assert.deepEqual(await readBoundedJson(new Response('{"x":"é"}'), 10), { x: "é" });
  await assert.rejects(readBoundedJson(new Response('{"x":"é"}'), 9), JsonLimitError);
  await assert.rejects(readBoundedJson(new Response(Uint8Array.of(0xff)), 8));
});

test("the hosted Qwen route stays dormant and fail closed with zero upstream calls", async () => {
  const keys = ["KFM_QWEN_MODE", "QWEN_ENDPOINT", "QWEN_OLLAMA_URL", "OLLAMA_BASE_URL", "QWEN_API_KEY", "QWEN_MODEL", "OLLAMA_MODEL"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("NETWORK MUST NOT RUN"); };
  try {
    process.env.KFM_QWEN_MODE = "hosted";
    process.env.QWEN_ENDPOINT = "https://model.test";
    process.env.QWEN_API_KEY = "must-not-be-used";
    for (const body of [null, [], true, "x", {}, { question: "x" }, { question: "x", endpoint: "https://other.test" }]) {
      const response = await POST(request(body));
      assert.equal(response.status, 503, JSON.stringify(body));
      assert.equal(response.headers.get("cache-control"), "no-store");
      const text = await response.text();
      assert.match(text, /Hosted AI is disabled/);
      assert.doesNotMatch(text, /must-not-be-used|model\.test|qwen/i);
    }
    assert.equal((await POST(request({ question: "x" }, { origin: "https://other.test" }))).status, 403);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
});

test("the repository status route rejects oversized chunked responses", async () => {
  const { GET } = await import(await compile("api/repository-status/route.ts", { "../../bounded-json": boundedUrl, "../../repository-status": await compile("repository-status.ts") }));
  const originalFetch = globalThis.fetch;
  let canceled = false;
  globalThis.fetch = async () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(256 * 1024)); },
    cancel() { canceled = true; },
  }));
  try {
    const response = await GET();
    assert.equal(response.status, 502);
    assert.equal(canceled, true);
    assert.equal((await response.json()).state, "error");
  } finally { globalThis.fetch = originalFetch; }
});
