import CountyCoverage from './CountyCoverage.jsx';
import droughtManifest from '../county-drought/snapshot-manifest.json';

export const metadata = {
  alternates: { canonical: 'https://kansasfrontiermatrix.com/labs/county-coverage' },
  title: 'County data coverage · Kansas Frontier Matrix',
  description: 'Check captured population, ACS, drought and monitored-air records across all 105 Kansas counties, with reporting periods and source dates.',
};

export default function CountyCoveragePage() {
  return <CountyCoverage droughtManifest={droughtManifest} />;
}
