// The three choices on the Compare page, and the older addresses each one took over.
// server/friendly-addresses.mjs sends those addresses here with everything they carry: county, preset, view, saved entry, years.
export const COMPARE_CHOICES = Object.freeze([
  { id: 'places', title: 'Two places', about: 'Any two counties', was: '/labs/observatory' },
  { id: 'years', title: 'Two years', about: 'Weather and air in one area', was: '/science/compare' },
  { id: 'records', title: 'Two records', about: 'Do they rise and fall together?', was: '/labs/signals' },
]);

/** The choice an address asks for. Two places when it asks for none. */
export const compareChoice = what => COMPARE_CHOICES.find(choice => choice.id === what) ?? COMPARE_CHOICES[0];

/** An older address, as the Compare page writes it. Saved work keeps the older one; the address bar shows this one. */
export function compareAddress(address) {
  const [path, query = ''] = address.split('?'), choice = COMPARE_CHOICES.find(item => item.was === path);
  return choice ? `/compare?what=${choice.id}${query ? `&${query}` : ''}` : address;
}
