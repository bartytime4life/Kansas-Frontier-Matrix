"use client";

import { useRef, type ReactNode } from "react";

/** A list in a form that shows the choice at once when it is picked by hand or mouse. With the keyboard the arrow keys pass
    through every item, so there the form's button does it. */
export function PickSelect({ name, defaultValue, children }: { name: string; defaultValue: string; children: ReactNode }) {
  const byHand = useRef(false);
  return <select name={name} defaultValue={defaultValue} onPointerDown={() => { byHand.current = true; }} onKeyDown={() => { byHand.current = false; }}
    onChange={event => { if (byHand.current) event.currentTarget.form?.requestSubmit(); }}>{children}</select>;
}
