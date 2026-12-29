/** A small line in a box of 100 by 24. Points stand at their own year, so ten years between two censuses take ten times
    the room of one year. It breaks at a year without a figure, and where years are left out of the record: at a step
    longer than the steps on both sides of it. */
export function sparkPath(line: readonly (number | null)[], at: readonly number[]): string {
  const known = line.filter((value): value is number => value !== null), low = Math.min(...known), high = Math.max(...known), first = at[0], span = Math.max(1, at.at(-1)! - first);
  const step = (i: number) => i > 0 && i < at.length ? at[i] - at[i - 1] : Infinity;
  let open = false, path = "";
  line.forEach((value, i) => {
    if (value === null) { open = false; return; }
    if (step(i) > step(i - 1) && step(i) > step(i + 1)) open = false;
    path += `${open ? "L" : "M"}${(((at[i] - first) / span) * 100).toFixed(1)} ${(high === low ? 12 : 22 - ((value - low) / (high - low)) * 20).toFixed(1)}`; open = true;
  });
  return path;
}
