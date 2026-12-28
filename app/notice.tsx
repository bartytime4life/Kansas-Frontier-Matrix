import type { ReactNode } from "react";

/** The one way a page says that something is loading, that nothing was found, or that something failed.
    `title` says what happened. `children` says what it means. `actions` is what to do next. */
export function Notice({ kind, title, children, actions }: { kind: "loading" | "empty" | "error"; title: string; children?: ReactNode; actions?: ReactNode }) {
  return <div className="kfm-notice" data-kind={kind} role={kind === "error" ? "alert" : "status"} aria-busy={kind === "loading" || undefined}>
    <strong>{title}</strong>
    {children && <p>{children}</p>}
    {actions && <div>{actions}</div>}
  </div>;
}
