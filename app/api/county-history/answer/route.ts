import { COUNTY_PAGES } from "../../../county-pages";
import { answerCountyQuestion } from "../../../county-history-answers";

// Fixed answers from Kansas county history v1. No model, no network, no storage: the answer is computed from the
// released table bundled with the site, and every ANSWER names the release and the checksum of its county file.
const HEADERS = { "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" };

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const fips = params.get("fips") ?? "", question = params.get("q") ?? "", rawYear = params.get("year");
  if (!/^20\d{3}$/.test(fips) || !/^[a-z]{1,20}$/.test(question) || rawYear !== null && !/^\d{4}$/.test(rawYear)) {
    return Response.json({ outcome: "ERROR", code: "INPUT_INVALID", question: null, answer: null, evidence: null }, { status: 400, headers: HEADERS });
  }
  const county = COUNTY_PAGES.find(page => page.fips === fips);
  return Response.json(answerCountyQuestion(fips, county?.name ?? `County ${fips}`, question, rawYear === null ? undefined : Number(rawYear)), { headers: HEADERS });
}
