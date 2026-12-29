import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Use native edits on server HTML, then verify the same controls after startup.
// The ordinary handoff journey below keeps its own network isolation and tab.
async function earlyDirectoryFilters(b, pageSession, origin, width, height) {
  const scripts = [];
  let hold = true;
  const p = await pageSession(b, width, height, {
    setup: call => call('Fetch.enable', { patterns: [
      { urlPattern: origin.origin + '/assets/*.js' }, { urlPattern: origin.origin + '/api/*' },
    ] }),
    intercept: async ({ requestId, request }) => {
      if (!hold || !request.url.startsWith(origin.origin + '/assets/')) return false;
      scripts.push(requestId);
      return true;
    },
  });
  const year = `document.querySelector('#find-a-lab select[aria-describedby="science-year-hint"]')`;
  const topic = "document.querySelector('#find-a-lab select')";
  const summary = "document.querySelector('#science-results-summary').textContent";
  const route = `document.querySelector('#find-a-lab a[href^="/labs/heat-and-rain"]')?.getAttribute('href')`;
  const choose = async (selector, value) => {
    const index = await p.evaluate(`(() => {
      const control=${selector};
      control.scrollIntoView({block:'center',behavior:'instant'});
      control.focus();
      return [...control.options].findIndex(option=>option.value===${JSON.stringify(value)});
    })()`);
    assert.ok(index > 0);
    for (let i = 0; i < index; i++) await p.key('ArrowDown', 'ArrowDown', 40);
    assert.equal(await p.evaluate(`${selector}.value`), value);
  };
  try {
    await p.call('Page.navigate', { url: new URL('/science?year=2022&retained=1#find-a-lab', origin).href });
    await p.wait(`${year}?.querySelectorAll('option').length>2`, 'server year choices are visible');
    if (width > 600) await choose(topic, 'Weather & climate');
    await choose(year, '2024');
    assert.ok(scripts.length > 0, 'the initial selection precedes the application scripts');
    assert.equal(await p.evaluate('new URL(location.href).searchParams.get("year")'), '2022');
  } finally {
    hold = false;
    await Promise.all(scripts.map(requestId => p.call('Fetch.continueRequest', { requestId })));
  }
  await p.wait(`${summary}.includes('Starting year')`, 'the directory applies its initial selection');
  assert.equal(await p.evaluate(`${year}.value`), '2024');
  assert.equal(await p.evaluate(`document.activeElement===${year}`), true);
  assert.match(await p.evaluate(summary), /Starting year 2024/);
  assert.equal(await p.evaluate(route), '/labs/heat-and-rain?year=2024');
  const url = new URL(await p.evaluate('location.href'));
  assert.equal(url.searchParams.get('year'), '2024');
  assert.equal(url.searchParams.get('retained'), '1');
  assert.equal(url.hash, '#find-a-lab');
  if (width > 600) assert.equal(url.searchParams.get('topic'), 'Weather & climate');
  await p.key('ArrowDown', 'ArrowDown', 40);
  await p.wait(`${summary}.includes('Starting year 2023') && ${route}==='/labs/heat-and-rain?year=2023'`, 'a later key updates the same directory and link');
}

