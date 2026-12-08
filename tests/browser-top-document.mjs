// Native links can replace the renderer's execution context while a CDP
// Runtime.evaluate poll is in flight. Observe the actual top-level document
// and its own DOMContentLoaded event before polling the new page. This is
// intentionally opt-in for journeys that expect a full document navigation.
export async function waitForTopDocument({ listeners, sessionId, call, href, action, timeoutMs = 20000 }) {
  const expected = new URL(href).href;
  await call('Page.setLifecycleEventsEnabled', { enabled: true });
  let resolveReady, rejectReady, candidate = null;
  const loaded = new Set();
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const identity = (frameId, loaderId) => JSON.stringify([frameId, loaderId]);
  const check = () => {
    if (candidate && loaded.has(identity(candidate.id, candidate.loaderId))) resolveReady(candidate);
  };
  const listener = message => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Page.frameNavigated' && !message.params.frame.parentId) {
      const frame = message.params.frame;
      candidate = frame.url === expected && frame.id && frame.loaderId ? frame : null;
      check();
    } else if (message.method === 'Page.lifecycleEvent' && message.params.name === 'DOMContentLoaded') {
      const { frameId, loaderId } = message.params;
      if (!frameId || !loaderId) return;
      if (loaded.size >= 32) loaded.delete(loaded.values().next().value);
      loaded.add(identity(frameId, loaderId));
      check();
    }
  };
  listeners.add(listener);
  const timer = setTimeout(() => rejectReady(new Error(`Expected top-level document did not reach DOMContentLoaded: ${expected}`)), timeoutMs);
  try {
    // Register the listener before the real action. A failed action or a
    // missing expected document is a test failure, not a reason to retry it.
    const [, frame] = await Promise.all([Promise.resolve().then(action), ready]);
    return frame;
  } finally {
    clearTimeout(timer);
    listeners.delete(listener);
  }
}
