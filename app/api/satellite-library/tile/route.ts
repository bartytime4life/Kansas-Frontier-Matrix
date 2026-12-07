import { NextResponse } from "next/server";
import { satelliteError, satelliteTile, satelliteTileRequest } from "../../../satellite-library-server";

export async function GET(request: Request) {
  try {
    const parsed = satelliteTileRequest(request.url);
    const tile = await satelliteTile(parsed);
    return new Response(tile.bytes, { headers: { "Content-Type": `image/${parsed.layer.format}`, "Cache-Control": "public, max-age=300, s-maxage=3600",
      "X-Satellite-Time": tile.actualTime, "X-Satellite-Layer": tile.actualLayer, "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const failure = satelliteError(error);
    return NextResponse.json({ message: failure.message }, { status: failure.status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
}
