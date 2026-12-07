import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/satellites/satellite-image-state.ts", import.meta.url), "utf8");
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { satelliteImageStateAfterData: transition } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);
const ID = "satellite-library-image";

test("native raster tile events establish loaded imagery without content subtype or final-source state", () => {
  // MapLibre TileManager._tileLoaded emits {tile,coord}, while the source's
  // earlier configuration event carries sourceDataType:'content' without a tile.
  assert.equal(transition("loading", ID, { sourceId: ID, tile: { state: "loaded" }, isSourceLoaded: false }), "loaded");
  assert.equal(transition("idle", ID, { sourceId: ID, tile: { state: "loaded" } }), "loaded");
});

test("metadata, source-idle and other-source tiles cannot claim satellite imagery loaded", () => {
  for (const event of [
    { sourceId: ID, sourceDataType: "metadata", isSourceLoaded: true },
    { sourceId: ID, sourceDataType: "content", isSourceLoaded: true },
    { sourceId: ID, sourceDataType: "idle", isSourceLoaded: true },
    { sourceId: "streets", tile: { state: "loaded" }, isSourceLoaded: true },
    { sourceId: ID, tile: { state: "loading" } },
    { sourceId: ID, tile: { state: "errored" } },
  ]) assert.equal(transition("loading", ID, event), "loading");
});

test("a successful tile never erases an earlier incomplete-coverage error", () => {
  assert.equal(transition("partial", ID, { sourceId: ID, tile: { state: "loaded" }, isSourceLoaded: true }), "partial");
  assert.equal(transition("loaded", ID, { sourceId: ID, sourceDataType: "idle", isSourceLoaded: true }), "loaded");
});
