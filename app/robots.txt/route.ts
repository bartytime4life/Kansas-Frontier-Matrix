import { trapEntrance } from "../../server/trap-trail.mjs";
import { ROBOTS_TEXT } from "../crawler-discovery";

const headers = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "public, max-age=3600",
  "X-Content-Type-Options": "nosniff",
};

// The trap's first address is closed to search engines in every group. There is none until the owner sets one (docs/trap-trail.md).
export function GET() {
  const entrance = trapEntrance();
  return new Response(entrance ? ROBOTS_TEXT.replaceAll("Disallow: /api/\n", `Disallow: /api/\nDisallow: ${entrance}\n`) : ROBOTS_TEXT, { headers });
}

export function HEAD() {
  return new Response(null, { headers });
}
