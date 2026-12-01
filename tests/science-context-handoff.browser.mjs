import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Existing built Labs and shipped snapshots; network isolation is owned by pageSession. */
export async function scienceContextHandoffBrowser(t, { browser, pageSession, origin, width, height }) {
  const b = await browser(t, 'default'), p = await pageSession(b, width, height);
  const states = [], nav = 'nav[aria-label="Science and Labs navigation"]';
  const setting = label => `[...document.querySelectorAll('label')].find(e=>e.firstChild?.textContent?.trim()===${JSON.stringify(label)})?.querySelector('select')`;
  const capture = async name => {
    states.push(await p.evaluate(`({phase:${JSON.stringify(name)},path:location.pathname+location.search,note:document.querySelector('#science-handoff-note')?.textContent,overflow:document.documentElement.scrollWidth>innerWidth+1})`));
    assert.equal(states.at(-1).overflow, false, 'the context note never introduces horizontal overflow');
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const prefix = join(process.env.KFM_WORKSPACE_SCREENSHOTS, `science-context-${width}-${name}`);
      const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(prefix + '.png', Buffer.from(shot.data, 'base64'));
      await writeFile(prefix + '.json', JSON.stringify(states, null, 2));
    }
  };
  const openLink = async expression => {
    await p.evaluate(`(${expression}).scrollIntoView({block:'center',behavior:'instant'}); (${expression}).focus()`);
    assert.equal(await p.evaluate(`document.activeElement===(${expression})`), true);
    await p.key('Enter', 'Enter', 13);
  };
  const chooseDestination = async (id, steps) => {
    const select = `document.querySelector(${JSON.stringify(nav + ' select[aria-label="Science destination"]')})`;
    await p.evaluate(`(${select}).scrollIntoView({block:'center',behavior:'instant'}); (${select}).focus()`);
    await p.key('Home', 'Home', 36);
    for (let step = 0; step < steps; step++) await p.key('ArrowDown', 'ArrowDown', 40);
    await p.wait(`(${select}).value===${JSON.stringify(id)}`, 'native destination selection is committed');
  };
  const open = `document.querySelector(${JSON.stringify(nav + ' a[aria-describedby="science-handoff-note"]')})`;
  try {
    await p.call('Page.navigate', { url: new URL('/labs/heat-and-rain?station=USW00003928&year=2024&month=2&date=2024-02-29&units=imperial&event=wet&eventDays=3', origin).href });
    await p.wait(`document.querySelector('#climate-day')?.value==='2024-02-29' && (${setting('Weather station')})?.value==='USW00003928'`, 'the real NOAA selection and inspected leap day are loaded');
    await chooseDestination('air', 3);
    await p.wait(`(${open}).href.includes('county=20173') && (${open}).href.includes('date=2024-02-29')`, 'the actual destination carries the registered county and date');
    await capture('weather-to-air');
    await openLink(open);
    await p.wait(`location.pathname==='/labs/daily-air-quality' && document.querySelector('#air-day input[type=date]')?.value==='2024-02-29'`, 'the EPA inspector consumes the carried date');
    assert.equal(await p.evaluate(`new URLSearchParams(location.search).get('county')`), '20173');
    assert.equal(await p.evaluate(`new URLSearchParams(location.search).has('units')`), false);
    await capture('air');
    await openLink(`document.querySelector(${JSON.stringify(nav + ' a[href^="/science?"]')})`);
    await p.wait(`location.pathname==='/science' && document.querySelector('[role=status]')?.textContent.includes('Continuing from')`, 'the searchable directory acknowledges the retained investigation');
    const search = `document.querySelector('input[aria-describedby="science-results-summary"]')`;
    await p.evaluate(`(${search}).scrollIntoView({block:'center',behavior:'instant'}); (${search}).focus()`);
    await p.call('Input.insertText', { text: 'Sunlight' });
    const sunlight = `document.querySelector('h3 a[href^="/labs/sunlight-and-sky?"]')`;
    await p.wait(`(${sunlight})?.href.includes('primary=wichita') && (${sunlight}).href.includes('date=2024-02-29')`, 'filtering the real directory preserves context');
    await capture('directory');
    await openLink(sunlight);
    await p.wait(`location.pathname==='/labs/sunlight-and-sky' && document.querySelector('#sunlight-day input[type=date]')?.value==='2024-02-29'`, 'the NASA inspector consumes its same calendar label');
    assert.equal(await p.evaluate(`(${setting('Primary area')}).value`), 'wichita');
    assert.equal(await p.evaluate(`(${setting('Comparison area')}).value`), 'wichita');
    await chooseDestination('soil', 2);
    await p.wait(`document.querySelector('#science-handoff-note')?.textContent.includes('choose a soil station')`, 'the unmatched soil site is explicit before navigation');
    assert.equal(await p.evaluate(`new URL((${open}).href).searchParams.has('station')`), false);
    await capture('sunlight-to-soil');
    await p.evaluate('history.back()');
    await p.wait(`location.pathname==='/science' && (${search})?.value==='Sunlight' && (${sunlight})?.href.includes('primary=wichita')`, 'Back restores the directory search and its source context');
    await capture('back');
  } catch (error) {
    await capture('failure').catch(() => {});
    throw error;
  } finally { t.diagnostic(JSON.stringify({ boundary: 'Synthetic loopback CI journey; not provider, physical-device, deployment or scientific acceptance.', width, height, states })); }
}
