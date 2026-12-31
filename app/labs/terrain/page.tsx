import ground from '../../../public/data/terrain/kansas-ground-overview-v1.json';
import { groundLine } from './ground-line.mjs';
import TerrainScience from './TerrainScience.jsx';

export const metadata = {
  title: 'Terrain and vegetation · Kansas Frontier Matrix',
  description: 'How the ground falls from west to east across Kansas, and the ground and plants of one square kilometer of the Konza Prairie.',
  alternates: { canonical: 'https://kansasfrontiermatrix.com/labs/terrain' },
};

export default function TerrainSciencePage() { return <TerrainScience ground={groundLine(ground.grid)}/>; }
