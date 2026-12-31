// Drought has the same colors in every lab, and the darkest still shows on a dark page.
export const DROUGHT = [
  { name: 'Moderate', color: '#f6d98f' }, { name: 'Severe', color: '#f0a444' }, { name: 'Extreme', color: '#e2672f' }, { name: 'Exceptional', color: '#c93546' },
];
/** @param {readonly number[]} worse Shares of the land at each level or worse, from moderate to exceptional. */
export const droughtStack = worse => worse.map((share, i) => /** @type {[number, number, string]} */ ([worse[i + 1] ?? 0, share, DROUGHT[i].color]));
