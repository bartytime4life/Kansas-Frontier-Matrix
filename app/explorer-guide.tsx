"use client";

import LivingWelcome from "./living-welcome/welcome.jsx";

// One welcome surface. Its WebGL engine still loads separately after paint.
// It opens from the "?" button, or from an address that asks for it.

export type ExplorerGuideAction = "layers" | "time" | "underground" | "qwen";

export function ExplorerGuide({ open, ...props }: Readonly<{
  open: boolean;
  motionEnabled?: boolean;
  satelliteProduct?: import("./noaa-satellite").NoaaSatelliteProduct;
  onSatelliteProductChange?: (product: import("./noaa-satellite").NoaaSatelliteProduct) => void;
  onMotionChange?: (enabled: boolean) => void;
  onSearch: (query: string) => void;
  onTopic: (topic: import("./layer-workspaces").LayerWorkspace) => void;
  /** Open the category's own map look (basemap, scene, camera and starter layers). */
  initialTopics?: readonly import("./layer-workspaces").TopicId[];
  onMaps?: (topics: readonly import("./layer-workspaces").TopicId[]) => void;
  onMap?: (topic: import("./layer-workspaces").TopicId) => void;
  onClose: () => void;
  onAction: (action: ExplorerGuideAction) => void;
  onMore?: () => void;
  /** Reveal full provider attribution through the visible welcome controls. */
  onSources?: () => void;
}>) {
  return open ? <LivingWelcome {...props} onMap={props.onMap} onMore={props.onMore} onMotionChange={props.onMotionChange} /> : null;
}
