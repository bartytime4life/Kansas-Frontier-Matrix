// One straight line across the middle of Kansas, from the ground heights the site keeps. Nothing between two points is guessed.
const RADIUS = 6378137, FEET = 3.28084, WEST = -102.045, EAST = -94.6;
const degrees = radians => radians * 180 / Math.PI;
/** Towns within ten miles of the line, by how far west they stand. */
export const LINE_TOWNS = Object.freeze([['Tribune', -101.7545], ['Ness City', -99.9047], ['Great Bend', -98.7995], ['McPherson', -97.6605], ['Emporia', -96.1929], ['Ottawa', -95.2628]]);

export function groundLine(grid, row = 48) {
  if (!Number.isInteger(grid?.width) || grid.ground?.length !== grid.width * grid.height) throw new Error('The ground heights are not complete.');
  const [left, , , top] = grid.bounds3857, [wide, high] = grid.cellSize3857;
  const latitude = degrees(2 * Math.atan(Math.exp((top - (row + 0.5) * high) / RADIUS)) - Math.PI / 2), mile = Math.cos(latitude * Math.PI / 180) * 69.17;
  const points = Array.from({ length: grid.width }, (_, column) => ({ longitude: degrees((left + (column + 0.5) * wide) / RADIUS), meters: grid.ground[row * grid.width + column] }))
    .filter(point => point.longitude > WEST && point.longitude < EAST)
    .map(({ longitude, meters }) => ({ longitude, miles: Math.round((longitude - WEST) * mile), feet: Number.isFinite(meters) ? Math.round(meters * FEET) : null }));
  const near = longitude => points.reduce((best, point, i) => Math.abs(point.longitude - longitude) < Math.abs(points[best].longitude - longitude) ? i : best, 0);
  return { latitude, long: Math.round((EAST - WEST) * mile), points: points.map(({ miles, feet }) => ({ miles, feet })), towns: LINE_TOWNS.map(([name, longitude]) => ({ i: near(longitude), text: name })) };
}
