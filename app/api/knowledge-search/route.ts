import { datasetSearchQuery, searchDatasets, type DatasetSearchQuery } from "../../dataset-search";

// Search over the approved datasets bundled with the site. The governed reader at /api/governed/v1/knowledge is
// unchanged: these entries are public dataset facts, not reviewed knowledge records, and chat does not read them.
const HEADERS = { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" };

export function GET(request: Request) {
  let query: DatasetSearchQuery;
  try { query = datasetSearchQuery(request.url); } catch {
    return Response.json({ outcome: "ERROR", code: "INPUT_INVALID", total: 0, offset: 0, results: [] }, { status: 400, headers: HEADERS });
  }
  const { total, results } = searchDatasets(query);
  return Response.json({ outcome: total ? "ANSWER" : "ABSTAIN", code: total ? "APPROVED_DATASETS" : "NO_MATCH", total, offset: query.offset, results }, { headers: HEADERS });
}
