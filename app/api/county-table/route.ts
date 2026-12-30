// One county's rows of a released table, as a file. The lines are the released ones, unchanged.
import { TABLE_VIEWS } from "../../data-tables";
import { countyCsv } from "../../table-rows";

export function GET(request: Request) {
  const asked = new URL(request.url).searchParams, set = asked.get("set"), file = asked.get("file"), slug = asked.get("county") ?? "";
  const view = TABLE_VIEWS.find(item => item.set === set && item.file === file), text = view ? countyCsv(view, slug) : null;
  if (!view || text === null) return Response.json({ error: "There is no such table for a county." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(text, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${slug}_${view.file}.csv"`, "Cache-Control": "public, max-age=3600, no-transform", "X-Content-Type-Options": "nosniff" } });
}