/** Existing built Labs and shipped snapshots; network isolation is owned by pageSession. */
export async function scienceContextHandoffBrowser(t, { browser, pageSession, origin, width, height }) {
  const b = await browser(t, 'default');
  await earlyDirectoryFilters(b, pageSession, origin, width, height);
  const p = await pageSession(b, width, height);
  const states = [], nav = 'nav[aria-label="Science tools"]';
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
    await p.evaluate(`(${expression}).closest('details')?.setAttribute('open',''); (${expression}).scrollIntoView({block:'center',behavior:'instant'}); (${expression}).focus()`);
    assert.equal(await p.evaluate(`document.activeElement===(${expression})`), true);
    await p.key('Enter', 'Enter', 13);
  };
  const chooseDestination = async (id, steps) => {
    const select = `document.querySelector(${JSON.stringify(nav + ' select[aria-label="Science destination"]')})`;
    await p.evaluate(`(${select}).closest('details')?.setAttribute('open',''); (${select}).scrollIntoView({block:'center',behavior:'instant'}); (${select}).focus()`);
    await p.key('Home', 'Home', 36);
    for (let step = 0; step < steps; step++) await p.key('ArrowDown', 'ArrowDown', 40);
    await p.wait(`(${select}).value===${JSON.stringify(id)}`, 'native destination selection is committed');
  };
  const open = `document.querySelector(${JSON.stringify(nav + ' a[aria-describedby="science-handoff-note"]')})`;
  try {
    const discovery = new URL('/science',origin);
    discovery.searchParams.set('q','Wichita rain');
    discovery.searchParams.set('context','/labs/heat-and-rain?station=USW00013996&year=2024&month=2&date=2024-02-29&units=imperial&event=wet&eventDays=3');
    await p.call('Page.navigate', { url: discovery.href });
    const place = `document.querySelector('select[aria-label="Covered place for Heat & Rain"]')`;
    // A lab keeps its list of places closed until one matches or someone opens it.
    const openPlaces = async () => { const box = `(${place}).closest('details')`; if (await p.evaluate(`${box}.open`)) return; await p.evaluate(`${box}.querySelector('summary').focus()`); await p.key('Enter','Enter',13); await p.wait(`${box}.open`,'the list of places opens from the keyboard'); };
    await p.wait(`(${place})?.value==='USW00003928'`,'the captured Wichita station is the unique place match');
    await capture('named-place-search');
    const finder = `document.querySelector('input[aria-describedby="science-results-summary"]')`;
    await p.evaluate(`(${finder}).focus()`);await p.key('a','KeyA',65,2);await p.call('Input.insertText',{text:'NOAA'});
    await p.wait(`(${place})?.value===''`,'a generic source query asks for an explicit place choice');
    await openPlaces();
    await p.evaluate(`(${place}).scrollIntoView({block:'center',behavior:'instant'});(${place}).focus()`);
    await p.key('Home','Home',36);await p.key('ArrowDown','ArrowDown',40);await p.key('ArrowDown','ArrowDown',40);
    await p.wait(`(${place}).value==='USW00003928'`,'native keys explicitly choose the listed Wichita station');
    for (const query of ['rain','NOAA']) {
      await p.evaluate(`(${finder}).focus()`);await p.key('a','KeyA',65,2);await p.call('Input.insertText',{text:query});
      await p.wait(`(${finder}).value===${JSON.stringify(query)}&&(${place})?.value===''`,'a changed generic query cannot revive an unopened place choice');
    }
    await openPlaces();
    await p.evaluate(`(${place}).scrollIntoView({block:'center',behavior:'instant'});(${place}).focus()`);
    await p.key('Home','Home',36);await p.key('ArrowDown','ArrowDown',40);await p.key('ArrowDown','ArrowDown',40);
    await p.wait(`(${place}).value==='USW00003928'`,'the visitor explicitly prepares the place again');
    const launch = `document.querySelector('a[aria-label="Open Heat & Rain at WICHITA"]')`;
    await p.wait(`(${launch})?.href.includes('station=USW00003928')&&(${launch})?.href.includes('date=2024-02-29')&&(${launch})?.href.includes('units=imperial')`,'the location action keeps the supported existing time and measurement controls');
    await capture('place-discovery');await openLink(launch);
    await p.wait(`document.querySelector('#climate-day')?.value==='2024-02-29'`,'the selected place action opens its actual native tool');
    await p.evaluate('history.back()');
    await p.wait(`location.pathname==='/science'&&(${finder})?.value==='NOAA'&&(${place})?.value==='USW00003928'`,'Back restores an explicitly chosen site for a generic search');
    assert.equal(await p.evaluate(`new URLSearchParams(location.search).get('place')`),'weather:USW00003928');
    await openPlaces();
    await p.evaluate(`(${place}).scrollIntoView({block:'center',behavior:'instant'});(${place}).focus()`);await p.key('End','End',35);
    await p.wait(`(${place}).value==='USW00013996'`,'a temporary unopened site differs from the retained URL');
    await p.evaluate(`history.pushState(history.state,'',location.href);history.back()`);
    await p.wait(`(${place}).value==='USW00003928'`,'Back to equal URL values restores the opened site instead of the temporary choice');
    await p.evaluate(`(${place}).focus()`);await p.key('End','End',35);
    await p.wait(`(${place}).value==='USW00013996'`,'the visitor can make a new temporary choice');
    await p.evaluate(`location.hash='find-a-lab'`); // As an address sent to someone would.
    await p.wait(`location.hash==='#find-a-lab'`,'the directory section link makes a same-page history entry');
    await p.evaluate('history.back()');
    await p.wait(`!location.hash&&(${place}).value==='USW00003928'`,'Back from the directory section restores the opened site');
    await capture('place-return');await openLink(launch);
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
    await p.call('Page.navigate',{url:new URL('/science?place=soil%3A03067&retained=1#find-a-lab',origin).href});
    const clear = `[...document.querySelectorAll('button')].find(e=>e.textContent==='Clear filters')`;
    await p.wait(`(${clear})&&document.querySelector('select[aria-label="Covered place for Soil Profile"]')?.value==='03067'`,'a place-only return exposes its Clear action');
    await openLink(clear);
    await p.wait(`!new URLSearchParams(location.search).has('place')&&document.activeElement===(${finder})`,'Clear removes the return place and focuses search');
    assert.equal(await p.evaluate(`new URLSearchParams(location.search).get('retained')`),'1');
    await capture('place-only-clear');
  } catch (error) {
    await capture('failure').catch(() => {});
    throw error;
  } finally { t.diagnostic(JSON.stringify({ boundary: 'Synthetic loopback CI journey; not provider, physical-device, deployment or scientific acceptance.', width, height, states })); }
}
