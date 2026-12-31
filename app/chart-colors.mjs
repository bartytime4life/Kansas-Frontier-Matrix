// One color for one thing, in every chart on the site. docs/chart-style.md says how to use them.
// Never add a second color for a thing that is already here, and never tell two things apart by color alone.
export const THING = Object.freeze({
  wheat: '#f0bf4c', corn: '#2f9e6e', sorghum: '#e0604a', soybeans: '#b9a2ee',
  water: '#5bb7e6', heat: '#ff9a4d', cold: '#d9e4ff',
  oil: '#eba566', gas: '#6accbd', people: '#e58fb1',
  /** Anything without a color of its own: homes, jobs, farms, earthquakes. */
  plain: '#a9bccd',
  /** What a place is held against, such as all of Kansas. Always a broken line. */
  beside: '#8496a8',
});

/** Two places or two records side by side. Neither may borrow the color of a thing. */
export const FIRST = '#f1ede2', SECOND = '#a37bff';

/** The second to sixth broken line, so a line is known without its color. The first is whole. */
export const DASHES = Object.freeze([undefined, '7 4', '2 4', '11 4 2 4', '5 3', '1 5']);

/** Population change since 1980. The middle class covers little change in either direction. */
export const GROWTH_RAMP = Object.freeze(['#dfe8f0', '#9aacbd', '#5a6a79', '#383838', '#704058', '#bf7292', '#fad3e2']);

/** Little to much of one thing, on a map. Each runs from near the page's own dark to light, so it reads without color. */
export const RAMP = Object.freeze({
  people: ['#4a2c3b', '#704058', '#985873', '#bf7292', '#e58fb1', '#fad3e2'],
  wheat: ['#4a4229', '#735f2c', '#9c7c32', '#c69c3d', '#f0bf4c', '#ffe9ad'],
  corn: ['#1f3b30', '#234f3f', '#28674f', '#2f9e6e', '#63c79b', '#b9f0d5'],
  sorghum: ['#43262a', '#6b3029', '#963c30', '#bd4c3b', '#e0604a', '#f9c0b3'],
  soybeans: ['#39324f', '#544a78', '#7263a1', '#9582cb', '#b9a2ee', '#e5dcfc'],
  water: ['#1d3a50', '#23536f', '#2c7196', '#3f97c8', '#5bb7e6', '#c4e8fa'],
  heat: ['#46301f', '#6b4224', '#96572b', '#c97334', '#ff9a4d', '#ffd9b5'],
  shaken: ['#3a3350', '#54477c', '#7259ab', '#9470d8', '#b99bf0', '#e6d6ff'],
  plain: ['#2f3b48', '#48596a', '#64788c', '#8699ab', '#a9bccd', '#e3eaf1'],
});
