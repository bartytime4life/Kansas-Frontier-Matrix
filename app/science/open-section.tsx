"use client";
import { useEffect } from "react";
import { partOfSection } from "./labs-address.mjs";

/** Takes someone to the section an address names, opening the closed part that holds it. An older address without its part is sent to the right one. */
export default function OpenSection({ open }: { open: string | null }) {
  useEffect(() => {
    const go = () => {
      const { hash } = window.location;
      if (!hash) return;
      const target = document.getElementById(hash.slice(1)), part = partOfSection(hash);
      if (!target) { if (part && part.id !== open) window.location.replace(`/science?show=${part.id}${hash}`); return; }
      let closed = false;
      for (let box: Element | null = target.closest("details"); box; box = box.parentElement?.closest("details") ?? null) if (!(box as HTMLDetailsElement).open) { (box as HTMLDetailsElement).open = true; closed = true; }
      if (target instanceof HTMLDetailsElement) target.querySelector("summary")?.focus({ preventScroll: true });
      if (closed) target.scrollIntoView({ block: "start", behavior: "instant" });
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [open]);
  return null;
}
