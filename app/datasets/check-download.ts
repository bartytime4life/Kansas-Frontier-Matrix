export type Reference = { id: string; name: string; release: string; bytes: number; sha256: string };

export async function checkDownload(file: File, references: Reference[]) {
  // Only buffer plausible releases. A filename alone is never evidence.
  const candidates = references.filter(item => item.bytes === file.size && /^[a-f0-9]{64}$/.test(item.sha256));
  if (!candidates.length) return { message: "No listed file has this size. Check the download and release version.", matches: [] };
  try {
    if (!globalThis.crypto?.subtle) throw new Error("Web Crypto unavailable");
    const digest = await globalThis.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const matches = candidates.filter(item => item.sha256 === hash);
    return {
      message: matches.length ? "Size and SHA-256 match. Review the source and terms before use."
        : "No checksum matches. This may be an edited file or a different release. Try a fresh download.",
      matches,
    };
  } catch {
    return { message: "Unable to check this file. Compare its SHA-256 manually with the checksum below.", matches: [] };
  }
}
