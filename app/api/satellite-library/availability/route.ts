import { NextResponse } from "next/server";
import { satelliteAvailability, satelliteError, satelliteLayerRequest } from "../../../satellite-library-server";

export async function GET(request: Request) {
  try {
    const layer = satelliteLayerRequest(request.url, ["layer"]);
    return NextResponse.json(await satelliteAvailability(layer), { headers: { "Cache-Control": "public, max-age=60, s-maxage=300", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const failure = satelliteError(error);
    return NextResponse.json({ message: failure.message }, { status: failure.status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
}
