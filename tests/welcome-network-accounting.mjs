// Test-only aggregate accounting for welcome performance receipts. The old
// counters stay intact for comparison with historical v1 artifacts.
export function welcomeNetworkAccounting(origin, limit = 2048) {
  const active = new Map();
  const categories = ['client-assets', 'card-images', 'welcome-media', 'map-runtime', 'api', 'other'];
  const counters = () => ({ requests: 0, finished: 0, failed: 0, superseded: 0,
    trackingDropped: 0, invalidByteLengths: 0, transferredBytes: 0 });
  const totals = counters(), byCategory = Object.fromEntries(categories.map(name => [name, counters()]));
  const classify = path => path.startsWith('/welcome/cards/') ? 'card-images'
    : path.startsWith('/welcome/demos/') ? 'welcome-media'
    : path.startsWith('/assets/') ? 'client-assets' : path.startsWith('/maplibre/') ? 'map-runtime'
    : path.startsWith('/api/') ? 'api' : 'other';
  const add = (category, key, amount = 1) => { totals[key] += amount; byCategory[category][key] += amount; };
  return {
    observe(message) {
      const { method, params, sessionId } = message;
      if (typeof sessionId !== 'string' || typeof params?.requestId !== 'string') return;
      const key = JSON.stringify([sessionId, params.requestId]);
      if (method === 'Network.requestWillBeSent') {
        const previous = active.get(key);
        if (previous) { add(previous, 'superseded'); active.delete(key); }
        let url;
        try { url = new URL(params.request?.url); } catch { return; }
        if (url.origin !== origin) return;
        const category = classify(url.pathname);
        add(category, 'requests');
        if (active.size >= limit) { add(category, 'trackingDropped'); return; }
        active.set(key, category);
      } else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') {
        const category = active.get(key);
        if (!category) return;
        active.delete(key);
        if (method === 'Network.loadingFailed') { add(category, 'failed'); return; }
        add(category, 'finished');
        const bytes = params.encodedDataLength;
        if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) add(category, 'invalidByteLengths');
        else add(category, 'transferredBytes', bytes);
      }
    },
    snapshot() {
      const pendingByCategory = Object.fromEntries(categories.map(name => [name, 0]));
      for (const category of active.values()) pendingByCategory[category]++;
      return { schema: 'kfm-welcome-network-matched/v1',
        scope: 'same-origin session-scoped request attempts; encodedDataLength for matched final loadingFinished only; redirect, failed and pending bytes excluded',
        ...totals, pending: active.size, complete: totals.trackingDropped === 0 && totals.invalidByteLengths === 0 && active.size === 0,
        byCategory: Object.fromEntries(categories.map(name => [name, { ...byCategory[name], pending: pendingByCategory[name] }])) };
    },
  };
}
