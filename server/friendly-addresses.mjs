import PAGES from '../app/county-facts.generated.json' with { type: 'json' };
import { COMPARE_CHOICES } from '../app/compare/compare-address.mjs';
import { LIBRARY_PARTS } from '../app/data-library/library-address.mjs';
import { LAB_PARTS } from '../app/science/labs-address.mjs';

// Addresses people type or remember that aren't quite a page here: /map, /games, /counties/Johnson, /counties/johnson-county.
// Each goes to the right page with one redirect. A name that is still wrong after tidying gets the usual "not found" page,
// which has a search box. The redirects are temporary, so any of these words can become a page of its own later.
const COUNTIES = new Set(Object.values(PAGES.counties).map(county => county.slug));
const PLACES = {
  // One Compare page took over three tools. Everything an old address carries goes with it: a saved view, counties, years.
  ...Object.fromEntries(COMPARE_CHOICES.map(({ id, was }) => [was, `/compare?what=${id}`])),
  // One Labs page took over the two other lists of labs: a story window, a search, chosen sources.
  ...Object.fromEntries(LAB_PARTS.filter(({ was }) => was).map(({ id, was }) => [was, `/science?show=${id}`])),
  // The Data library took over two ways into the original records: a chosen collection, a study.
  ...Object.fromEntries(LIBRARY_PARTS.filter(({ was }) => was).map(({ id, was }) => [was, `/data-library?show=${id}`])),
  // The model's six topics took over the list of subjects, and the list of everything took over the map guides.
  '/topics': '/kansas', '/explore': '/all-pages#guides',
  '/map': '/kansas', '/arrive': '/kansas', '/expert': '/?map=expert', '/explorer': '/?map=expert', '/index': '/', '/index.html': '/', '/home': '/', '/welcome': '/?welcome=1',
  '/chat': '/?kfm-chat=1', '/ask': '/?kfm-chat=1', '/search': '/knowledge', '/menu': '/all-pages', '/sitemap': '/all-pages', '/pages': '/all-pages',
  '/county': '/counties', '/story': '/all-pages#stories', '/stories': '/all-pages#stories', '/history': '/all-pages#history', '/games': '/all-pages#games', '/game': '/all-pages#games',
  '/lab': '/science', '/data': '/datasets', '/dataset': '/datasets', '/help': '/about', '/contact': '/privacy',
};

/** Where a mistyped address should go, or null when it can be answered as it is. */
export function friendlyAddress(url) {
  const mark = url.indexOf('?'), raw = mark < 0 ? url : url.slice(0, mark), query = mark < 0 ? '' : url.slice(mark);
  let path;
  try { path = decodeURIComponent(raw); } catch { return null; }
  if (!/^\/[\p{L}\d][\p{L}\d/ _+.'-]*$/u.test(path) || path.includes('//') || /^\/(?:api|assets|_)/i.test(path)) return null;
  const tidy = path.toLowerCase().replace(/\/$/, '');
  let to = Object.hasOwn(PLACES, tidy) ? PLACES[tidy] : null;
  // The old map used to answer here, so an address that asks it for something still reaches it.
  if (query && (tidy === '/map' || tidy === '/explorer')) to = '/?';
  const county = /^\/(?:counties|county)\/([^/]+)$/.exec(tidy);
  if (county && !/\.[a-z]+$/.test(county[1])) to = `/counties/${county[1].replace(/[.']/g, '').trim().replace(/[ _+]+/g, '-').replace(/-(?:ks|kansas)$/, '').replace(/-(?:county|co)$/, '').replace(/-(?:ks|kansas)$/, '')}`;
  // Today in my county is the first part of each county page. Without a county it was the place to choose one.
  if (tidy === '/today') {
    const asked = new URLSearchParams(query), slug = asked.get('county'), known = COUNTIES.has(slug);
    if (known) asked.delete('county');
    return `${known ? `/counties/${slug}` : '/counties'}${known ? asked.size ? `?${asked}` : '' : query}${known ? '#county-today' : ''}`;
  }
  // Every page address here is lower case. Files keep their names.
  if (!to && path !== path.toLowerCase() && !path.includes('.')) to = encodeURI(tidy);
  if (!to || to === raw || to === raw.replace(/\/$/, '')) return null;
  if (!query) return to;
  const [address, hash = ''] = to.split('#');
  return `${address}${address.includes('?') ? (address.endsWith('?') ? '' : '&') + query.slice(1) : query}${hash && `#${hash}`}`;
}

/** Answers with the redirect and returns true, or leaves the request alone. */
export function sendToRightPage(request, response) {
  if (!['GET', 'HEAD'].includes(request.method)) return false;
  const to = friendlyAddress(request.url ?? '/');
  if (!to) return false;
  response.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
  response.end(); request.resume();
  return true;
}
