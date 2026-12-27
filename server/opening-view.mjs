// A visitor who types the address or follows a link from another site gets the opening view at "/". Links inside the site,
// saved and shared map addresses, page data requests and anything that is not a browser page load get the full map, exactly
// as before. Browsers too old to say how they arrived get the map too.
export const OPENING_PATH = '/arrive';
export function opensHere(request) {
  const headers = request.headers;
  return request.method === 'GET' && request.url === '/' && headers['sec-fetch-dest'] === 'document' && !headers.rsc
    && ['none', 'cross-site', 'same-site'].includes(headers['sec-fetch-site']);
}
/** Same address, another page: a shared cache must keep the two answers apart. */
export function chooseOpening(request, response) {
  if (request.url !== '/') return;
  if (opensHere(request)) request.url = OPENING_PATH;
  const writeHead = response.writeHead;
  response.writeHead = function (statusCode, ...args) {
    const at = typeof args[0] === 'string' ? 1 : 0, given = args[at], ways = 'Sec-Fetch-Dest, Sec-Fetch-Site';
    if (given && typeof given === 'object' && !Array.isArray(given)) {
      const name = Object.keys(given).find(key => key.toLowerCase() === 'vary');
      args[at] = name ? { ...given, [name]: [given[name], ways].flat().join(', ') } : { ...given, Vary: ways };
    } else response.appendHeader('Vary', ways);
    return writeHead.call(this, statusCode, ...args);
  };
}
