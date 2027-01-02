import type { Metadata } from "next";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { trapEntrance } from "../../server/trap-trail.mjs";
import "../about/about.css";

export const metadata: Metadata = {
  title: "Privacy and contact · Kansas Frontier Matrix",
  description: "Website privacy, external map services, public chat, device storage and contact for Kansas Frontier Matrix.",
  alternates: { canonical: `${PUBLIC_SITE_ORIGIN}/privacy` },
};

export default function PrivacyPage() {
  return <div className="kfm-look about-page">
    <main className="about-content">
      <header className="kfm-start"><h1>Privacy and contact</h1><p>You need no account. What you save stays on your device. Last updated December 30, 2026.</p></header>
      <section className="about-section"><h2>Who to contact</h2><p>Kansas Frontier Matrix is made by Andy Barta. For questions about the website, your privacy or a mistake, write to <a href="mailto:Andy.barta.pro@gmail.com">Andy.barta.pro@gmail.com</a>. Please leave out passwords, private records and the exact location of sensitive places.</p></section>
      <section className="about-section"><h2>What is kept on your device</h2><p>Saved map views, My places, your notebook, reports, stories, settings and the lines you type in the field notes are kept in your browser. Clear this site&apos;s data in your browser to remove them. Files you download are yours to keep or delete. If you open a file of your own, read the note beside that button first: it says whether the file leaves your device.</p></section>
      <section className="about-section"><h2>Maps and other websites</h2><p>Map pictures and some live readings come from other websites. They, and the company that hosts this site, can see your internet address and which map area was asked for. Their own privacy rules apply.</p></section>
      <section className="about-section"><h2>Your location</h2><p>The map asks before it uses your location. You can say no and pick a place yourself.</p></section>
      <section className="about-section"><h2>Ask KFM</h2><p>Your question, and the page or map details it needs, are sent to an online service that writes the answer. A temporary cookie keeps your questions apart from other visitors&apos; questions. Please don&apos;t include personal details.</p></section>
      {trapEntrance() && <section className="about-section"><h2>Watching for break-in tools</h2><p>This site has hidden addresses that no visitor is shown. If something opens one, the site writes down the time, the internet address it came from and how far it went, and nothing that was typed or sent. Nobody is blocked by it.</p></section>}
      <section className="about-section"><h2>How long things are kept</h2><p>The hosting company decides how long it keeps its security and visit logs, so we can&apos;t promise a fixed time or an immediate deletion. To ask what is held about you, or to have it corrected or deleted, write to the address above. Your email goes through your own email provider and ours.</p></section>
    </main>
  </div>;
}
