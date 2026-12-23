<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tools-cog-loopback-http
title: COG loopback serving probe
type: readme
version: v1.0.0
status: proposed; experimental; synthetic; no-adoption; no-release
owner: "@bartytime4life — repository review route; interoperability review pending"
created: 2026-12-01
updated: 2026-12-01
owning_root: tools/
responsibility: Explain actual loopback HTTP observations over a real synthetic COG, their independent checks and acceptance limits.
policy_label: public; synthetic; non-authoritative
truth_posture: "CONFIRMED local GDAL 3.10.3 HTTP observations / PROPOSED pinned native workflow / NEEDS VERIFICATION browser, live endpoint and interoperability acceptance"
[/KFM_META_BLOCK_V2] -->

# COG loopback serving probe

The [real-TIFF experiment](README.md) checks local COG bytes. This companion
checks how those bytes travel over HTTP. It advances COG-P1-03 and the
[serving checklist](../../../docs/standards/COG.md#85-serving-validation) using
an ephemeral loopback fixture. Its JSON is an experimental QA observation,
not a canonical evidence object, production server or accepted serving profile.

```mermaid
flowchart LR
    T[Known real COG bytes] --> S[Loopback fixture]
    S --> H[Independent HTTP client]
    S --> G[GDAL vsicurl reader]
    H --> B[Status, headers and exact returned bytes]
    G --> P[Every pixel, overview and mask]
    F[Intentional response faults] --> S
    B --> R[Retained observations and request trace]
    P --> R
    R --> L[PARTIAL acceptance; later review remains]
```

## What runs

[The probe](http_probe.py) reuses the unchanged synthetic TIFF builder. It
retains the valid COG and a same-length copy with one changed interior pixel.
Both files are below 2 MiB. The server holds immutable bytes in memory and
accepts only exact fixture paths; it never maps a request path to the filesystem.

The listener binds `127.0.0.1` on an operating-system-selected port and closes
when the probe finishes, including when its caller fails. Requests have finite
timeouts. The fixture caps its trace at 256 requests and 32 MiB of response
bodies. These bounds make the experiment reviewable; the standard-library
HTTP server is not a deployable KFM serving implementation.

The [native workflow](../../../.github/workflows/cog-http-probe.yml) uses the
existing immutable GDAL 3.13.2 image. The container has no external network,
read-only source files and bounded memory, process count and temporary storage.
HTTP traffic stays on the container's loopback interface. Generated outputs
live outside the checkout, and CI requires empty Git status.

## Checks and deliberate failures

The independent HTTP client checks actual responses against separately
constructed expected bytes and header values. It does not reuse the server's
range parser. Every one of the 21 parser-derived TIFF tile extents is requested,
along with the header, suffix, open-ended and end-clamped ranges.

| Case | Expected observation |
|---|---|
| Full GET and HEAD | Correct length, media type, strong ETag and immutable cache declaration; HEAD has no body |
| Single range, suffix and open end | HTTP 206, exact Content-Range and exact source slice |
| Stale or weak If-Range | Full HTTP 200 response, preserving conditional-range semantics |
| Matching strong or weak If-None-Match | HTTP 304 without an entity body or Content-Range |
| Unsatisfiable or malformed byte range | The fixture returns 416 and the actual representation length |
| Unknown range unit | Range is ignored and the full representation is returned |
| CORS and preflight | The declared test origin, methods and headers are returned; Vary includes Origin even when a request has no Origin |
| Unapproved path/origin/method | Empty denial response with no redirect |
| Wrong range total, media type, ETag or missing CORS | A distinct header finding; bytes alone cannot make the response pass |
| Changed bytes under the original ETag | Exact-byte mismatch; the unchanged ETag is not treated as integrity proof |
| Short body under the original Content-Length | Finite incomplete-body and byte-mismatch findings |
| Ignored range | Rejected by this partial-delivery profile, even though HTTP itself permits ignoring Range |
| Good request after faults | Correct response and original source bytes are preserved |

The fixture deliberately supports one byte range and rejects multiple ranges;
this is a bounded fixture choice, not a claim that every conforming server must
reject them. Its conditional tests cover the supplied entity-tag forms, not
the entire HTTP conditional grammar or date-based validators.

[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html#section-14.2) defines the
Range and conditional semantics used here. A stale If-Range tag produces a
full response, and a matching If-None-Match takes precedence over Range.
These are positive controls rather than transport failures.

## Actual GDAL reads

GDAL opens the fixture through
[`/vsicurl/`](https://gdal.org/en/stable/user/virtual_file_systems.html#vsicurl-http-https-ftp-files-random-access).
The probe requires actual partial GETs in the server trace and compares every
full-resolution, overview and mask value with the known raster. It reads the
good raster, then the changed-pixel raster, then the good raster again after
clearing GDAL's curl cache. The changed pixel must fail sample parity while
the overviews and masks retain their separate results.

This checks one GDAL engine family. The ordinary HTTP client is independent of
GDAL's HTTP reader; it is not another raster engine or a browser CORS test.
Request segmentation and Python/GDAL versions are recorded as observations,
without claiming identical transfers across versions.

## Run, retain and recover

With GDAL bindings and permission to bind loopback sockets:

```sh
python3 tools/experiments/cog/http_probe.py --output /tmp/new-cog-http-probe
python3 -m unittest discover -s tests/release -p test_cog_http_probe.py -v
```

Use a new or empty output directory. Add `--require-version 3.13.2` in the
pinned native environment. The [tests](../../../tests/release/test_cog_http_probe.py)
exercise real socket exchanges; ten protocol/packet tests run without GDAL,
while four raster tests explicitly require it. The dedicated workflow runs
the complete native probe before the tests, so dependency skips cannot stand
in for native success.

CI retains both TIFFs, the report, actual request/response summaries, image
identity and clean-checkout status as a 14-day artifact and a bounded compressed
log packet. Packet and per-file hashes bind the bytes; source hashes and the
checkout commit/tree bind the implementation. Volatile HTTP Date/Server
headers and the ephemeral port are omitted from the observation records.

Acceptance stays `PARTIAL`. No live endpoint, browser CORS enforcement, shared
cache invalidation, TLS, proxy/CDN behavior, date validators, production rights,
independent interoperability review or release is established. Preserve failed
responses and exact toolchains when investigating; do not replace them with a
passing status. Reverting the five companion files removes this experiment
without changing carrier defaults, the original native probe or production data.
