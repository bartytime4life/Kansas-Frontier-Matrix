import Link from "next/link";
import { LIBRARY_PARTS } from "./library-address.mjs";
import styles from "./parts.module.css";

/** The three ways into the original records, the same on each of them. */
export default function LibraryParts({ open }: { open: string }) {
  return <nav className={`kfm-own ${styles.parts}`} aria-label="Data library">{LIBRARY_PARTS.map(({ id, title, about }) =>
    <Link key={id} href={id === "collections" ? "/data-library" : `/data-library?show=${id}`} prefetch={false} aria-current={id === open ? "page" : undefined}><b>{title}</b><span>{about}</span></Link>)}</nav>;
}
