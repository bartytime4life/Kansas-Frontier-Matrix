// Columns built from one dot for each record, on an ordinary scale that starts at zero. The dots are as large as they can be
// while the tallest column still fits, and every column in a picture uses the same size.
/** @param {number} most @param {number} wide @param {number} high */
export function dotShape(most, wide, high, largest = 15) {
  let best = { across: 1, size: 0 };
  for (let across = 1; across <= 400; across++) {
    const size = Math.min(largest, wide / across, high / Math.max(1, Math.ceil(most / across)));
    if (size > best.size + 1e-9) best = { across, size };
  }
  return best;
}
