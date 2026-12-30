import type { Metadata } from 'next';
import CuratedWorkspace from './workspace';
export const metadata: Metadata = { alternates: { canonical: "https://kansasfrontiermatrix.com/curated" }, title: 'Saved river readings and alerts · Kansas Frontier Matrix' };
export default function CuratedPage() { return <CuratedWorkspace />; }
