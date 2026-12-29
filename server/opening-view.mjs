// A bare "/" is answered with the model (app/kansas/page.tsx). Anything after the question mark, such as a saved or shared
// view of the older map, or the "Expert map" link itself, still gets that map (app/page.tsx), exactly as before. So does the
// framework's own request for page data, which is never a visitor asking for a page.
export const OPENING_PATH = '/kansas';
export const opensHere = request => ['GET', 'HEAD'].includes(request.method) && request.url === '/' && !request.headers.rsc;
/** Same address, two kinds of answer: a shared cache must keep page data and pages apart. */
export function chooseOpening(request, response) {
  if (request.url !== '/') return;
  if (opensHere(request)) request.url = OPENING_PATH;
  const writeHead = response.writeHead;
  response.writeHead = function (statusCode, ...args) {
    const at = typeof args[0] === 'string' ? 1 : 0, given = args[at], ways = 'RSC';
    if (given && typeof given === 'object' && !Array.isArray(given)) {
      const name = Object.keys(given).find(key => key.toLowerCase() === 'vary');
      args[at] = name ? { ...given, [name]: [given[name], ways].flat().join(', ') } : { ...given, Vary: ways };
    } else response.appendHeader('Vary', ways);
    return writeHead.call(this, statusCode, ...args);
  };
}
