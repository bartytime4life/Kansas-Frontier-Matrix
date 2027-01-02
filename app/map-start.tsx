import type { TopicId } from "./layer-workspaces";

/** A few good first maps, each opened with one tap. */
export const STARTING_MAPS = [
  { topic: "weather", name: "Weather now" },
  { topic: "water", name: "Rivers" },
  { topic: "drought", name: "Drought" },
  { topic: "people", name: "People" },
  { topic: "transport", name: "Roads and rail" },
  { topic: "history", name: "Old roads, 1918" },
] as const satisfies readonly { topic: TopicId | "drought"; name: string }[];

/** The row above the opening map. On a phone it makes room for the search box too, and steps aside once a map is chosen. */
export function MapStart({ fresh, drought = false, onChoose }: { fresh: boolean; drought?: boolean; onChoose: (topic: TopicId | "drought") => void }) {
  return <nav className="map-start" data-fresh={fresh} aria-label="Maps to start with">
    <span>Start with</span>
    {STARTING_MAPS.map(map => <button type="button" key={map.topic} aria-pressed={map.topic === "drought" ? drought : undefined} onClick={() => onChoose(map.topic)}>{map.name}</button>)}
  </nav>;
}
