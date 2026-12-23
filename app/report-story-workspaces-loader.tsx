"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";

type Workspace = typeof import("./report-story-workspaces")["default"];
let loaded: Workspace | null = null;
let pending: Promise<Workspace> | null = null;

function loadWorkspace() {
  if (loaded) return Promise.resolve(loaded);
  if (!pending) {
    pending = import("./report-story-workspaces").then(({ default: workspace }) => {
      loaded = workspace;
      return workspace;
    }).finally(() => { pending = null; });
  }
  return pending;
}

export default function ReportStoryWorkspacesLoader(props: Omit<ComponentProps<Workspace>, "focusOnEntry">) {
  const [state, setState] = useState(() => ({ workspace: loaded, failed: false, focusOnEntry: true }));
  const placeholder = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const Editor = state.workspace;

  useLayoutEffect(() => {
    if (!Editor) heading.current?.focus({ preventScroll: true });
  }, [Editor]);

  useEffect(() => {
    if (Editor) return;
    let active = true;
    void loadWorkspace().then(workspace => {
      if (!active) return;
      const focused = document.activeElement;
      const focusOnEntry = focused === document.body || Boolean(placeholder.current?.contains(focused));
      setState({ workspace, failed: false, focusOnEntry });
    }, () => {
      if (active) setState({ workspace: null, failed: true, focusOnEntry: false });
    });
    return () => { active = false; };
  }, [Editor]);

  if (Editor) return <Editor {...props} focusOnEntry={state.focusOnEntry} />;
  const reports = props.mode === "reports";
  return <section ref={placeholder} className="primary-workspace-surface" aria-labelledby="primary-workspace-title"
    onKeyDown={event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      props.onReturnToMap();
    }}>
    <header className="primary-workspace-header">
      <div>
        <h1 id="primary-workspace-title" ref={heading} tabIndex={-1}>{reports ? "Reports" : "Stories"}</h1>
        <p role={state.failed ? "alert" : "status"}>{state.failed
          ? "The workspace could not load."
          : reports ? "Loading the report workspace…" : "Loading the story workspace…"}</p>
      </div>
      <nav aria-label="Workspace navigation">
        <button className="return-map" type="button" onClick={props.onReturnToMap}>Return to map</button>
      </nav>
    </header>
  </section>;
}
