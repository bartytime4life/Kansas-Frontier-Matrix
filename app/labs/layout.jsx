import styles from './layout.module.css';

export default function LabsLayout({ children }) {
  return <div className={styles.scope} data-labs-layout>{children}</div>;
}
