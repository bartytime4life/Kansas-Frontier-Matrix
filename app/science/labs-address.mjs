// The Labs page shows the best labs first. The three parts under "All labs" each have their own address,
// and two of them took over a page of their own. server/friendly-addresses.mjs sends those here with everything they carry.
export const LAB_PARTS = Object.freeze([
  { id: 'all', title: 'Every lab', about: 'Search by topic, place or year' },
  { id: 'charts', title: 'Charts and studies', about: 'Ready-made pictures of the record', was: '/labs' },
  { id: 'sources', title: 'Subjects and map sources', about: 'What the records can tell you', was: '/research' },
]);

// Values an address may carry without naming its part, from before the parts had names.
const KEYS = { charts: ['story', 'find', 'field', 'records'], sources: ['compare', 'domain', 'kind'], all: ['q', 'topic', 'year', 'context', 'place'] };
// Sections other pages link to by name.
const SECTIONS = { all: ['find-a-lab', 'data-coverage'], charts: ['research-labs'], sources: ['research-pathways', 'source-catalog', 'comparison', 'investigations', 'science', 'frontier'] };

/** The part an address asks for, or null for the front of the page. `params` is a URLSearchParams. */
export function labsPart(params) {
  const named = LAB_PARTS.find(part => part.id === params.get('show'));
  return named ?? LAB_PARTS.find(part => part.id === Object.keys(KEYS).find(id => KEYS[id].some(key => params.has(key)))) ?? null;
}

/** The part that holds a section, for an address like /science#data-coverage. */
export const partOfSection = hash => LAB_PARTS.find(part => SECTIONS[part.id].includes(hash.replace(/^#/, ''))) ?? null;

/** An older address, as the Labs page writes it. Saved reports keep the older one. */
export function labsAddress(address) {
  const [rest, hash = ''] = address.split('#'), [path, query = ''] = rest.split('?'), part = LAB_PARTS.find(item => item.was === path);
  return part ? `/science?show=${part.id}${query && `&${query}`}${hash && `#${hash}`}` : address;
}
