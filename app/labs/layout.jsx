import styles from './layout.module.css';

// The atlas page runs in the browser, so its title lives here. Every lab sets its own.
export const metadata = { title: 'Research atlas · Kansas Frontier Matrix' };

export default function LabsLayout({ children }) {
  return <div className={`kfm-look ${styles.scope}`} data-labs-layout>{children}</div>;
}
