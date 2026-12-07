import type { Metadata } from "next";
import SatelliteLibrary from "./satellite-library";

export const metadata: Metadata = {
  alternates: { canonical: "https://kansasfrontiermatrix.com/satellites" },
  title: "Satellite library · Kansas Frontier Matrix",
  description: "Explore dated satellite imagery, vegetation, water, heat, air and nighttime observations over Kansas, with provider legends and source limitations.",
};

export default function SatellitesPage() { return <SatelliteLibrary />; }
