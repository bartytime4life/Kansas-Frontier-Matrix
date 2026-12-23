"use client";

import { useCallback, useEffect, useState } from "react";

/** One feed's state. `failed` means the latest try failed; `data` may still hold an earlier answer, with its own time. */
export type FeedState<T> = Readonly<{ data: T | null; failed: boolean; loading: boolean; retry: () => void }>;
type Held<T> = { url: string; data: T | null; failed: boolean };

/** Reads a JSON route, checks it, and reads it again every `refreshMs` while the page is in view. */
export function useFeed<T>(url: string | null, accept: (value: unknown) => value is T, refreshMs = 0): FeedState<T> {
  const [held, setHeld] = useState<Held<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let last = 0, busy = false;
    const read = async () => {
      if (busy) return;
      busy = true; last = Date.now();
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const value: unknown = await response.json();
        if (!accept(value)) throw new Error("Unexpected answer");
        setHeld({ url, data: value, failed: false });
      } catch {
        if (!controller.signal.aborted) setHeld(previous => ({ url, data: previous?.url === url ? previous.data : null, failed: true }));
      } finally { busy = false; }
    };
    void read();
    const due = () => { if (refreshMs && document.visibilityState === "visible" && Date.now() - last >= refreshMs) void read(); };
    const timer = refreshMs ? setInterval(due, Math.min(refreshMs, 60_000)) : undefined;
    document.addEventListener("visibilitychange", due);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", due); };
  }, [url, accept, refreshMs, attempt]);
  const retry = useCallback(() => { setHeld(null); setAttempt(count => count + 1); }, []);
  const current = held && held.url === url ? held : null;
  return { data: current?.data ?? null, failed: current?.failed ?? false, loading: Boolean(url) && !current, retry };
}
