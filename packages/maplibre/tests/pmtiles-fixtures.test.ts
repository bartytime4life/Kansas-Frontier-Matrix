import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { FileSource, PMTiles, Protocol } from "pmtiles";
import { describe, expect, it } from "vitest";
import { archiveResponse } from "./pmtiles-range.mjs";

// Independently decode the generator's protobuf with the renderer's actual parsers.
const rendererRequire = createRequire(createRequire(import.meta.url).resolve("maplibre-gl/package.json"));
const { PbfReader } = rendererRequire("pbf");
const { VectorTile } = rendererRequire("@mapbox/vector-tile");
const fixture = (name: string) => readFileSync(new URL(`./browser-fixture/${name}`, import.meta.url));
const spec = JSON.parse(fixture("pmtiles-archives.json").toString());
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("committed PMTiles archives", () => {
  for (const name of ["base", "replacement", "empty"]) {
    it(`decodes ${name} with the pinned archive reader and the renderer's MVT parser`, async () => {
      const expected = spec.fixtures.find((entry: { name: string }) => entry.name === name);
      const bytes = fixture(expected.file);
      expect(sha256(bytes)).toBe(expected.sha256);
      expect(bytes.length).toBe(expected.bytes);
      const archive = new PMTiles(new FileSource(new File([bytes], expected.file)));
      const header = await archive.getHeader();
      expect(header).toMatchObject({ specVersion: 3, tileType: 1, internalCompression: 1, tileCompression: 1,
        minZoom: 0, maxZoom: 0, tileDataOffset: 32768, tileDataLength: expected.tileBytes,
        jsonMetadataOffset: expected.metadataOffset, jsonMetadataLength: expected.metadataLength });
      const metadata = await archive.getMetadata();
      expect(metadata).toMatchObject({ version: name, vector_layers: [{ id: "markers" }] });
      expect(await archive.getZxy(1, 0, 0)).toBeUndefined();
      const result = await archive.getZxy(0, 0, 0);
      if (name === "empty") {
        expect(result).toBeUndefined();
        expect(header.numAddressedTiles).toBe(0);
        const protocol = new Protocol();
        protocol.add(archive);
        const empty = await protocol.tile({ url: `pmtiles://${expected.file}/0/0/0` }, new AbortController());
        expect(empty.data).toEqual(new Uint8Array());
        return;
      }
      const tileBytes = new Uint8Array(result!.data);
      expect(sha256(tileBytes)).toBe(expected.tileSha256);
      const tile = new VectorTile(new PbfReader(tileBytes));
      expect(Object.keys(tile.layers)).toEqual(["markers"]);
      const layer = tile.layers.markers;
      expect(layer.extent).toBe(4096);
      expect(layer.version).toBe(2);
      expect(layer.length).toBe(3);
      const ids = [];
      for (let index = 0; index < layer.length; index++) {
        const decoded = layer.feature(index), row = expected.features[index];
        ids.push(decoded.id);
        expect(decoded.type).toBe(1);
        expect(decoded.properties).toEqual(row.properties);
        expect(decoded.loadGeometry().map((ring: { x: number; y: number }[]) => ring.map(p => [p.x, p.y])))
          .toEqual([[row.tileCoordinate]]);
        const geometry = decoded.toGeoJSON(0, 0, 0).geometry;
        expect(geometry.type).toBe("Point");
        geometry.coordinates.forEach((value: number, axis: number) => expect(value).toBeCloseTo(row.coordinate[axis], 10));
      }
      expect(ids).toEqual(name === "base" ? [101, 202, 909] : [202, 303, 919]);
    });
  }
  it("rejects the malformed archive instead of treating it as an empty tile", async () => {
    const expected = spec.fixtures.find((entry: { name: string }) => entry.name === "malformed");
    const bytes = fixture(expected.file);
    expect(sha256(bytes)).toBe(expected.sha256);
    const archive = new PMTiles(new FileSource(new File([bytes], expected.file)));
    await expect(archive.getHeader()).rejects.toThrow("Wrong magic number for PMTiles archive");
  });
});

describe("loopback archive byte serving", () => {
  const bytes = Buffer.from("0123456789");
  it("returns precisely the requested bytes with stable archive identity", () => {
    const response = archiveResponse(bytes, "bytes=2-5");
    expect(response.status).toBe(206);
    expect(response.body.toString()).toBe("2345");
    expect(response.headers).toMatchObject({ "Content-Range": "bytes 2-5/10", "Content-Length": 4,
      "Accept-Ranges": "bytes", ETag: `"${sha256(bytes)}"` });
    expect(response.observation.sha256).toBe(sha256(Buffer.from("2345")));
  });
  it("clamps the end at EOF while preserving a partial response", () => {
    const response = archiveResponse(bytes, "bytes=7-16383");
    expect(response.status).toBe(206);
    expect(response.body.toString()).toBe("789");
    expect(response.headers["Content-Range"]).toBe("bytes 7-9/10");
  });
  it.each(["bytes=10-11", "bytes=5-2", "bytes=0-1,4-5", "bytes=-3", "bytes=0-", "bytes=0-9007199254740992", "items=0-1"])
  ("rejects unsupported or unsatisfiable range %s", range => {
    const response = archiveResponse(bytes, range);
    expect(response.status).toBe(416);
    expect(response.body.length).toBe(0);
    expect(response.headers["Content-Range"]).toBe("bytes */10");
  });
  it("serves a whole archive only when no range was requested", () => {
    const response = archiveResponse(bytes, undefined);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(bytes);
    expect(response.observation.requestRange).toBeNull();
  });
});
