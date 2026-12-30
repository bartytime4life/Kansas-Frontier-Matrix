// The Data library holds three ways into the original records. Two of them had a page of their own.
// server/friendly-addresses.mjs sends those here with everything they carry. Saved reports and lab files keep the older
// addresses inside them, so recordRoute() and labUrl() still write those; libraryAddress() turns one into a link.
export const LIBRARY_PARTS = Object.freeze([
  { id: 'collections', title: 'Collections', about: 'Find one, read it, or search old newspapers' },
  { id: 'close', title: 'One collection up close', about: 'What it holds and what is missing', was: '/data-lab' },
  { id: 'outside', title: 'Other archives', about: 'Records read from their own source', was: '/labs/source-records' },
]);

export const libraryPart = params => LIBRARY_PARTS.find(part => part.id === params.get('show')) ?? LIBRARY_PARTS[0];

/** An older address, as the Data library writes it. Any other address stays as it is. */
export function libraryAddress(address) {
  const [rest, hash = ''] = address.split('#'), [path, query = ''] = rest.split('?'), part = LIBRARY_PARTS.find(item => item.was === path);
  return part ? `/data-library?show=${part.id}${query && `&${query}`}${hash && `#${hash}`}` : address;
}
