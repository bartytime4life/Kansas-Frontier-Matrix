import { STORIES } from '../living-welcome/stories/registry.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../labs/public-snapshots.mjs';
import { familyForStory,recordMode,recordRoute,RECORD_SUPPORTING_TOOLS } from '../labs/record-catalog.mjs';
import { archiveStudy } from '../labs/source-studies.mjs';
import { atlasCoverage } from '../labs/atlas-model.mjs';

// The supporting investigations use their existing named card entries rather
// than parallel positional definitions. Preserve the exact applied-view URL,
// even when a visitor selects a different generic starting year in Science.
const supportingMetadata = {
  'treaty-map': {topic:'Frontier & settlement',question:'Which nations and which parts of Kansas were named in each treaty, law or order?',source:'USDA Forest Service · Royce compilation'},
  'county-family-tree': {topic:'Frontier & settlement',question:'Which older counties was each Kansas county created from, and how much land did each give?',source:'Newberry Atlas of Historical County Boundaries'},
  'oil-gas-map': {topic:'Living record',question:'Which counties produced Kansas oil and natural gas each year?',source:'Kansas Geological Survey · Kansas Statistical Abstract'},
  'congress-timeline': {topic:'People',question:'Who held each Kansas seat in Congress, and when?',source:'unitedstates · congress-legislators'},
  'paper-towns': {topic:'Frontier & settlement',question:'Which Kansas towns were planned or legally cancelled and have no later population count?',source:'Kansas State Historical Society Collections, vol. XII'},
  'post-offices': {topic:'Frontier & settlement',question:'When did Kansas have the most post offices, and where did they open and close?',source:'Blevins and Helbock · US Post Offices'},
  'where-from-1875': {topic:'People',question:'Which states and countries had people in each Kansas county come from by 1875, and where were they born in 1880?',source:'Kansas State Board of Agriculture · 1875 state census; U.S. Census Office · 1880 census'},
  'flint-hills-fires': {topic:'Living record',question:'Which parts of the Kansas Flint Hills burned each spring, and how often does the same ground burn?',source:'USGS and USDA Forest Service · Prairie Fire Assessment'},
  'pollen-core': {topic:'Deep time',question:'Inspect measured pollen composition against sediment depth and the archived dating controls, preserving the sediment break.',coverage:'100 Cheyenne Bottoms levels · six reported radiocarbon controls · retained historical archive',source:'NOAA NCEI · North American Pollen Database'},
  'weather-twin': {topic:'Weather & climate',question:'Which past year had weather most like this one, in Kansas or one of its nine climate regions?',source:'NOAA NCEI · nClimDiv'},
  'weather-runs': {topic:'Weather & climate',question:'Compare confirmed consecutive hot, freezing or wet observation days for a selected weather window.',source:'NOAA GHCN-Daily'},
  'corn-gdd': {topic:'Weather & climate',question:'Inspect accumulated corn growing degree days and the paired-temperature coverage of an applied growing window.',source:'NOAA GHCN-Daily'},
  'harvest-history': {topic:'Water & land',question:'How do reported harvested acres and yield account for a difference in grain production between two Kansas harvest years?',source:'USDA NASS · State Agriculture Overview'},
  'harvest-since-1866': {topic:'Water & land',question:'How did Kansas shift between corn, wheat, sorghum and soybeans since 1866?',source:'USDA NASS · Quick Stats'},
  'soil-station-pairs': {topic:'Water & land',question:'Compare paired daily soil moisture or temperature at the same measured depth and preserve the matched-date support.',source:'NOAA USCRN'},
};
const supportingEntries = Object.values(RECORD_SUPPORTING_TOOLS).flat().flatMap(tool=>{
  const meta=supportingMetadata[tool.id];
  return meta?[{id:'atlas-'+tool.id,label:tool.label,href:tool.href,kind:'Lab',coverage:tool.detail+(tool.id==='harvest-history'?' · four crops':''),keywords:tool.keywords,...meta}]:[];
});

