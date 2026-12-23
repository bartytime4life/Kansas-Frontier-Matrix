import type { Metadata } from "next";
import { KansasKnowledge } from "./knowledge-search";

const title = "Knowledge search · Kansas Frontier Matrix", url = "https://kansasfrontiermatrix.com/knowledge";
const description = "Search Kansas counties, towns, rivers, watersheds, storms and disaster declarations across the public datasets approved for this site.";
export const metadata: Metadata = { title, description, alternates: { canonical: url }, openGraph: { title, description, url } };

export default function KnowledgePage() { return <KansasKnowledge />; }
