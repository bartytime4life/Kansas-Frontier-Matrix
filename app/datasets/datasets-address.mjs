// Where the Data page's older addresses go. The page used to be one long list with a place for each dataset and subject.
const SUBJECTS = { people: 'people', money: 'people', water: 'water', weather: 'weather', farms: 'farms' };
/** The address for an older `#` part, or null when it isn't one. Some links named a dataset with "county-" in front. */
export function datasetsAddress(hash) {
  const part = hash.replace(/^#/, ''), set = /^dataset-(?:county-)?([a-z]+)$/.exec(part)?.[1];
  return set ? `/datasets?set=${set}` : Object.hasOwn(SUBJECTS, part) ? `/datasets?topic=${SUBJECTS[part]}` : null;
}
