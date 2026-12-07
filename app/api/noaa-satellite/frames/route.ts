import { readBoundedJson, readBoundedText } from "../../../bounded-json";
import { NextResponse } from "next/server";
import { buildNoaaSatelliteManifest, buildNoaaVisibleManifest, NOAA_SATELLITE_MAX_FRAMES, NOAA_SATELLITE_PRODUCTS, isNoaaSatelliteProduct, noaaSatelliteProductLabel, type NoaaSatelliteProduct, NOAA_SATELLITE_VISIBLE_CAPABILITIES_URL } from "../../../noaa-satellite";

export const dynamic = "force-dynamic";

async function fetchProduct(product: NoaaSatelliteProduct) {
  const retrievedAt = new Date().toISOString();
  const url = new URL(`${NOAA_SATELLITE_PRODUCTS[product].serviceUrl}${product === "true-color" ? "" : "/query"}`);
  if (product !== "true-color") {
    url.searchParams.set("where", "start_time IS NOT NULL");
    url.searchParams.set("outFields", "objectid,name,start_time,end_time");
    url.searchParams.set("returnGeometry", "false");
    url.searchParams.set("orderByFields", "start_time DESC");
    url.searchParams.set("resultRecordCount", String(NOAA_SATELLITE_MAX_FRAMES + 1));
    url.searchParams.set("time", `${Date.parse(retrievedAt) - 24 * 60 * 60 * 1000},${Date.parse(retrievedAt)}`);
  }
  url.searchParams.set("f", "json");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url.toString(), { cache: "no-store", redirect: "manual", signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok || response.redirected || !response.headers.get("content-type")?.toLowerCase().includes("json")) throw new Error("NOAA satellite catalog was unavailable.");
    const data = await readBoundedJson(response, 1024 * 1024);
    return buildNoaaSatelliteManifest(data, retrievedAt, product);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchVisibleFallback() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(NOAA_SATELLITE_VISIBLE_CAPABILITIES_URL, { cache: "no-store", redirect: "manual", signal: controller.signal, headers: { Accept: "application/xml,text/xml;q=0.9", "User-Agent": "KansasFrontierMatrixExplorer/1.0 (https://kansas-frontier-matrix-explorer.blackbart-55.chatgpt.site)" } });
    if (!response.ok || response.redirected || !response.headers.get("content-type")?.toLowerCase().includes("xml")) throw new Error("NOAA visible capabilities were unavailable.");
    return buildNoaaVisibleManifest(await readBoundedText(response, 512 * 1024), new Date().toISOString());
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(request?: Request) {
  const requested = request ? new URL(request.url).searchParams.get("product") ?? "geocolor" : "geocolor";
  if (!isNoaaSatelliteProduct(requested)) return NextResponse.json({ state: "error", message: "Choose GeoColor, infrared, water vapor, or true color." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    try {
      const manifest = await fetchProduct(requested);
      return NextResponse.json(manifest, { headers: { "Cache-Control": "public, max-age=0, s-maxage=120", "X-Content-Type-Options": "nosniff" } });
    } catch (error) {
      if (requested !== "geocolor") throw error;
      const fallback = await fetchVisibleFallback();
      return NextResponse.json(fallback, { headers: { "Cache-Control": "public, max-age=0, s-maxage=120", "X-Content-Type-Options": "nosniff" } });
    }
  } catch {
    return NextResponse.json({ state: "error", message: `NOAA ${noaaSatelliteProductLabel(requested)} imagery is unavailable; no other product or undated image was substituted.` }, { status: 502, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  }
}
