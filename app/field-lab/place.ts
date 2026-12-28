// Whether a point on the county drawing is inside one county's outline, by the even-odd rule.
import { ringsOf, type Ring } from "../light-table-ground";

const kept = new Map<string, Ring[]>();
export function inside(path: string, x: number, y: number) {
  let rings = kept.get(path); if (!rings) kept.set(path, rings = ringsOf(path));
  let odd = false;
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[i], [bx, by] = ring[j]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd; }
  return odd;
}
