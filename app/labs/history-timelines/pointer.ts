import type { PointerEvent } from "react";

export type Hover = { id: string; x: number; y: number; left: boolean };

/** Where to put a tooltip for a mark inside an SVG; past the middle it opens to the left so it stays on screen. */
export function hoverAt(id: string, event: PointerEvent<SVGElement>): Hover {
  const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect(), x = event.clientX - bounds.left;
  return { id, x, y: event.clientY - bounds.top, left: x > bounds.width / 2 };
}
