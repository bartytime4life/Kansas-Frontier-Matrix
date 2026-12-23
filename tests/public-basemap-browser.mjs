// Disposable CDP-pipe browser for the opt-in public capture. No sandbox bypass,
// request interception, injected application hooks, persistent profile or secrets.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function publicBrowser() {
  if (process.getuid?.() === 0) throw new Error('SANDBOXED_NON_ROOT_BROWSER_REQUIRED');
  const profile = await mkdtemp(join(tmpdir(), 'kfm-public-basemap-'));
  const child = spawn(process.env.KFM_TEST_CHROME ?? 'google-chrome', [
    '--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--window-size=1440,900', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const pending = new Map(), listeners = new Set();
  let sequence = 0, buffer = '', closed = false;
  const fail = () => {
    closed = true;
    for (const item of pending.values()) item.reject(new Error('BROWSER_TRANSPORT_CLOSED'));
    pending.clear();
  };
  child.on('error', fail);
  child.on('exit', fail);
  child.stdio[3].on('error', fail);
  child.stdio[4].on('error', fail);
  child.stdio[4].on('data', chunk => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      let message;
      try { message = JSON.parse(buffer.slice(0, end)); } catch { fail(); return; }
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const item = pending.get(message.id);
        if (!item) continue;
        pending.delete(message.id);
        // Protocol exception details may contain a production URL or payload.
        if (message.error) item.reject(new Error('BROWSER_PROTOCOL_ERROR'));
        else item.resolve(message.result);
      } else {
        for (const listener of listeners) listener(message);
      }
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error('BROWSER_TRANSPORT_CLOSED')); return; }
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('BROWSER_COMMAND_TIMEOUT')); }, 15_000);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); },
    });
    child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  return {
    call, listeners,
    async close() {
      if (!closed) {
        try { await call('Browser.close'); } catch { child.kill(); }
      }
      const exited = () => child.exitCode !== null || child.signalCode !== null;
      if (!exited()) await Promise.race([new Promise(resolve => child.once('exit', resolve)), pause(2_000)]);
      if (!exited()) child.kill('SIGKILL');
      fail();
      await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    },
  };
}
