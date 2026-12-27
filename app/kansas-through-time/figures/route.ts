import { kansasThroughTime } from "../../kansas-through-time";
import { splitFigures } from "../later";

let body: string | undefined;

/** The released figures the first screen does not need, fetched by /kansas-through-time after its picture is up. */
export function GET() {
  body ??= JSON.stringify(splitFigures(kansasThroughTime()).later);
  return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
