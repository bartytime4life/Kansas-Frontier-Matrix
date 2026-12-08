import { readFile } from "node:fs/promises";
import ts from "typescript";

export async function loadRecordModule(file, timers = { setTimeout: (...args) => setTimeout(...args), clearTimeout: id => clearTimeout(id) }) {
  const compile = async (path, dependencies = {}) => {
    const exports = {};
    const output = ts.transpileModule(await readFile(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function("exports", "require", "setTimeout", "clearTimeout", output)(exports, name => {
      if (!(name in dependencies)) throw new Error(`Unexpected fixture dependency: ${name}`);
      return dependencies[name];
    }, timers.setTimeout, timers.clearTimeout);
    return exports;
  };
  const shared = await compile("app/gbif-record-raster.ts");
  return compile(file, { "./gbif-record-raster": shared });
}

export function addRecordViewport(map) {
  let bounds = [-100, 37, -96, 39];
  let settled = true;
  map.getBounds = () => ({ getWest: () => bounds[0], getSouth: () => bounds[1], getEast: () => bounds[2], getNorth: () => bounds[3] });
  map.isSourceLoaded = () => settled;
  map.viewport = (next, event = "move") => { bounds = next; map.emit(event, {}); };
  map.request = (sourceId, tile = recordTile()) => {
    settled = false; map.emit("sourcedataloading", { sourceId, tile, isSourceLoaded: false }); return tile;
  };
  map.success = (sourceId, tile, complete = true) => {
    settled = complete; tile.state = "loaded"; map.emit("sourcedata", { sourceId, tile, isSourceLoaded: complete });
  };
  map.settle = sourceId => { settled = true; map.emit("sourcedata", { sourceId, isSourceLoaded: true }); };
  map.abort = (sourceId, tile) => { settled = true; map.emit("sourcedataabort", { sourceId, tile, isSourceLoaded: true }); };
  return map;
}
export function recordTile() {
  return { state: "loading", tileID: { canonical: { z: 6, x: 14, y: 24 } } };
}
