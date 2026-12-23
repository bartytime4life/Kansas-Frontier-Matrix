"""Build tiny synthetic PMTiles v3 / MVT fixtures with no external data or tools."""

from hashlib import sha256
import json
import math
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parent
EXTENT = 4096
TILE_OFFSET = 32768  # Beyond the reader's initial 16 KiB header/root request.


def varint(value):
    result = bytearray()
    while value >= 128:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return bytes(result)


def field(number, value):
    if isinstance(value, int):
        return varint(number << 3) + varint(value)
    if isinstance(value, str):
        value = value.encode()
    return varint((number << 3) | 2) + varint(len(value)) + value


def mvt(revision, points):
    layer = field(1, "markers")
    for identity, (x, y) in points:
        # Point geometry: MoveTo, followed by positive zig-zag encoded x/y.
        geometry = varint(9) + varint(x * 2) + varint(y * 2)
        feature = field(1, identity) + field(2, bytes([0, 0, 1, 1]))
        layer += field(2, feature + field(3, 1) + field(4, geometry))
    layer += field(3, "revision") + field(3, "synthetic")
    layer += field(4, field(1, revision)) + field(4, field(7, 1))
    return field(3, layer + field(5, EXTENT) + field(15, 2))


def archive(revision, points):
    tile = mvt(revision, points) if points else b""
    directory = b"\x01\x00\x01" + varint(len(tile)) + b"\x01" if points else b"\x00"
    metadata = json.dumps({"name": "Synthetic browser fixture", "version": revision,
                           "vector_layers": [{"id": "markers", "fields": {
                               "revision": "String", "synthetic": "Boolean"}}]},
                          separators=(",", ":")).encode()
    metadata_offset = 127 + len(directory)
    header = bytearray(127)
    header[:8] = b"PMTiles\x03"
    struct.pack_into("<11Q", header, 8, 127, len(directory), metadata_offset, len(metadata),
                     TILE_OFFSET, 0, TILE_OFFSET, len(tile), int(bool(points)),
                     int(bool(points)), int(bool(points)))
    struct.pack_into("<6B", header, 96, 1, 1, 1, 1, 0, 0)  # Clustered; uncompressed; MVT; z0.
    struct.pack_into("<4iB2i", header, 102, -1800000000, -850000000, 1800000000,
                     850000000, 0, 0, 0)
    payload = (bytes(header) + directory + metadata).ljust(TILE_OFFSET, b"\x00") + tile
    return payload, tile, metadata_offset, len(metadata)


def main():
    cases = {
        "base": [(101, (1920, 1984)), (202, (2176, 2112)), (909, (3072, 2048))],
        "replacement": [(202, (1984, 2016)), (303, (2112, 2080)), (919, (1024, 2048))],
        "empty": [],
    }
    records = []
    for name, points in cases.items():
        payload, tile, metadata_offset, metadata_length = archive(name, points)
        filename = f"pmtiles-{name}.pmtiles"
        (ROOT / filename).write_bytes(payload)
        records.append({"name": name, "file": filename, "bytes": len(payload),
                        "sha256": sha256(payload).hexdigest(), "metadataOffset": metadata_offset,
                        "metadataLength": metadata_length, "tileOffset": TILE_OFFSET,
                        "tileBytes": len(tile), "tileSha256": sha256(tile).hexdigest(),
                        "visibleIds": [identity for identity, _ in points[:2]],
                        "features": [{"id": identity, "tileCoordinate": list(coordinate),
                                      "properties": {"revision": name, "synthetic": True},
                                      "coordinate": [coordinate[0] / EXTENT * 360 - 180,
                                          math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * coordinate[1] / EXTENT))))]}
                                     for identity, coordinate in points]})
    malformed = b"NotTile" + (ROOT / "pmtiles-base.pmtiles").read_bytes()[7:]
    (ROOT / "pmtiles-malformed.pmtiles").write_bytes(malformed)
    records.append({"name": "malformed", "file": "pmtiles-malformed.pmtiles",
                    "bytes": len(malformed), "sha256": sha256(malformed).hexdigest(),
                    "expectedError": "Wrong magic number for PMTiles archive"})
    spec = {"profile": "kfm.synthetic-pmtiles.v1", "synthetic": True, "version": 3,
            "tile": {"z": 0, "x": 0, "y": 0, "extent": EXTENT, "sourceLayer": "markers"},
            "compression": "none", "initialHeaderRange": "bytes=0-16383",
            "fixtures": records}
    (ROOT / "pmtiles-archives.json").write_text(json.dumps(spec, indent=2) + "\n")


if __name__ == "__main__":
    main()
