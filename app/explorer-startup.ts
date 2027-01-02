import { restoreTopic } from "./layer-workspaces";

/** The map opens as the map. Only an address like /?welcome=1 opens the welcome over it. */
export const asksForWelcome = (params: URLSearchParams): boolean => params.get("welcome") === "1";

/** An address that already names something to look at, which the welcome must not cover. */
export function hasExplorerDestination(params: URLSearchParams, addressParams = params): boolean {
  const camera = addressParams.get("c")?.split(",");
  return restoreTopic(params.get("topic")) !== "all"
    || params.get("topic") === "all"
    || params.get("mapui") === "open"
    || params.get("panel") === "layers"
    || params.get("layers") === "sources"
    || params.get("maptab") === "localAtlas"
    || params.get("layerView") === "imagery"
    || params.get("layerView") === "selected"
    || params.get("tm") === "comparison"
    || params.get("kfm-chat") === "1"
    // A shared camera in the address is intentional. The default camera saved
    // in every history entry must not silence welcome on a plain '/' reload.
    || (camera?.length === 2 && camera.every(value => value.trim() !== "" && Number.isFinite(Number(value))))
    || Boolean(params.get("f"));
}

/** Words in an address that say where a visitor came from, not what to show. */
const NOT_A_VIEW = /^(map|ref|fbclid|gclid|msclkid|utm_\w+)$/;

/**
 * A plain address, with nothing saved behind it, opens on this week's drought.
 * Any saved view, shared link or named destination opens exactly as it was left,
 * which is also how the drought map stays off once a visitor turns it off.
 */
export function opensOnDrought(params: URLSearchParams, savedLayers: readonly string[] | null): boolean {
  return savedLayers === null && [...params.keys()].every(key => NOT_A_VIEW.test(key));
}
