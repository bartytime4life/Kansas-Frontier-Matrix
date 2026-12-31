import Link from 'next/link';
import FortLarned from './FortLarned.jsx';
import stops from './stops.json';
import styles from './fort-larned.module.css';

const brochure = 'https://www.nps.gov/fols/planyourvisit/audio-described-brochure.htm';

export const metadata = {
  title: 'Fort Larned · Kansas Frontier Matrix',
  description: 'Explore three buildings at Fort Larned through July 1965 survey photographs and National Park Service records.',
};

export default function FortLarnedPage() {
  return <main className={styles.page}>
    <FortLarned stops={stops} sources={<>
      <h3>Fort Larned and the Santa Fe Trail</h3>
      <p>The Army used the fort to guard mail and trade on the Santa Fe Trail. Company A of the 10th U.S. Cavalry, one of the Buffalo Soldier units, arrived in 1867. Federal Indian agencies also used the fort to distribute treaty goods to Plains nations.</p>
      <h3>Where this comes from</h3>
      <p>These are three of the fort’s buildings, photographed for the Historic American Buildings Survey. The small plan on each photograph is simplified and not to scale. The dark film edge is trimmed here; each “Original photo” link shows the whole picture.</p>
      <div className={styles.sourceLinks}>
        <a href="https://www.nps.gov/fols/learn/historyculture/buffalo-soldiers.htm">Buffalo Soldiers at Fort Larned</a>
        <a href={brochure}>Park Service history and full site description</a>
        <a href="https://npgallery.nps.gov/AssetDetail/NRIS/66000107">National Register record</a>
        <a href="https://wwws.loc.gov/rr/print/res/114_habs.html">Rights to the photographs</a>
      </div>
    </>} links={<Link href="/explore/frontier-trails">Santa Fe Trail map</Link>}/>
  </main>;
}
