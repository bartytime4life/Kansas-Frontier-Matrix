"use client";

import type { KansasStory } from "../kansas-stories";
import styles from "./stories.module.css";

/** Sourced stories. "Show on the map" hands the story back to the explorer, which moves the slider and outlines the counties. */
export function KansasStories({ stories, activeId, figure, onShow }: { stories: readonly KansasStory[]; activeId: string | null; figure: (story: KansasStory) => string | null; onShow: (story: KansasStory) => void }) {
  return <section id="stories" className={styles.stories} aria-labelledby="stories-title">
    <h2 id="stories-title">Kansas stories</h2>
    <p className={styles.intro}>Each story moves the map above to its year and outlines its county in gold, where it has one.</p>
    <ol className={styles.list}>
      {stories.map(story => {
        const reading = figure(story), active = story.id === activeId;
        return <li key={story.id} id={`story-${story.id}`} className={active ? styles.active : undefined}>
          {story.image && <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={story.image.src} width={story.image.width} height={story.image.height} alt={story.image.alt} loading="lazy" decoding="async" />
            <figcaption>{story.image.caption} <a href={story.image.href}>{story.image.credit}</a>{story.image.license ? <>, <a href={story.image.license.href}>{story.image.license.name}</a></> : null}</figcaption>
          </figure>}
          <p className={styles.when}>{story.when}</p>
          <h3>{story.title}</h3>
          <p className={styles.place}>{story.place}</p>
          <p>{story.text}</p>
          {story.mapNote && <p className={styles.data}>{story.mapNote}</p>}
          {reading && <p className={styles.data}>{reading}</p>}
          <button type="button" aria-pressed={active} onClick={() => onShow(story)}>Show {story.year} on the map<span className={styles.hidden}>: {story.title}</span></button>
          <p className={styles.sources}>Sources: {story.sources.map((source, i) => <span key={source.href}>{i > 0 && "; "}<a href={source.href}>{source.label}</a></span>)}</p>
        </li>;
      })}
    </ol>
  </section>;
}
