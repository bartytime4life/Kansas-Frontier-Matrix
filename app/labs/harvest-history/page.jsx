import HarvestHistory from './harvest-history.jsx';

export const metadata = {
  title: 'Harvest ledger · Kansas Frontier Matrix',
  description: 'See Kansas acres, yields and harvests for four crops from 2000 to 2025, and what made one year bigger than another.',
  alternates: { canonical: 'https://kansasfrontiermatrix.com/labs/harvest-history' },
};
export default function Page() { return <HarvestHistory />; }
