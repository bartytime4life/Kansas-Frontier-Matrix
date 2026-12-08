import { NextResponse } from "next/server";
import { satelliteAvailability, satelliteAvailabilityRequest, satelliteError } from "../../../satellite-library-server";

export async function GET(request: Request) {
  try {
    const { layer, refresh } = satelliteAvailabilityRequest(request.url);
    return NextResponse.json(await satelliteAvailability(layer, refresh), { headers: { "Cache-Control": refresh ? "no-store" : "public, max-age=60, s-maxage=300", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const failure = satelliteError(error);
    return NextResponse.json({ message: failure.message }, { status: failure.status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
}
