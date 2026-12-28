import TerrainScience from './TerrainScience.jsx';

export const metadata = {
  title: 'Terrain and vegetation · Kansas Frontier Matrix',
  description: 'Inspect one Konza Prairie NEON tile, compare sampled ground, surface and independent canopy heights, and export source-linked descriptive analysis.',
  alternates: { canonical: 'https://kansasfrontiermatrix.com/labs/terrain' },
};

export default function TerrainSciencePage() { return <TerrainScience/>; }
