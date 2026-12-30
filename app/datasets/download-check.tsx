"use client";

import { useRef, useState } from "react";
import { checkDownload, type Reference } from "./check-download";
import styles from "./datasets.module.css";

export function DownloadCheck({ references }: { references: Reference[] }) {
  const latest = useRef(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof checkDownload>>>({ message: "", matches: [] });

  async function select(file?: File) {
    const request = ++latest.current;
    setResult({ message: file ? "Checking file…" : "", matches: [] });
    if (!file) return;
    const next = await checkDownload(file, references);
    if (request === latest.current) setResult(next);
  }

  return <details className={styles.check}>
    <summary>Check a downloaded file</summary>
    <p id="check-note">Choose an original CSV or GeoJSON to find its release, even if renamed. This check runs in your browser without uploading the file. A match confirms the listed bytes only.</p>
    <label>File to check
      <input type="file" aria-describedby="check-note" onChange={event => void select(event.currentTarget.files?.[0])} />
    </label>
    <div role="status" aria-atomic="true">
      {result.message}
      {result.matches.map(item => <a key={item.id + "/" + item.name} href={`/datasets?set=${item.id}`}>{item.name} · {item.release}</a>)}
    </div>
  </details>;
}
