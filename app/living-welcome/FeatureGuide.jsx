// While a category map is open, the row above it says what to try on that map.
/** @param {{hint:{title:string,text:string}}} props */
export function WelcomeFeatureGuide({hint}) {
  return <section className="welcome-feature-guide" aria-label={`${hint.title}: what to try`} data-hint="true">
    <div className="welcome-feature-window"><p className="welcome-feature-item" aria-live="polite"><span className="welcome-feature-status">{hint.title}</span><span>{hint.text}</span></p></div>
  </section>;
}
