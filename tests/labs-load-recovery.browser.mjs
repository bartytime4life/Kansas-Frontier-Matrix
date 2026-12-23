import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';

// Real built Lab and native keyboard input. Only this fixed loopback snapshot's
// first two responses are synthetic; the final response uses the shipped bytes.
export async function labsSnapshotRecovery(t, { browser, pageSession, origin, width, height }) {
  const path = PUBLIC_LAB_SNAPSHOTS['shaking-ground'].path;
  const b = await browser(t, 'default');
  const p = await pageSession(b, width, height, { waitTimeoutMs: 25_000, async setup(call) {
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const original = window.fetch;
      const state = window.__labRecovery = { reads: 0, aborted: false, errors: [] };
      window.addEventListener('error', event => state.errors.push(event.message));
      window.addEventListener('unhandledrejection', event => state.errors.push(String(event.reason)));
      window.fetch = function(input, init) {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        if (url.origin === ${JSON.stringify(origin.origin)} && url.pathname === ${JSON.stringify(path)}) {
          state.reads++;
          if (state.reads === 1) {
            state.started = performance.now();
            init.signal.addEventListener('abort', () => { state.aborted = true; }, { once: true });
            return new Promise(resolve => { window.__lateLabResponse = () => resolve(new Response('{"late":true}')); });
          }
          if (state.reads === 2) return Promise.resolve(new Response('{"tampered":true}'));
        }
        return original.call(this, input, init);
      };
    })();` });
  } });
  const report = { boundary: 'Built standalone Lab, isolated loopback responses and native Chrome keyboard; no provider, data admission or deployment acceptance.', width, height, phases: [] };
  const retry = `[...document.querySelectorAll('main button')].find(button => button.textContent==='Retry snapshot')`;
  const failed = `${retry} && !(${retry}).disabled && document.querySelector('main [role="status"]')?.textContent.includes('could not be loaded')`;
  const phase = async label => { report.phases.push(await p.evaluate(`({label:${JSON.stringify(label)},reads:window.__labRecovery.reads,aborted:window.__labRecovery.aborted,threshold:document.querySelector('#quake-threshold')?.value,timeOrigin:performance.timeOrigin,elapsed:performance.now()-window.__labRecovery.started,errors:window.__labRecovery.errors})`)); };
  try {
    await p.call('Page.navigate', { url: new URL('/labs/earthquakes?first=2014&second=2022&mag=3&layer=1', origin).href });
    await p.wait(`${retry} && (${retry}).disabled && window.__labRecovery.reads===1`, 'the actual Lab owns its stalled request');
    await phase('loading');
    await p.evaluate(`document.querySelector('#quake-threshold').focus()`);
    await p.key('ArrowRight', 'ArrowRight', 39);
    const selected = await p.evaluate(`document.querySelector('#quake-threshold').value`);
    assert.equal(selected, '3.1');
    await p.wait(failed, 'the production deadline exposes in-page recovery');
    await phase('timeout');
    assert.equal(report.phases.at(-1).aborted, true);
    assert.ok(report.phases.at(-1).elapsed >= 14_900, 'the real 15-second budget runs without shortened fixture timers');
    for (const expected of [2, 3]) {
      await p.evaluate(`(${retry}).scrollIntoView({block:'center',behavior:'instant'}); (${retry}).focus()`);
      const geometry = await p.evaluate(`(()=>{const e=${retry},r=e.getBoundingClientRect();return {focused:document.activeElement===e,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),height:r.height};})()`);
      assert.equal(geometry.focused, true); assert.equal(geometry.hit, true); assert.ok(geometry.height >= 44);
      await p.key('Enter', 'Enter', 13);
      await p.wait(`window.__labRecovery.reads===${expected}`, 'native keyboard activation starts exactly one new attempt');
      if (expected === 2) { await p.wait(failed, 'tampered bytes remain unavailable'); await phase('integrity-failure'); }
    }
    await p.wait(`document.querySelectorAll('article[data-period]').length===2 && document.querySelector('canvas[aria-label^="Historical earthquake epicenters"]')`, 'the checked source renders both selected comparison periods');
    await p.evaluate('window.__lateLabResponse()');
    await phase('recovered');
    assert.equal(report.phases.at(-1).reads, 3);
    assert.equal(report.phases.at(-1).threshold, selected, 'retry preserves the visitor selection');
    assert.equal(report.phases.at(-1).timeOrigin, report.phases[0].timeOrigin, 'recovery never reloads the document');
    assert.deepEqual(report.phases.at(-1).errors, []);
    assert.equal(await p.evaluate(`document.documentElement.scrollWidth > innerWidth+1`), false);
  } finally {
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const filename = join(process.env.KFM_WORKSPACE_SCREENSHOTS, `labs-recovery-${width}`);
      await writeFile(filename + '.json', JSON.stringify(report, null, 2));
      const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(filename + '.png', Buffer.from(shot.data, 'base64'));
    }
    t.diagnostic(JSON.stringify(report));
  }
}
