import { createHash } from "node:crypto";

// Loopback fixture server only. Deliberately support one explicit byte range.
export function archiveResponse(bytes, range) {
  const digest = value => createHash("sha256").update(value).digest("hex");
  const sha256 = digest(bytes);
  const etag = `"${sha256}"`;
  const headers = { "Accept-Ranges": "bytes", "Content-Type": "application/octet-stream", ETag: etag };
  let start = 0, end = bytes.length - 1, status = 200;
  if (range !== undefined) {
    const match = /^bytes=(\d+)-(\d+)$/.exec(range);
    start = match ? Number(match[1]) : NaN;
    end = match ? Number(match[2]) : NaN;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= bytes.length) {
      return { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.length}`, "Content-Length": 0 },
        body: Buffer.alloc(0), observation: { requestRange: range, archiveSha256: sha256, etag, bytes: 0 } };
    }
    end = Math.min(end, bytes.length - 1);
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${bytes.length}`;
  }
  const body = bytes.subarray(start, end + 1);
  headers["Content-Length"] = body.length;
  return { status, headers, body, observation: { requestRange: range ?? null,
    archiveSha256: sha256, etag, start, end, bytes: body.length, sha256: digest(body) } };
}
