/**
 * @typedef {{ value: number | null, valid: number, expected: number }} CoveredValue
 * @param {{ selected: CoveredValue, comparison: CoveredValue }} pair
 * @param {string} unit
 * @returns {{ value: number | null, unit: string, coverage: 'complete' | 'partial' | 'missing' | 'invalid' }}
 */
export function comparisonChange({ selected, comparison }, unit) {
  const unavailable = { value: null, unit: unit === '%' ? 'percentage points' : unit };
  if (!Number.isFinite(selected.value) || !Number.isFinite(comparison.value)) {
    return { ...unavailable, coverage: 'missing' };
  }
  if (![selected, comparison].every(point => Number.isSafeInteger(point.expected) && point.expected > 0 &&
      Number.isSafeInteger(point.valid) && point.valid >= 0 && point.valid <= point.expected)) {
    return { ...unavailable, coverage: 'invalid' };
  }
  if (selected.valid !== selected.expected || comparison.valid !== comparison.expected) {
    return { ...unavailable, coverage: 'partial' };
  }
  const value = selected.value - comparison.value;
  if (!Number.isFinite(value)) return { ...unavailable, coverage: 'invalid' };
  return { value: value === 0 ? 0 : value, unit: unavailable.unit, coverage: 'complete' };
}
