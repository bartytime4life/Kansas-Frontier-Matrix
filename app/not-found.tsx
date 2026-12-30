import Link from "next/link";

const ROUTES = [
  ["/kansas", "Map", "Kansas on one solid map: pick a place, a topic and a year."],
  ["/counties", "Counties", "History, people, water and weather for all 105 counties."],
  ["/all-pages", "Everything on the site", "Every page in one list you can search."],
] as const;

/** Shared recovery page for unknown or retired destinations. */
export default function NotFound() {
  return (
    <main className="kfm-look kfm-not-found">
      <div className="kfm-not-found-card">
        <p className="kfm-not-found-kicker"><span aria-hidden="true">KFM</span> 404 · No record at this address</p>
        <h1>This place isn&apos;t on the map</h1>
        <p>The address may be mistyped, moved, or no longer available. Search for it, or pick a starting point below.</p>
        <form className="kfm-not-found-search" role="search" action="/knowledge">
          <label htmlFor="not-found-search">Search Kansas</label>
          <input id="not-found-search" type="search" name="term" maxLength={80} placeholder="A county, town, river, crop or year" />
          <button type="submit">Search</button>
        </form>
        <nav aria-label="Where to go next">
          <ul>
            {ROUTES.map(([href, title, body]) => (
              <li key={href}>
                <Link href={href}><strong>{title}</strong><small>{body}</small><span aria-hidden="true">→</span></Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
