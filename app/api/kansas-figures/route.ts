// One subject's yearly county figures for the model at /kansas, its older county lines, or its river gauges by county. The same released tables stand behind the county pages.
import { borders, figures, gaugeNames, historyStories } from "../../arrive/figures";

export function GET(request: Request) {
  const asked = new URL(request.url).searchParams, id = asked.get("id") ?? "", { tables, edition } = figures(), own = id === "borders" ? { eras: borders(), stories: historyStories() } : id === "gauges" ? { gauges: gaugeNames() } : Object.hasOwn(tables, id) ? tables[id] : null;
  if (!own) return Response.json({ error: "There is no such subject." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  // The address names the edition, so the answer under it can't change.
  const kept = asked.get("v") === edition ? "public, max-age=31536000, immutable, no-transform" : "public, max-age=0, must-revalidate, no-transform";
  return Response.json(own, { headers: { "Cache-Control": kept, "X-Content-Type-Options": "nosniff" } });
}
