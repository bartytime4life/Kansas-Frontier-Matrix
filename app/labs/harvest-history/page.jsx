import HarvestHistory from './harvest-history.jsx';

export const metadata = {
  title: 'Kansas harvest ledger | Kansas Frontier Matrix',
  description: 'Compare reported Kansas acreage, yield and production across 25 retained USDA NASS annual overviews from 2000–2025. Inspect the real values, account for a production difference and create a free research report.',
  alternates: { canonical: 'https://kansasfrontiermatrix.com/labs/harvest-history' },
};
export default function Page() { return <HarvestHistory />; }
