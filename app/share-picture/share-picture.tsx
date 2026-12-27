"use client";

// One button that opens a picture to send: tall or wide, shared through the phone's own menu, saved, or sent as a link.
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SHARE_SIZES, type ShareSize } from "../county-poster";
import { picture, save } from "../save-picture";
import styles from "./share-picture.module.css";

/** Each size is either a ready file on this site or a drawing made into a picture here. */
export type Picture = Readonly<{ src: string } | { svg: string }>;
export type SharePictureProps = Readonly<{
  /** What the button says. */ label: string; className?: string;
  /** What the picture is of, for the title and for a screen reader. */ title: string; alt: string;
  /** The start of the saved file's name. */ file: string;
  /** The words and the address that go along with it. */ words: string; url: string;
  pictures: Readonly<Record<ShareSize, Picture>>;
}>;
type Ready = Readonly<{ size: ShareSize; file: File }>;

export function SharePicture({ label, className, ...sheet }: SharePictureProps) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>{label}</button>
    {open && createPortal(<Sheet {...sheet} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

function Sheet({ title, alt, file, words, url, pictures, onClose }: Omit<SharePictureProps, "label" | "className"> & { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), heading = useId();
  const [size, setSize] = useState<ShareSize>(() => innerHeight > innerWidth ? "tall" : "wide");
  const [ready, setReady] = useState<Ready | null>(null), [said, setSaid] = useState("");
  const shown = SHARE_SIZES.find(item => item.id === size)!, source = pictures[size], src = "src" in source ? source.src : `data:image/svg+xml,${encodeURIComponent(source.svg)}`;
  useEffect(() => { const dialog = box.current!; dialog.showModal(); return () => dialog.close(); }, []);

  // The file is made as soon as the picture is on screen: a phone only opens its share menu straight after a press.
  const from = "src" in source ? source.src : source.svg, drawn = !("src" in source);
  useEffect(() => {
    let gone = false; const { width, height } = SHARE_SIZES.find(item => item.id === size)!;
    const made = drawn ? picture(from, width, height) : fetch(from).then(answer => { if (!answer.ok) throw new Error("No picture"); return answer.blob(); });
    made.then(blob => { if (!gone) setReady({ size, file: new File([blob], `${file}-${size}.${drawn ? "png" : "jpg"}`, { type: blob.type }) }); }).catch(() => { if (!gone) setSaid("The picture could not be made. You can still copy the link."); });
    return () => { gone = true; };
  }, [drawn, file, from, size]);

  const now = ready?.size === size ? ready.file : null, canShare = now !== null && Boolean(navigator.canShare?.({ files: [now] }));
  const share = async () => {
    try { await navigator.share({ files: [now!], title, text: `${words} ${url}` }); setSaid(""); }
    catch (error) { if ((error as Error).name !== "AbortError") setSaid("Sharing did not open. Save the picture instead."); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); setSaid("Link copied."); } catch { setSaid("Your browser did not allow copying."); } };
  return <dialog ref={box} className={styles.sheet} aria-labelledby={heading} onClose={onClose} onClick={event => { if (event.target === box.current) box.current!.close(); }}>
    <div className={styles.inside}>
      <header><h2 id={heading}>{title}</h2><button type="button" className={styles.close} onClick={() => box.current!.close()}>Close</button></header>
      <fieldset className={styles.sizes}><legend>Size</legend>{SHARE_SIZES.map(item => <label key={item.id}><input type="radio" name={heading} value={item.id} checked={item.id === size} onChange={() => { setSaid(""); setSize(item.id); }} /><span><b>{item.title}</b> {item.about}</span></label>)}</fieldset>
      <div className={styles.view}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed local file or a drawing, already sized */}
        <img key={src.slice(0, 200) + size} src={src} width={shown.width} height={shown.height} alt={alt} />
      </div>
      <div className={styles.actions}>
        {canShare && <button type="button" className={styles.main} onClick={share}>Share picture</button>}
        <button type="button" className={canShare ? undefined : styles.main} disabled={!now} onClick={() => { save(now!, now!.name); setSaid("Picture saved."); }}>Save picture</button>
        <button type="button" onClick={copy}>Copy link</button>
      </div>
      <p role="status">{said}</p>
    </div>
  </dialog>;
}
