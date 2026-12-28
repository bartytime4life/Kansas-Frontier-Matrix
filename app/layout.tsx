import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "./crawler-discovery";
import { KeepPlace } from "./keep-place";
import { PersistentSelectMenus } from "./persistent-select-menus";
import SiteAssistant from "./site-assistant";
import SiteFooter from "./site-footer";
import { SiteHeader } from "./site-menu";
import { FooterSlot, SkipLink } from "./site-navigation";
import "./globals.css";
import "./map-layers.css";
import "./explorer-theme.css";
import "./scene-effects.css";
import "./look.css";

export async function generateMetadata(): Promise<Metadata> {
  // This separate GoDaddy composition uses its verified public domain. Keep the
  // preserved Sites identity snapshot unchanged; never derive identity from Host.
  const metadataBase = new URL(PUBLIC_SITE_ORIGIN);
  const socialImage = new URL("/og-guided.png", metadataBase).toString();

  return {
    title: "Map · Kansas Frontier Matrix",
    description: "Explore Kansas through a MapLibre vector-map-first Living Atlas, then use bounded evidence, time, reports, and AI context when needed.",
    metadataBase,
    openGraph: {
      title: "Kansas Frontier Matrix Explorer",
      description: "Start on a real MapLibre Kansas vector context, inspect place and time context, and ask the AI chat about bounded map context.",
      type: "website",
      url: PUBLIC_SITE_ORIGIN,
      images: [{ url: socialImage, width: 1731, height: 909, alt: "Kansas Frontier Matrix map and source context" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Kansas Frontier Matrix Explorer",
      description: "Start on a real MapLibre Kansas vector context, inspect place and time context, and ask the AI chat about bounded map context.",
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        {/* Not metadata.icons: metadataBase would make these absolute URLs on the
            canonical host, so every local or preview page load would fetch them
            from the hosted Site. Icons are served by this deployment. */}
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="shortcut icon" href="/favicon.ico" />
      </head>
      <body className="antialiased"><SkipLink /><SiteHeader />{children}<FooterSlot><SiteFooter /></FooterSlot><PersistentSelectMenus /><SiteAssistant /><KeepPlace /></body>
    </html>
  );
}
