"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const retry = () => { if (reset) reset(); else window.location.reload(); };
  return <html lang="en"><body style={{ margin: 0, background: "#101923", color: "#e6edf5", fontFamily: "Inter, system-ui, sans-serif" }}>
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
      <section role="alert" style={{ maxWidth: 620, border: "1px solid #344151", borderRadius: 12, padding: 28, background: "#172330" }}>
        <h1>The site could not finish loading</h1>
        <p style={{ color: "#c8d4df", lineHeight: 1.6 }}>Something went wrong in your browser. Nothing you saved is lost.</p>
        <button type="button" onClick={retry} style={{ border: 0, borderRadius: 10, minHeight: 44, padding: "11px 16px", background: "#e5c887", color: "#101923", fontWeight: 800 }}>Try again</button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- The root layout failed, so a full document load is the reliable exit. */}
        <a href="/kansas" style={{ marginLeft: 14, color: "#e5c887", fontWeight: 800 }}>Go to the map</a>
      </section>
    </main>
  </body></html>;
}
