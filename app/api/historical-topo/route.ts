import { parseTopoSearch } from "../../historical-topo";
import { searchTopoSheets, TOPO_CATALOG_SOURCE } from "../../historical-topo-catalog";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  let search;
  try { search = parseTopoSearch(request.url); }
  catch { return Response.json({ state: "error", message: "Choose a valid U.S. map center and filters." }, { status: 400, headers: { "Cache-Control": "no-store" } }); }
  return Response.json({ state: "available", ...searchTopoSheets(search), query: search, catalogDate: TOPO_CATALOG_SOURCE.updated, source: TOPO_CATALOG_SOURCE.url, role: "EXTERNAL_CONTEXT_ONLY",
    note: "Catalog footprints and sheet editions only. A map publication year does not date every feature. No scanned raster is displayed here." },
  { headers: { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } });
}
