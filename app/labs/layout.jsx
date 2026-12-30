import styles from './layout.module.css';

// Every lab sets its own title; this one covers a lab that does not.
export const metadata = { title: 'Labs · Kansas Frontier Matrix' };

export default function LabsLayout({ children }) {
  return <div className={`kfm-look ${styles.scope}`} data-labs-layout>{children}</div>;
}
