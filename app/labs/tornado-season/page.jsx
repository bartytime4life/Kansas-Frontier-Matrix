import { PUBLIC_SITE_ORIGIN } from '../../crawler-discovery';
import TornadoSeason from './TornadoSeason.jsx';
import { seasonSettings } from './season-model.mjs';

export const metadata = {
  title: 'Tornado season · Kansas Frontier Matrix',
  description: 'See when and where Kansas tornadoes started, by month and year, since 1950.',
  alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/labs/tornado-season` },
};

export default async function TornadoSeasonPage({ searchParams }) {
  return <TornadoSeason initial={seasonSettings(await searchParams)} publicOrigin={PUBLIC_SITE_ORIGIN}/>;
}
