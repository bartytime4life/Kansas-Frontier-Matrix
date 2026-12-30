import CountyCoverage from './CountyCoverage.jsx';
import droughtManifest from '../county-drought/snapshot-manifest.json';

export const metadata = {
  alternates: { canonical: 'https://kansasfrontiermatrix.com/labs/county-coverage' },
  title: 'County data coverage · Kansas Frontier Matrix',
  description: 'See which of the 105 Kansas counties have population, survey, drought and air quality records, and for which years.',
};

export default function CountyCoveragePage() {
  return <CountyCoverage droughtManifest={droughtManifest} />;
}