const workspaces = [
  { id: 'atlas-county-coverage', label: 'County data coverage', href: '/labs/county-coverage', topic: 'Reports & workspaces',
    question: 'Which records are available for a county, and what dates do they cover?', coverage: '105 counties · selected captured public sources',
    source: 'U.S. Census, U.S. Drought Monitor and named public sources', keywords: 'county coverage availability gaps missing records census population acs drought dates vintage' },
  { id: 'atlas-county-observatory', label: 'Compare two places', href: '/compare?what=places', topic: 'Reports & workspaces',
    question: 'Account for population change, compare county histories and peers, or bring a private CSV.', coverage: 'Kansas counties · coverage differs by indicator',
    source: 'U.S. Census, transportation and air records', keywords: 'county population change components births deaths migration balance remainder history poverty income education csv bridges' },
  { id: 'atlas-signals', label: 'Compare two records', href: '/compare?what=records', topic: 'Reports & workspaces',
    question: 'Compare annual signals and inspect the dates they share.', coverage: 'Kansas annual series · years vary by source',
    source: 'NOAA, USGS, EIA and other named sources', keywords: 'time series climate river flow water energy tornado correlation trend' },
  { id: 'atlas-notebook', label: 'Research notebook', href: '/labs/notebook', topic: 'Reports & workspaces',
    question: 'Open, organize, or export investigations saved on this device.', coverage: 'Browser-local saved investigations',
    source: 'Your saved KFM views and notes', keywords: 'saved notes report export reproducible workspace' },
  { id: 'atlas-reports', label: 'Research Report Studio', href: '/labs/reports', topic: 'Reports & workspaces', question: 'Compose a free personal research draft with figures, captured records and citations.', coverage: 'Browser-local report drafts · source-specific sections', source: 'Retained public snapshots, archive and provider context, and your own writing', keywords: 'report create draft download HTML markdown evidence source notes' },
  { id: 'atlas-literature', label: 'Research literature', href: '/labs/source-records?study=research-literature', topic: 'Reports & workspaces', question: 'Find source-linked reading leads for five Kansas environmental science questions.', coverage: 'Separate publication indexes · five dated retained reading lists · current checks on open', source: 'Europe PMC · Crossref', keywords: 'science papers publication citations PubMed DOI Crossref life science prairie ecology water nitrate soils fossils' },
  { id:'atlas-fossil-periods',label:'Fossil Period Explorer',href:'/labs/source-records?study=fossil-period',topic:'Deep time',
    question:'Compare Kansas collection age intervals across four fixed periods; inspect original reported age bounds.',
    coverage:'Four retained first-page selections · current source checked on open',source:'Paleobiology Database',
    keywords:'geological periods fossil collections Carboniferous Permian Cretaceous Quaternary age ranges' },
  { id:'atlas-radiocarbon',label:'Radiocarbon metadata',href:'/labs/source-records?study=ice-age-radiocarbon',topic:'Deep time',
    question:'Read dated material classes and reported ages with their stated uncertainties.',coverage:'Retained public archive selection · read more on open',source:'p3k14c',
    keywords:'paleoecology prairie radiocarbon chronology dating uncertainty' },
  ...supportingEntries,
  { id:'atlas-congress-terms',label:'Congressional terms',href:'/labs/source-records?study=congress-terms',topic:'People',
    question:'Inspect recorded Kansas public-service terms by chamber and decade.',coverage:'Retained archive selection · paged source reads',source:'unitedstates Congress legislators',
    keywords:'public office legislature congress senate house terms' },
  { id: 'atlas-grain', label: 'Grain markets & freight', href: '/science/wheat-trade', topic: 'Water & land',
    question: 'Compare crop delivery costs and trace changes in freight and trade.', coverage: 'Kansas bids and selected historical transport cases',
    source: 'USDA AMS and named transportation sources', keywords: 'agriculture farming wheat corn sorghum market rail export supply chain' },
  { id: 'atlas-farm-season', label: 'Farm season planner', href: '/farm-season', topic: 'Water & land',
    question: 'Estimate irrigation electricity and forage balance, then check seasonal water, pasture and weather references.', coverage: 'User-entered farm scenarios · references retain their own dates and coverage',
    source: 'Your assumptions, with named KGS, USDA and NOAA references', keywords: 'farm season planting grazing pumping forage irrigation electricity pasture crop frost calendar' },
].map(entry => ({ ...entry, kind: entry.kind||'Workspace' }));

export function atlasScienceDirectory(native) {
  const entries = [...native, ...workspaces];
  const listed = new Set(entries.map(entry => entry.href));
  for (const story of STORIES) {
    const snapshot = Object.hasOwn(PUBLIC_LAB_SNAPSHOTS, story.id) ? PUBLIC_LAB_SNAPSHOTS[story.id] : null;
    const mode=recordMode(story);
    if (mode === 'unavailable') continue;
    const href = recordRoute(story);
    const spec=archiveStudy(story.id);
    if (listed.has(href)) continue;
    listed.add(href);
    entries.push({
      id: 'atlas-' + story.id, label: story.title, href, topic: familyForStory(story.id)?.group||story.group,
      question: spec?.question||story.summary,
      coverage: [atlasCoverage(snapshot), snapshot?.records ? snapshot.records.toLocaleString('en-US') + ' bundled source records' : null]
        .filter(Boolean).join(' · ') || (mode==='archive'?'Public archive connection · paged records':mode==='provider'?'Bounded provider lookup · availability checked on open':'Scope and dates in the lab'),
      source: story.sources.join(', '),
      keywords: [story.kicker, story.try, story.limit, story.keywords].filter(Boolean).join(' '),
      kind: 'Lab',
    });
  }
  return entries;
}
