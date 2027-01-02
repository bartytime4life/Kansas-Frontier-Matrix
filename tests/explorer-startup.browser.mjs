// Real, hydrated startup acceptance. Run explicitly against a built loopback
// candidate; this file is deliberately outside the ordinary *.test.mjs suite.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, mkdir, writeFile, appendFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterceptionErrorTracker } from './browser-interception.mjs';
import { waitForTopDocument } from './browser-top-document.mjs';
import { createCompletedDownloadReader } from './browser-download.mjs';
import { isolateBrowserNetwork } from './browser-network.mjs';
import { welcomeNetworkAccounting } from './welcome-network-accounting.mjs';
import { terrainBrowserFixtures } from './terrain-detail-browser-fixtures.mjs';
import { nativeLidarBrowserFixtures } from './native-lidar-browser-fixtures.mjs';
import { welcomeScientificBrowserFixtures } from './welcome-scientific-browser-fixtures.mjs';
import { renderPerformanceFixtures } from './render-performance-browser-fixtures.mjs';
import { evidenceDrawerContinuity } from './evidence-drawer-continuity.browser.mjs';
import { reviewedWaterBrowser } from './reviewed-water.browser.mjs';
import { unconfiguredWaterBrowser } from './unconfigured-water.browser.mjs';
import { hostedTerrainRetry } from './terrain-retry.browser.mjs';
import { labsSnapshotRecovery } from './labs-load-recovery.browser.mjs';
import { sourceDeskContinuity } from './source-desk-continuity.browser.mjs';
import { pollenCoreBrowser } from './pollen-core.browser.mjs';
import { harvestHistoryBrowser } from './harvest-history.browser.mjs';
import { researchIntegrationBrowser } from './research-integration.browser.mjs';
import { scienceContextHandoffBrowser } from './science-context-handoff.browser.mjs';
import { nativeScienceNotebookBrowser } from './native-science-notebook.browser.mjs';
import { welcomeAttributionBrowserFixtures } from './welcome-attribution-browser-fixtures.mjs';
import { droughtBrowserFixtures } from './drought-browser-fixtures.mjs';
import ts from 'typescript';
import { capabilityPreviews, capabilityNote, categoryGlimpse } from '../app/living-welcome/capability-catalog.mjs';
import { PUBLIC_LAB_SNAPSHOTS } from '../app/labs/public-snapshots.mjs';
import { RECORD_COUNTS,recordMode,recordRoute } from '../app/labs/record-catalog.mjs';
import { labsAddress } from '../app/science/labs-address.mjs';
import { libraryAddress } from '../app/data-library/library-address.mjs';
import { STORIES } from '../app/living-welcome/stories/registry.mjs';

// Bind acceptance to the existing navigation contract, not a second tile list.
const taxonomy = {};
new Function('exports', ts.transpileModule(await readFile('app/layer-workspaces.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(taxonomy);
const welcomeTopics = taxonomy.TOPIC_STRUCTURE.map(({ id, title, facets, limitation }) => ({ id, title, facets, limitation,
  ...(id==='science'?{title:'Satellite observations',facets:['GeoColor & true color','Infrared & water vapor','Source dates'],limitation:categoryGlimpse('science').limit}:{}),
}));
assert.equal(welcomeTopics.length, 22, 'the shared taxonomy includes Flora, Fauna and crime, justice & public safety');
const welcomeMapCards=welcomeTopics.filter(topic=>topic.id!=='evidence');
assert.equal(welcomeMapCards.length,21,'source inspection remains in the full rail rather than repeating the Research workspace');
const welcomeCardLabel=topic=>topic.id==='terrain'?'Open Terrain & elevation map and Kansas layers: Ground, Surface, Canopy height, LiDAR points'
  :topic.id==='science'?'Open Satellite observations map: GeoColor · Infrared · Water vapor · True color'
  :'Open '+topic.title+' map: '+topic.facets.join(' · ');

// Bind pathway acceptance to the published local tool/source contract. This
// module contains data and pure URL helpers; provider requests remain isolated.
const researchPathways = {};
new Function('exports', ts.transpileModule(await readFile('app/research/pathways.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(researchPathways);
assert.deepEqual(researchPathways.RESEARCH_PATHWAYS.map(pathway => pathway.id), ['water', 'weather', 'agriculture', 'geology', 'ecology', 'history', 'infrastructure', 'communities']);

async function readyWelcome(p) {
  await p.wait(`document.querySelector('.explorer-guide.living-welcome')?.dataset.renderer === 'capability' && ${JSON.stringify(welcomeMapCards.map(topic => '.living-welcome .topic-callout.topic-' + topic.id))}.every(selector=>document.querySelector(selector)) && document.querySelector('.welcome-research-card .topic-workspace')?.getAttribute('href')==='/compare?what=places'`, 'the Research workspace and all 21 homepage map cards hydrate');
  await p.wait(`document.querySelector('.living-welcome')?.dataset.carousel===String(matchMedia('(max-width:700px), (max-height:500px) and (max-width:1100px)').matches)`, 'responsive chooser settles before input coordinates are measured');
  await p.wait(`(document.querySelector('.living-welcome')?.dataset.layout==='atlas')===matchMedia('(min-width:1101px)').matches`, 'desktop atlas or compact layout is settled before geometry');
  const actual = await p.evaluate(`Array.from(document.querySelectorAll('.living-welcome .topic-callout'),card=>({id:[...card.classList].find(name=>name.startsWith('topic-')&&name!=='topic-callout')?.slice(6),title:card.querySelector('strong')?.textContent,summary:card.querySelector('.topic-summary')?.textContent.trim(),data:card.querySelector('.topic-data')?.textContent.trim(),sourceLabel:card.closest('.topic-choice')?.querySelector('.topic-sources')?.getAttribute('aria-label'),label:card.getAttribute('aria-label')}))`);
  assert.deepEqual(actual.map(({id,title,label})=>({id,title,label})), welcomeMapCards.map(topic => ({id:topic.id,title:topic.title,label:welcomeCardLabel(topic)})), 'every distinct homepage map appears once, in order, with its actual accessible name');
  assert.ok(actual.every(card=>card.summary&&card.data&&card.sourceLabel==='Sources for '+card.title),'each map explains its use and source context, with a direct Sources action');
  assert.equal(actual.find(card=>card.id==='science').data,'NOAA · four imagery products','the satellite map does not claim broad science collection coverage');
  assert.equal(await p.evaluate(`document.querySelectorAll('.welcome-research-card').length`),1,'one Research workspace replaces overlapping hub cards');
  assert.equal(await p.evaluate(`document.querySelector('.welcome-research-card')?.textContent.includes('Saved work stays in this browser.')`),true,'saved notebook scope is explicit');
  assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('.workspace-actions a')].map(link=>({href:link.getAttribute('href'),label:link.textContent.trim()}))`),[
    {href:'/compare?what=years',label:'Compare years'},{href:'/data-library',label:'Source data'},{href:'/labs/notebook#saved-title',label:'Saved work'},
  ],'research actions lead directly to existing work');
  assert.equal(await p.evaluate(`document.querySelectorAll('.living-welcome video,.living-welcome .motion-portal').length`), 0, 'the welcome does not mount retired footage players');
  assert.equal(await p.evaluate(`document.querySelector('.welcome-preview-brief')`), null, 'category browsing has no floating glimpse card');
  await p.wait(`[...document.querySelectorAll('.living-welcome .topic-callout')].every(card=>Number(getComputedStyle(card).opacity)>=.98)`, 'card arrival completes before geometry checks');
}

// Close Layers through its visible control when the next scenario needs the
// full map. The compact layer sheet itself keeps the background interactive.
async function leaveCompactLayers(p) {
  if (!await p.evaluate(`!!document.querySelector('[aria-label="Map layers"][aria-hidden="false"]')`)) return;
  await p.evaluate(`document.querySelector('[aria-label="Close Explorer navigation"]').focus()`);
  assert.equal(await p.evaluate(`document.activeElement?.getAttribute('aria-label')`), 'Close Explorer navigation', 'the visible Layers close control owns keyboard focus');
  await p.key('Enter', 'Enter', 13);
  await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true' && !!document.querySelector('.guide-trigger') && !document.querySelector('.guide-trigger').closest('[inert], [aria-hidden="true"]')`, 'Layers closes and releases background controls');
  await p.wait(`!!document.activeElement?.closest('#map-canvas')`, 'the completed Layers close handoff restores map focus');
}

async function revealControl(p, selector) {
  await p.evaluate(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),root=node.closest('.living-welcome'),card=node.closest('.topic-choice');if(root?.dataset.carousel==='true'&&root.dataset.fullscreen!=='true'&&card)card.scrollIntoView({block:'nearest',inline:'center',behavior:'instant'});else node.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});})()`);
  try {
  await p.wait(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),r=node?.getBoundingClientRect(),root=document.querySelector('.explorer-guide.living-welcome')?.getBoundingClientRect();return r&&root&&r.width>=44&&r.height>=44&&r.left>=root.left-.5&&r.right<=root.right+.5&&r.top>=root.top-.5&&r.bottom<=root.bottom+.5&&node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`, 'real control is visible, full-sized and hit-testable: '+selector);
  } catch (error) {
    const geometry=await p.evaluate(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),r=node?.getBoundingClientRect(),hit=r?document.elementFromPoint(r.left+r.width/2,r.top+r.height/2):null;return {selector:${JSON.stringify(selector)},rect:r?.toJSON(),hit:hit?.outerHTML.slice(0,400),ancestors:[node?.closest('.welcome-preferences'),node?.closest('.welcome-toolbar'),node?.closest('.welcome-heading-row'),document.querySelector('.welcome-focus')].filter(Boolean).map(e=>({class:e.className,rect:e.getBoundingClientRect().toJSON(),z:getComputedStyle(e).zIndex,position:getComputedStyle(e).position,transform:getComputedStyle(e).transform}))};})()`);
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`unreachable-${selector.replace(/[^a-z0-9-]/gi,'_')}.png`),Buffer.from(shot.data,'base64'));}
    throw new Error(error.message+'; target geometry: '+JSON.stringify(geometry));
  }
  await p.wait(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),root=node.closest('.living-welcome'),card=node.closest('.topic-choice');return !card||root.dataset.carousel!=='true'||root.dataset.fullscreen==='true'||root.dataset.centeredTopic===card.dataset.carouselTopic;})()`, 'scrollable card selection settles before input: '+selector);
  return p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
}

// Source inspection can be restored from an earlier combined map without a
// homepage card. The visible Options action clears every saved topic safely.
async function clearChoices(p) {
  if(await p.evaluate(`document.querySelector('.living-welcome')?.dataset.selectedCount==='0'`))return;
  await revealControl(p,'.welcome-preferences > summary');
  await p.evaluate(`document.querySelector('.welcome-preferences > summary').focus()`);
  if(!await p.evaluate(`document.querySelector('.welcome-preferences').open`))await p.key('Enter','Enter',13);
  const selector='[aria-label="Clear selected maps"]';
  await revealControl(p,selector);await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.living-welcome')?.dataset.selectedCount==='0'&&!document.querySelector('.selection-open')&&!document.querySelector('.topic-add[aria-pressed="true"]')&&document.activeElement===document.querySelector('.welcome-preferences > summary')`,'all choices clear without navigation and focus returns to Options');
  await p.key('Enter','Enter',13);
  await p.wait(`!document.querySelector('.welcome-preferences').open`,'selection cleanup leaves its disclosure closed');
}

async function openCategoryPreview(p,id){
  const opener='.topic-preview-'+(id==='evidence'?'weather':id);
  await revealControl(p,opener);await p.evaluate(`document.querySelector(${JSON.stringify(opener)}).focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.living-welcome')?.dataset.fullscreen==='true'`,'explicit Preview opens the shared category stage');
  if(id==='evidence'){
    const selector='.welcome-rail-card[data-topic="evidence"]';
    await revealControl(p,selector);await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);
  }
  await p.wait(`document.querySelector('.domain-stage')?.dataset.topic===${JSON.stringify(id)}`,'the full rail retains the '+id+' capability');
  return opener;
}

// Tools now live in Browse, leaving the opened map uncovered. Use the same
// visible catalogue route as a visitor; never force the collapsed dock open.
async function openCategoryTool(p, title) {
  const enter = async selector => {
    await p.evaluate(`(() => { const node=document.querySelector(${JSON.stringify(selector)}); node.scrollIntoView({block:'center',behavior:'instant'}); node.focus(); })()`);
    await p.key('Enter','Enter',13);
  };
  if (!await p.evaluate(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`)) {
    if (await p.evaluate(`innerWidth<=1100`)) {
      await enter('.map-dock-map-menu > summary');
      await enter('.map-dock-menu-quick button:nth-child(2)');
    } else await enter('.map-dock-actions > button:nth-child(2)');
  }
  await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`, 'editable Layers opened');
  await enter('[data-layer-view="official"]');
  if(!await p.evaluate(`document.querySelector('.layer-topic-details').open`))await enter('.layer-topic-details > summary');
  await p.wait(`!![...document.querySelectorAll('.category-capabilities button')].find(button=>button.querySelector('strong')?.textContent===${JSON.stringify(title)})`, 'requested category tool available');
  await p.evaluate(`(()=>{const node=[...document.querySelectorAll('.category-capabilities button')].find(button=>button.querySelector('strong')?.textContent===${JSON.stringify(title)});node.scrollIntoView({block:'center',behavior:'instant'});node.focus();})()`);
  await p.key('Enter','Enter',13);
  await p.wait(`!!document.querySelector('.category-map-dock') && !document.activeElement?.closest('[inert]')`, 'tool opens on the existing map');
}

async function openMapNotes(p) {
  await revealControl(p,'.welcome-preferences > summary');
  await p.evaluate(`document.querySelector('.welcome-preferences > summary').focus()`);
  if (!await p.evaluate(`document.querySelector('.welcome-preferences').open`)) await p.key('Enter','Enter',13);
  await revealControl(p,'.welcome-map-notes');
  await p.evaluate(`document.querySelector('.welcome-map-notes').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`, 'visible Map notes opens with close focused');
}

// Explicit Preview opens the optional stage; selected cards use Open my map.
async function openStageNotes(p) {
  await p.wait(`document.querySelector('.living-welcome')?.dataset.cinematic==='true'`, 'category takes the stage');
  const selector='.welcome-layer-demo-actions button:last-child';
  await revealControl(p,selector);
  await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  await p.key('Enter','Enter',13);
  await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`, 'source notes own focus');
}
async function returnStage(p) {
  await p.evaluate(`document.querySelector('.welcome-preview-expand').focus()`);
  await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.living-welcome')?.dataset.cinematic==='false'`, 'category grid restored');
}

const origin = new URL(process.env.KFM_NODE_TEST_ORIGIN ?? 'http://127.0.0.1:5182');
assert.equal(origin.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname), 'fixtures must never target a hosted service');
assert.equal(origin.pathname, '/');
assert.equal(origin.search, '');
assert.equal(origin.username + origin.password, '');
const chrome = process.env.KFM_TEST_CHROME ?? 'google-chrome';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Native geometry fixture: use the actual stateless dock component and production
// CSS without depending on provider tiles or activating any source.
for (const [width, height] of [[320, 568], [390, 844], [568, 320], [760, 700], [1440, 900]]) {
  test(`category dock controls remain unobscured at ${width}x${height}`, { timeout: 30000 }, async t => {
    const { createRequire } = await import('node:module');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const dock = {}, shared = {}, looks = {}, packages = createRequire(import.meta.url);
    for (const [file, target] of [['category-dock-shared', shared], ['category-map-dock', dock]])
      new Function('exports', 'require', ts.transpileModule(await readFile(`app/${file}.tsx`, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText)(target, name => name === './category-dock-shared' ? shared : packages(name));
    new Function('exports', ts.transpileModule(await readFile('app/category-maps.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText)(looks);
    const css = await readFile('app/globals.css', 'utf8') + await readFile('app/category-map-dock.css', 'utf8') + await readFile('app/kansas-sky.css', 'utf8');
    const b = await browser(t), { targetId } = await b.call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await b.call('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params = {}) => b.call(method, params, sessionId);
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    await call('Network.setBlockedURLs', { urls: ['*'] });
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const { frameTree } = await call('Page.getFrameTree');
    for (const topic of ['aviation', 'government']) for (const mode of ['2d', 'terrain', 'globe']) {
      const markup = renderToStaticMarkup(createElement(dock.CategoryMapDock, {
        look: looks.CATEGORY_MAPS[topic], mode, depth: 2.5, azimuth: 235, terrainAvailable: true,
      }));
      const header = height < 500 ? 62 : width < 800 ? 126 : 110;
      await call('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body style="margin:0"><main class="map-stage" style="position:relative;margin-top:${header}px;height:calc(100dvh - ${header + 28}px)">${markup}<nav class="map-mobile-actions" data-sky="${topic === 'aviation'}">${topic === 'aviation' ? '<button class="sky-mobile-launch">Aircraft</button>' : ''}<button>Map layers<b>6</b></button><button>Topics<b>1</b></button><button>Time<b>2026</b></button><button>Style</button></nav></main></body></html>` });
      const selectors = ['.category-map-dock-close', ...[1, 2, 3].map(n => `.category-map-dock-modes button:nth-child(${n})`), ...[1, 2].map(n => `.category-map-dock-actions button:nth-child(${n})`)];
      if (mode !== 'globe') selectors.push('.category-map-dock-range input');
      for (const selector of selectors) {
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})`);
        const at = await evaluate(`(() => {const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),body:document.documentElement.scrollWidth};})()`);
        assert.ok(at.x > 0 && at.x < width && at.y > 0 && at.y < height, `${topic} ${mode}: ${selector} in viewport`);
        assert.ok(at.hit, `${topic} ${mode}: ${selector} is not covered by map navigation`);
        assert.ok(at.body <= width + 1, 'no document horizontal overflow');
      }
    }
  });
}

for (const [width, height] of [[681, 468], [390, 844]]) {
  test(`category notice clears the mobile map actions at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/?motion=off');
    await readyWelcome(p);
    const topic = '.topic-engineering';
    await revealControl(p, topic);

    // Measure the real notice when it commits, before its timer can clear it.
    await p.evaluate(`(() => {
      const notice = document.querySelector('.toast');
      const sample = new MutationObserver(() => {
        if (notice.dataset.visible !== 'true' || !notice.textContent.startsWith('Structures in relief opened')) return;
        const actions = document.querySelector('[aria-label="Mobile map actions"]');
        const style = getComputedStyle(notice);
        window.__kfmCategoryNoticeGeometry = {
          viewport: { width: innerWidth, height: innerHeight },
          notice: notice.getBoundingClientRect().toJSON(),
          actions: actions.getBoundingClientRect().toJSON(),
          actionsVisible: getComputedStyle(actions).visibility === 'visible',
          welcomeClosed: !document.querySelector('.living-welcome'),
          opacity: Number(style.opacity),
          pointerEvents: style.pointerEvents,
          role: notice.getAttribute('role'),
        };
        sample.disconnect();
      });
      sample.observe(notice, { attributes: true, attributeFilter: ['data-visible'], childList: true, characterData: true, subtree: true });
      document.querySelector(${JSON.stringify(topic)}).focus({ preventScroll: true });
    })()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait('!!window.__kfmCategoryNoticeGeometry', 'the real category notice was measured while visible');
    const geometry = await p.evaluate('window.__kfmCategoryNoticeGeometry');
    t.diagnostic(JSON.stringify(geometry));
    assert.deepEqual(geometry.viewport, { width, height });
    assert.ok(geometry.welcomeClosed && geometry.actionsVisible && geometry.actions.height > 0, 'category entry reveals the mobile actions');
    assert.equal(geometry.role, 'status');
    assert.equal(geometry.opacity, 1, 'the notice is immediately readable');
    assert.equal(geometry.pointerEvents, 'none', 'the notice leaves pointer input available');
    assert.ok(geometry.notice.top >= 0 && geometry.notice.height > 0, 'the notice is within the viewport');
    assert.ok(geometry.notice.bottom <= geometry.actions.top, 'the notice leaves the mobile action row unobscured');
  });
}

// A timed notice must not wait for compositor frames to become legible. Use
// the real SSR element and production CSS, committing its visible state and
// reading the result in one task before any animation frame can run.
for (const width of [1280, 390]) {
  test(`timed completion notices are immediately readable at ${width}px`, { timeout: 30000 }, async t => {
    const response = await fetch(new URL('/?map=expert', origin));
    assert.equal(response.status, 200);
    const markup = (await response.text()).match(/<div class="toast"[^>]*>[\s\S]*?<\/div>/)?.[0];
    assert.ok(markup, 'use the actual Explorer notice element from server rendering');
    const css = await readFile('app/globals.css', 'utf8');
    const b = await browser(t, 'default'), { targetId } = await b.call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await b.call('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params = {}) => b.call(method, params, sessionId);
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    await call('Network.setBlockedURLs', { urls: ['*'] });
    await call('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false });
    const { frameTree } = await call('Page.getFrameTree');
    await call('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${markup}</body></html>` });
    for (const message of ['Add two different line points, then finish the profile.', 'Screen measurement finished locally; it is not survey or evidence', 'Screen measurement finished locally; it is not survey or evidence']) {
      const result = await call('Runtime.evaluate', { returnByValue: true, expression: `(() => {
        const toast = document.querySelector('.toast');
        toast.dataset.visible = 'false'; toast.textContent = '';
        const hiddenOpacity = Number(getComputedStyle(toast).opacity);
        toast.textContent = ${JSON.stringify(message)}; toast.dataset.visible = 'true';
        const style = getComputedStyle(toast), rect = toast.getBoundingClientRect();
        return { hiddenOpacity, opacity: Number(style.opacity), text: toast.textContent, role: toast.getAttribute('role'), live: toast.getAttribute('aria-live'), pointerEvents: style.pointerEvents, bounds: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } };
      })()` });
      assert.equal(result.exceptionDetails, undefined);
      const state = result.result.value;
      assert.equal(state.hiddenOpacity, 0, 'cleared notices do not linger while rendering is busy');
      assert.equal(state.opacity, 1, 'new notices are fully readable before another animation frame');
      assert.equal(state.text, message);
      assert.equal(state.role, 'status'); assert.equal(state.live, 'polite');
      assert.equal(state.pointerEvents, 'none', 'the notice never intercepts map input');
      assert.ok(state.bounds.left >= 0 && state.bounds.right <= width && state.bounds.top >= 0 && state.bounds.bottom <= 844, 'the whole notice remains within the viewport');
    }
  });
}

test('category evidence summary keeps source qualifications readable on its paper card', { timeout: 30000 }, async t => {
  const b = await browser(t), { targetId } = await b.call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.call('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params = {}) => b.call(method, params, sessionId);
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['*'] });
  const { frameTree } = await call('Page.getFrameTree');
  const globals = await readFile('app/globals.css', 'utf8'), paper = await readFile('app/research.module.css', 'utf8'), facts = await readFile('app/evidence-summary.css', 'utf8');
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  for (const css of [globals + paper + facts, globals + facts + paper]) {
    await call('Page.setDocumentContent', { frameId: frameTree.frame.id, html: `<!doctype html><html><head><style>${css}</style></head><body><section class="summary"><h3>Selected record</h3><dl class="drawer-facts"><div><dt>Source &amp; limits</dt><dd><strong>U.S. Census Bureau</strong> · From the source · no KFM EvidenceBundle<p>Dated source context. Missing coverage does not establish clearance.</p></dd></div></dl></section></body></html>` });
    const result = await call('Runtime.evaluate', { expression: `({background:getComputedStyle(document.querySelector('.summary')).backgroundColor,colors:[...document.querySelectorAll('.drawer-facts dt,.drawer-facts dd,.drawer-facts dd strong,.drawer-facts dd p')].map(e=>getComputedStyle(e).color)})`, returnByValue: true });
    assert.equal(result.exceptionDetails, undefined);
    const { background, colors } = result.result.value;
    for (const color of colors) {
      const a = luminance(color), c = luminance(background), contrast = (Math.max(a, c) + .05) / (Math.min(a, c) + .05);
      assert.ok(contrast >= 4.5, `${color} on ${background}: contrast ${contrast.toFixed(2)} must be at least 4.5`);
    }
  }
});

// CI renders WebGL in SwiftShader, where each welcome map style switch compiles its
// shaders synchronously and holds the page's main thread for 2-5 s. The desktop
// journey switches through every domain, so a call can queue behind two or
// three switches; the test's own timeout still bounds the whole journey.
const CDP_CALL_TIMEOUT_MS = 60000;

async function browser(t, graphics = 'swiftshader') {
  assert.ok(['swiftshader', 'default', 'disabled'].includes(graphics));
  const profile = await mkdtemp(join(tmpdir(), 'kfm-guide-browser-'));
  const child = spawn(chrome, [
    '--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-dev-shm-usage',
    ...(graphics === 'swiftshader' ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : []),
    ...(graphics === 'disabled' ? ['--disable-webgl'] : []),
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let stderr = '', sequence = 0, buffer = '', closed = false;
  const pending = new Map(), listeners = new Set(), checks = [];
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-12000); });
  const failPending = error => { closed = true; for (const entry of pending.values()) entry.reject(error); pending.clear(); };
  child.on('error', failPending);
  child.on('exit', code => failPending(new Error(`Chrome exited ${code}: ${stderr}`)));
  child.stdio[4].on('data', chunk => {
    buffer += chunk.toString();
    let index;
    while ((index = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, index)); buffer = buffer.slice(index + 1);
      if (message.id) {
        const item = pending.get(message.id); if (!item) continue;
        pending.delete(message.id);
        if (message.error) item.reject(new Error(JSON.stringify(message.error)));
        else item.resolve(message.result);
      } else for (const listener of listeners) listener(message);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (closed) { reject(new Error(`Chrome unavailable: ${stderr}`)); return; }
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method} ${String(params.expression ?? '').slice(0, 240)}; ${stderr}`)); }, CDP_CALL_TIMEOUT_MS);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  t.after(async () => {
    try { for (const check of checks) await check(); } finally {
      try { await call('Browser.close'); } catch { child.kill(); }
      if (child.exitCode === null) await Promise.race([new Promise(resolve => child.once('exit', resolve)), pause(2000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
      await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  });
  t.diagnostic(JSON.stringify(await call('Browser.getVersion')));
  return { call, listeners, checks };
}

async function pageSession(b, width, height, networkOptions = {}) {
  const { targetId } = await b.call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await b.call('Target.attachToTarget', { targetId, flatten: true });
  let navigation = 0, holdScene = false;
  const heldSceneRequests = [];
  const call = (method, params = {}) => {
    if (method === 'Page.navigate' || method === 'Page.reload') navigation++;
    return b.call(method, params, sessionId);
  };
  const interceptions = createInterceptionErrorTracker();
  b.checks.push(() => interceptions.assertHealthy());
  const listener = message => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Network.loadingFailed') interceptions.loadingFailed(message.params);
    if (message.method === 'Network.requestWillBeSent') interceptions.requestWillBeSent(message.params);
    if (message.method === 'Page.frameNavigated') interceptions.frameNavigated(message.params);
    if (message.method === 'Page.frameNavigated' && !message.params.frame.parentId) navigation++;
    if (message.method !== 'Fetch.requestPaused') return;
    const requestNavigation = navigation;
    void (async () => {
      const { requestId, request } = message.params, url = new URL(request.url);
      if (await networkOptions.intercept?.(message.params, call)) return;
      if (holdScene && url.origin === origin.origin && /\/assets\/map-engine-[^/]+\.js$/.test(url.pathname)) {
        heldSceneRequests.push(requestId);
      } else if (url.origin === origin.origin && url.pathname.startsWith('/api/') && url.pathname !== '/api/build') {
        await call('Fetch.fulfillRequest', { requestId, responseCode: 503, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"error":"Isolated navigation test: provider unavailable"}').toString('base64') });
      } else await call('Fetch.continueRequest', { requestId });
    })().catch(error => {
      interceptions.failed(error, {
        requestNavigation, navigation, networkId: message.params.networkId,
        url: message.params.request.url,
      });
    });
  };
  b.listeners.add(listener);
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setCacheDisabled', { cacheDisabled: true });
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await (networkOptions.isolate ?? isolateBrowserNetwork)(call, origin, {
    ...networkOptions,
    // Synthetic provider/renderer fixtures keep their explicit interception.
    // Ordinary navigation returns its unavailable API fixture before network I/O.
    unavailableApis: !networkOptions.intercept,
  });
  await networkOptions.setup?.(call);
  const evaluate = async expression => {
    await interceptions.assertHealthy();
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    await interceptions.assertHealthy();
    return result.result.value;
  };
  const wait = async (expression, label) => {
    const deadline = Date.now() + (networkOptions.waitTimeoutMs ?? 20000);
    while (Date.now() < deadline) {
      await interceptions.assertHealthy();
      if (await evaluate(`Boolean(${expression})`)) return;
      await pause(50);
    }
    throw new Error(`${label}: ${await evaluate(`JSON.stringify({url:location.href,history:{entry:history.state?.kfmExplorerEntry,welcome:history.state?.kfmExplorerWelcome,topic:new URLSearchParams(history.state?.kfmExplorerView).get('topic'),topics:new URLSearchParams(history.state?.kfmExplorerView).get('topics'),length:history.length}, guide:!!document.querySelector('.explorer-guide'), topic:document.querySelector('[aria-label="Layer topic"]')?.value, geometry:[...document.querySelectorAll('.living-welcome,.welcome-map-attribution,.welcome-map-attribution .maplibregl-ctrl-attrib,.discovery-field')].map(e=>({class:e.className,rect:e.getBoundingClientRect().toJSON(),scrollLeft:e.scrollLeft})), active:document.activeElement?.outerHTML.slice(0,300), welcome:(()=>{const root=document.querySelector('.explorer-guide.living-welcome'),map=document.querySelector('.map-stage>.map-canvas');return root?{renderer:root.dataset.renderer,immersive:root.dataset.immersive,scene:root.querySelector('.domain-stage')?.dataset.topic,mapOpacity:map?getComputedStyle(map).opacity:null,focusedClass:document.activeElement?.className,focusVisible:document.activeElement?.matches(':focus-visible'),cards:[...root.querySelectorAll('.topic-callout')].map(card=>({classes:card.className,opacity:getComputedStyle(card).opacity,focusVisible:card.matches(':focus-visible'),hovered:card.matches(':hover'),pointerEvents:getComputedStyle(card).pointerEvents}))}:null;})()})`)}`);
  };
  const key = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode, modifiers });
    if (key === 'Enter') await call('Input.dispatchKeyEvent', { type: 'char', key, code, windowsVirtualKeyCode, text: '\r' });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
  };
  // The address opens the map itself. A plain address here asks for the welcome, unless the caller wants
  // the bare map ('1') or puts back a saved view that has nothing to do with it.
  const open = async (path, preference = null, setup = '') => {
    if (preference === null && ['/', '/?motion=off'].includes(path) && !setup.includes('kfmExplorerView')) path = path === '/' ? '/?welcome=1' : `${path}&welcome=1`;
    await call('Storage.clearDataForOrigin', { origin: origin.origin, storageTypes: 'local_storage' });
    // Repeated Page.navigate('/') may reload the same history entry. A clean
    // startup must clear its saved view as well as local storage.
    const { identifier } = await call('Page.addScriptToEvaluateOnNewDocument', { source: `history.replaceState({},''); ${setup}` });
    // A plain visit to '/' is met by the opening view; '/?' is the map itself.
    await call('Page.navigate', { url: new URL(path === '/' ? '/?' : path, origin).href });
    await wait(`document.querySelector('.map-chrome-dock') && history.state?.kfmExplorerView`, 'hydrated URL restoration');
    await call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await pause(150);
  };
  const unobstructed = async selector => {
    assert.equal(await evaluate(`!!document.querySelector('.explorer-guide')`), false, 'intentional destination must not be covered by welcome');
    await wait(`(() => {const e=document.querySelector(${JSON.stringify(selector)});return e && !e.closest('[inert], [aria-hidden="true"]') && e.getBoundingClientRect().width > 0;})()`, 'destination visible and interactive');
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await key('Tab', 'Tab', 9);
    assert.equal(await evaluate(`!!document.activeElement?.closest('[inert], [aria-hidden="true"], .explorer-guide')`), false, 'Tab reaches an available control');
  };
  const holdSceneModule = () => {
    assert.equal(networkOptions.interceptScene, true, 'delayed-scene cases must opt into engine interception');
    holdScene = true;
  };
  const waitForSceneModule = async () => {
    const deadline = Date.now() + 20000;
    while (!heldSceneRequests.length && Date.now() < deadline) await pause(25);
    assert.ok(heldSceneRequests.length, 'scene request starts while the welcome is usable');
  };
  const releaseSceneModule = async () => {
    assert.ok(heldSceneRequests.length, 'the real lazy welcome map engine was intercepted');
    holdScene = false;
    for (const requestId of heldSceneRequests.splice(0)) await call('Fetch.continueRequest', { requestId });
  };
  const documentAfter = (href, action) => waitForTopDocument({ listeners: b.listeners, sessionId, call, href, action, timeoutMs: networkOptions.waitTimeoutMs ?? 20000 });
  return { call, evaluate, wait, key, open, unobstructed, holdSceneModule, waitForSceneModule, releaseSceneModule, documentAfter };
}

// Read the actual outer content scroller. This never changes document styles,
// appends spacers, or scrolls a destination programmatically.
function labsScrollState(selector = 'main') {
  return `(()=>{
    const scope=document.querySelector(${JSON.stringify(selector)});if(!scope)return null;
    let scroller=scope;
    while(scroller&&scroller!==document.body&&!/auto|scroll/.test(getComputedStyle(scroller).overflowY))scroller=scroller.parentElement;
    if(!scroller||scroller===document.body)scroller=document.scrollingElement;
    // The shared site links follow main and are the page's last content. On a
    // short screen they fill the final view, so End must bring them into it.
    const areas=[scope,...(scope.matches('main')?document.querySelectorAll('[data-site-footer]'):[])];
    const leaves=areas.flatMap(area=>[...area.querySelectorAll('a,p,li,small,button,summary')]).filter(e=>e.checkVisibility()&&e.getClientRects().length&&(!e.closest('details:not([open])')||e.tagName==='SUMMARY'));
    const candidates=leaves.map(e=>{
      const r=e.getBoundingClientRect();let top=r.top,bottom=r.bottom;
      for(let parent=e.parentElement;parent&&parent!==scroller&&parent!==document.body;parent=parent.parentElement){
        if(/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowY)){const clip=parent.getBoundingClientRect();top=Math.max(top,clip.top);bottom=Math.min(bottom,clip.bottom);}
      }
      return{e,top,bottom};
    }).filter(({top,bottom})=>bottom>top);
    // Unequal footer columns can end in a different order from their DOM.
    // Nested table clipping is retained; only the outer reading viewport may
    // hide this terminal content before the user scrolls down to it.
    const fallback=scope.getBoundingClientRect(),last=candidates.sort((a,b)=>a.bottom-b.bottom).at(-1)||{e:scope,top:fallback.top,bottom:fallback.bottom};
    const root=scroller===document.scrollingElement,rect=root?{top:0,bottom:innerHeight,left:0,right:innerWidth}:scroller.getBoundingClientRect();
    return{url:location.href,scope:${JSON.stringify(selector)},tag:scroller.tagName,className:scroller.className,overflowY:getComputedStyle(scroller).overflowY,bodyOverflow:getComputedStyle(document.body).overflowY,top:scroller.scrollTop,max:Math.max(0,scroller.scrollHeight-scroller.clientHeight),clientHeight:scroller.clientHeight,scrollHeight:scroller.scrollHeight,viewport:{width:innerWidth,height:innerHeight},rect:{top:rect.top,bottom:rect.bottom,left:rect.left,right:rect.right},tail:{tag:last.e.tagName,text:last.e.textContent.slice(0,180),top:last.top,bottom:last.bottom},horizontalOverflow:document.documentElement.scrollWidth>innerWidth+1};
  })()`;
}

async function labsScrollSettled(p, selector, label) {
  // Chromium can discard End during an in-flight native PageDown animation.
  // Observe the actual movement; do not disable animation, change styles or
  // position the scroller to manufacture an independent keyboard result.
  const settled = await p.evaluate(`new Promise((resolve, reject) => {
    let scroller = document.querySelector(${JSON.stringify(selector)});
    while (scroller && scroller !== document.body && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!scroller || scroller === document.body) scroller = document.scrollingElement;
    const began = performance.now();
    let last = [scroller.scrollTop, scroller.scrollLeft, scroller.scrollHeight, scroller.clientHeight], changedAt = began;
    function check() {
      const now = performance.now(), current = [scroller.scrollTop, scroller.scrollLeft, scroller.scrollHeight, scroller.clientHeight];
      if (current.some((value, index) => value !== last[index])) { last = current; changedAt = now; }
      if (now - changedAt >= 150) { resolve({ top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight }); return; }
      if (now - began > 8000) { reject(new Error('Native reading scroll did not settle')); return; }
      requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  })`);
  assert.ok(Number.isFinite(settled.top) && Number.isFinite(settled.max), label + ': the native reading movement settles before the next independent input');
}

async function labsScrollEvidence(p, name, states) {
  if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return;
  await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
  const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, name + '.png'), Buffer.from(shot.data, 'base64'));
  await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, name + '.json'), JSON.stringify(states, null, 2));
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`science context handoff keeps area and calendar at ${width}px`, { timeout: 90000 }, t =>
    scienceContextHandoffBrowser(t, { browser, pageSession, origin, width, height }));
  test(`labs snapshot recovery without reload at ${width}px`, { timeout: 90000 }, t =>
    labsSnapshotRecovery(t, { browser, pageSession, origin, width, height }));
  test(`labs scroll: source desk restores archive pages and exact view at ${width}px`, { timeout: 120000 }, t =>
    sourceDeskContinuity(t, { browser, pageSession, origin, width, height }));
  test(`labs scroll: retained pollen core charts, exports and report replay at ${width}px`, { timeout: 160000 }, t =>
    pollenCoreBrowser(t, { browser, pageSession, origin, width, height }));
  test(`labs scroll: retained harvest ledger, native exports and report replay at ${width}px`, { timeout: 160000 }, t =>
    harvestHistoryBrowser(t, { browser, pageSession, origin, width, height }));
  test(`labs scroll: integrated supporting investigations create one source-bound report at ${width}px`, { timeout: 160000 }, t =>
    researchIntegrationBrowser(t, { browser, pageSession, origin, width, height }));
  test(`labs scroll: Newspaper Pulse restores its comparison after archive Back at ${width}px`, { timeout: 90000 }, async t => {
    const b = await browser(t, 'default'), p = await pageSession(b, width, height);
    await p.call('Page.navigate', { url: new URL('/labs/newspaper-pulse', origin).href });
    const topic = `[...document.querySelectorAll('[aria-labelledby="pulse-topics"] button')].find(button=>button.textContent.includes('Health & medicine'))`;
    await p.wait(`(${topic}) && typeof window.__VINEXT_RSC_NAVIGATE__==='function'`, 'the rendered Newspaper Pulse topic is ready');
    await labsCardClick(p, topic);
    await p.wait(`(${topic})?.getAttribute('aria-pressed')==='true'`, 'Health & medicine applies its own comparison');
    const issue = `document.querySelector('[aria-labelledby="pulse-source-pages"] select')`;
    await p.evaluate(`document.querySelector('[aria-labelledby="pulse-source-pages"]').closest('details').open = true`);
    const filter = `document.querySelector('[aria-labelledby="pulse-source-pages"] input[type="checkbox"]')`;
    const preserved = `(${topic})?.getAttribute('aria-pressed')==='true' && (${issue})?.value==='1900-01-04' && (${filter})?.checked===false && document.querySelectorAll('[aria-labelledby="pulse-source-pages"] li').length===12`;
    await p.evaluate(`(${issue}).focus()`);
    await p.key('End', 'End', 35);
    await p.evaluate(`(${filter}).focus()`);
    await p.key(' ', 'Space', 32);
    await p.wait(preserved, 'the 1900 issue shows all its original source-page links');
    const archive = `document.querySelector('[aria-labelledby="pulse-source-pages"] a[href^="/data-library?q=hospital&"]')`;
    await labsCardClick(p, archive);
    await p.wait(`location.pathname==='/data-library' && new URLSearchParams(location.search).get('from')==='1900' && !!document.querySelector('#archive-search-title')`, 'the actual archive receives the selected issue year');
    await p.evaluate('history.back()');
    await p.wait(`location.pathname==='/labs/newspaper-pulse' && ${preserved}`, 'Back restores the applied comparison, issue and page filter');
  });
}

// Pages come from the site's own sitemap, so a new public page is covered without editing this list.
for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`labs scroll: every public page can be read past its first screen at ${width}x${height}`, { timeout: 240000 }, async t => {
    const sitemap = await (await fetch(new URL('/sitemap.xml', origin))).text();
    const listed = [...sitemap.matchAll(/<loc>https:\/\/[^/<]+([^<]*)<\/loc>/g)].map(match => match[1]).filter(path => path !== '/');
    const counties = listed.filter(path => path.startsWith('/counties/'));
    const paths = [...listed.filter(path => !path.startsWith('/counties/')), counties[0]];
    assert.ok(counties.length === 105 && paths.includes('/about') && paths.length > 40, 'the sitemap lists the public pages');
    const b = await browser(t, 'default'), p = await pageSession(b, width, height), stuck = [];
    // Total scroll offset of the document and any page-sized scroll container.
    const position = `[document.scrollingElement,...document.querySelectorAll('body *')].reduce((sum,e)=>sum+(e===document.scrollingElement||e.clientHeight>innerHeight/2?e.scrollTop:0),0)`;
    for (const path of paths) {
      const url = new URL(path, origin).href;
      await p.documentAfter(url, () => p.call('Page.navigate', { url }));
      await p.wait(`document.readyState==='complete'&&!!document.querySelector('h1')`, `${path} is loaded`);
      const overflows = await p.evaluate(`document.scrollingElement.scrollHeight>innerHeight+20`);
      if (!overflows || path === '/observatory') continue; // The Event Observatory is a full-screen workspace.
      const before = await p.evaluate(position);
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: height / 2 });
      await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 4, y: height / 2, deltaX: 0, deltaY: 300 });
      let moved = false; // A short allowance per page, so a site-wide lock reports every page instead of timing out.
      for (let attempt = 0; attempt < 30 && !moved; attempt++) { moved = await p.evaluate(`${position}>${before}+5`); if (!moved) await new Promise(resolve => setTimeout(resolve, 50)); }
      if (!moved) stuck.push(path);
    }
    assert.deepEqual(stuck, [], 'pages taller than the screen that a mouse wheel cannot move');
  });
}

for (const [width, height] of [[1440, 900], [390, 844], [568, 320]]) {
  test(`labs scroll: River Flow responds to wheel, PageDown and End at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t, 'default'), p = await pageSession(b, width, height), states = [];
    try {
      const catalogURL = new URL('/science?show=charts', origin).href;
      await p.documentAfter(catalogURL, () => p.call('Page.navigate', { url: catalogURL }));
      const card = '.kfm-record-card a[href="/labs/river-flow"]';
      await p.wait(`Object.keys(document.querySelector(${JSON.stringify(card)})||{}).some(k=>k.startsWith('__reactProps$'))`, 'the registry-backed River Flow card is hydrated');
      // Guide lenses use native links. Wait for the exact replacement document
      // before calling Runtime.evaluate in its new renderer context.
      await p.documentAfter(new URL('/labs/river-flow', origin).href, () => labsCardClick(p, `document.querySelector(${JSON.stringify(card)})`));
      await p.wait(`location.pathname==='/labs/river-flow'&&document.querySelector('main h1')?.textContent==='How much water do these rivers carry?'&&[...document.querySelectorAll('main button')].some(e=>e.textContent==='Download daily CSV'&&!e.disabled)`, 'the actual River Flow source comparison is ready');
      const state = labsScrollState();
      const initial = await p.evaluate(state); states.push({ phase: 'initial', ...initial });
      assert.ok(initial.max > height / 2, 'real River Flow content extends beyond the viewport');
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 8, y: height / 2 });
      await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 8, y: height / 2, deltaX: 0, deltaY: 320 });
      await p.wait(`(${state}).top>${initial.top}+10`, 'ordinary wheel input advances the actual River Flow page');
      states.push({ phase: 'wheel', ...await p.evaluate(state) });
      await p.key('Tab', 'Tab', 9);
      await p.evaluate(`document.querySelector('main a').focus({preventScroll:true})`);
      await p.key('Home', 'Home', 36);
      await p.wait(`(${state}).top<=1`, 'native Home returns the reading area to its beginning');
      // Chrome drops a scroll key sent within a few milliseconds of the last scroll ending, on any page.
      await labsScrollSettled(p, 'main', 'River Flow Home');
      await p.key('PageDown', 'PageDown', 34);
      await p.wait(`(${state}).top>10`, 'native PageDown advances the actual reading area');
      await labsScrollSettled(p, 'main', 'River Flow PageDown');
      states.push({ phase: 'page-down', ...await p.evaluate(state) });
      await p.key('End', 'End', 35);
      await p.wait(`(()=>{const s=${state};return s.max-s.top<=2&&s.tail.bottom<=s.rect.bottom+2&&s.tail.bottom>s.rect.top;})()`, 'native End reaches the final real source or footer content');
      const final = await p.evaluate(state); states.push({ phase: 'end', ...final });
      assert.equal(final.horizontalOverflow, false);
      await labsScrollEvidence(p, `labs-scroll-river-flow-${width}x${height}`, states);
    } catch (error) {
      states.push({ phase: 'failure', state: await p.evaluate(labsScrollState()).catch(() => null), error: error.message });
      await labsScrollEvidence(p, `labs-scroll-river-flow-${width}x${height}-failure`, states);
      t.diagnostic(JSON.stringify(states)); throw error;
    }
  });
}

// Only the catalog may be revealed programmatically to activate its real card.
// All destination movement below comes from trusted wheel and keyboard input.
async function labsCardClick(p, expression) {
  await p.evaluate(`(${expression}).scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})`);
  await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const point = await p.evaluate(`(()=>{const e=${expression},r=e.getBoundingClientRect(),x=r.left+r.width/2,y=Math.max(1,Math.min(innerHeight-1,r.top+r.height/2));return{x,y,hit:e.contains(document.elementFromPoint(x,y)),width:r.width,height:r.height};})()`);
  assert.ok(point.hit && point.width > 0 && point.height > 0, 'a real catalog control receives the pointer');
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }) });
}

async function labsReadingInput(p, selector, label) {
  const state = labsScrollState(selector), phases = [];
  const initial = await p.evaluate(state);
  if (selector === '.story-lab-body') {
    assert.equal(await p.evaluate(`document.querySelector('.story-lab-body').getAttribute('role')`), 'region', 'modal reading content is a real named region');
    assert.equal(await p.evaluate(`document.querySelector('.story-lab-body').getAttribute('aria-label')`), label + ' content');
    if (label === 'River Memory' && initial.viewport.height === 320) {
      for (let tab = 0; tab < 8 && !await p.evaluate(`document.activeElement===document.querySelector('.story-lab-body')`); tab++) await p.key('Tab', 'Tab', 9);
      assert.equal(await p.evaluate(`document.activeElement===document.querySelector('.story-lab-body')`), true, 'native Tab reaches the real short-screen River Memory reading region');
      phases.push({ phase: 'native-tab-focus', ...await p.evaluate(state) });
      await p.key('Tab', 'Tab', 9);
      assert.equal(await p.evaluate(`document.activeElement?.matches('.story-lab-body .record-controls input[type="search"]')`), true, 'native Tab enters the real record-search control');
      await p.call('Input.insertText', { text: 'river' });
      await p.wait(`document.activeElement?.value==='river'`, 'native typing updates the actual record search');
      await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      await p.key('End', 'End', 35);
      const inputTop = (await p.evaluate(state)).top;
      assert.ok(inputTop > 1, 'Tab naturally reveals the nested input below the region beginning');
      await p.key('Home', 'Home', 36);
      assert.deepEqual(await p.evaluate(`({start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd,value:document.activeElement.value})`), { start: 0, end: 0, value: 'river' }, 'Home retains its native caret behavior inside a nested input');
      assert.equal((await p.evaluate(state)).top, inputTop, 'nested input Home does not invoke the reading-region reset');
      phases.push({ phase: 'native-input-home', ...await p.evaluate(state) });
      await p.key('End', 'End', 35);
      assert.deepEqual(await p.evaluate(`({start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd,value:document.activeElement.value})`), { start: 5, end: 5, value: 'river' }, 'End retains its native caret behavior inside a nested input');
      assert.equal((await p.evaluate(state)).top, inputTop, 'nested input End leaves the reading region at the same scroll position');
      phases.push({ phase: 'native-input-end', ...await p.evaluate(state) });
      await p.key('a', 'KeyA', 65, 2);
      await p.key('Backspace', 'Backspace', 8);
      await p.wait(`document.activeElement?.value===''`, 'native keys restore the original unfiltered records');
      await p.key('Tab', 'Tab', 9, 8);
      assert.equal(await p.evaluate(`document.activeElement===document.querySelector('.story-lab-body')`), true, 'native Shift+Tab returns to the existing reading region');
    }
  }
  const x = Math.max(2, initial.rect.left + 3), y = Math.max(1, Math.min(initial.viewport.height - 2, (Math.max(0, initial.rect.top) + Math.min(initial.viewport.height, initial.rect.bottom)) / 2));
  const readingClick = async () => {
    assert.equal(await p.evaluate(`(()=>{const hit=document.elementFromPoint(${x},${y});return !!hit&&!hit.closest('a,button,input,select,textarea,summary')&&(${JSON.stringify(selector)}!=='.story-lab-body'||!!hit.closest('.story-lab-body'));})()`), true, label + ': the actual passive reading area receives native input');
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', { type, x, y, ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }) });
    if (selector === '.story-lab-body') assert.equal(await p.evaluate(`document.activeElement===document.querySelector('.story-lab-body')`), true, 'native reading-area click focuses the existing region without a test focus shim');
  };
  await readingClick();
  await p.key('Home', 'Home', 36);
  await p.wait(`(${state}).top<=1`, label + ': native Home reaches the beginning');
  const start = await p.evaluate(state); phases.push({ phase: 'start', ...start });
  assert.ok(start.clientHeight > 0 && start.rect.bottom > start.rect.top, label + ': the reading area has positive height');
  assert.equal(start.horizontalOverflow, false, label + ': the page fits the viewport width');
  await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 320 });
  if (start.max > 1) {
    await p.wait(`(${state}).top>1`, label + ': ordinary wheel moves the actual reading area');
    await labsScrollSettled(p, selector, label);
  }
  else await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  phases.push({ phase: 'wheel', ...await p.evaluate(state) });
  await readingClick();
  await p.key('Home', 'Home', 36);
  await p.wait(`(${state}).top<=1`, label + ': Home resets before the independent keyboard check');
  await labsScrollSettled(p, selector, label);
  assert.ok((await p.evaluate(state)).top <= 1, label + ': Home remains settled before PageDown');
  const rapidEnd = label === 'County Pulse' && start.viewport.width === 1440 && start.max > 1;
  await p.key('PageDown', 'PageDown', 34);
  if (start.max > 1) {
    await p.wait(`(${state}).top>1`, label + ': native PageDown moves the reading area');
    if (!rapidEnd) await labsScrollSettled(p, selector, label);
  }
  phases.push({ phase: 'page-down', ...await p.evaluate(state) });
  if (rapidEnd) await p.evaluate(`document.addEventListener('keydown', event => {
    window.kfmRapidEndHandled = event.key === 'End' && event.target.matches('.story-lab-body') && event.defaultPrevented;
  }, {once:true})`);
  await p.key('End', 'End', 35);
  if (rapidEnd) assert.equal(await p.evaluate('window.kfmRapidEndHandled'), true, 'the focused reader handles End during a PageDown sequence');
  await p.wait(`(()=>{const s=${state};return s.max-s.top<=2&&s.tail.bottom<=Math.min(innerHeight,s.rect.bottom)+2&&s.tail.bottom>Math.max(0,s.rect.top);})()`, label + ': native End exposes the final real content');
  const end = await p.evaluate(state); phases.push({ phase: 'end', ...end });
  assert.equal(end.horizontalOverflow, false, label + ': reaching the end introduces no page overflow');
  return phases;
}

for (const [width, height] of [[1440, 900], [390, 844], [568, 320]]) {
  test(`labs scroll: every registry card and workspace remains readable at ${width}x${height}`, { timeout: 360000 }, async t => {
    const b = await browser(t, 'default'), p = await pageSession(b, width, height), results = [];
    const consumerErrors = [];
    const observeErrors = ({ method, params }) => {
      if (method === 'Runtime.exceptionThrown' || method === 'Runtime.consoleAPICalled' && params.type === 'error') {
        consumerErrors.push({ method, details: JSON.stringify(params).slice(0, 4000) });
        if (consumerErrors.length > 20) consumerErrors.shift();
      }
    };
    b.listeners.add(observeErrors);
    t.after(() => b.listeners.delete(observeErrors));
    let active = 'catalog';
    const kept = `[...document.querySelectorAll('.kfm-research-controls select')].find(e=>e.closest('label').textContent.startsWith('Where the records are'))`;
    const catalog = async () => {
      await p.call('Page.navigate', { url: new URL('/labs', origin).href });
      await p.wait(`document.querySelector('#research-labs')&&document.querySelectorAll('.kfm-record-card').length===${RECORD_COUNTS.families}&&Object.keys(document.querySelector('.kfm-research-controls input[type="search"]')||{}).some(k=>k.startsWith('__reactProps$'))`, 'the consolidated catalog is mounted and hydrated');
      // Search a secondary lens and verify that one family, not one duplicate
      // card, remains. Then use the native availability selector.
      await labsCardClick(p,"document.querySelector('.kfm-research-controls input[type=search]')");
      await p.call('Input.insertText',{text:'Inland Sea'});
      await p.wait(`document.querySelectorAll('.kfm-record-card').length===1&&document.querySelector('[data-story-lens="inland-sea"]')`,'secondary lens search narrows the real catalogue');
      await labsCardClick(p,`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Clear')`);
      await p.wait(`document.querySelectorAll('.kfm-record-card').length===${RECORD_COUNTS.families}`,'reset restores every collection');
      await p.evaluate(`(${kept}).focus({preventScroll:true})`);
      await p.key('Home', 'Home', 36);
      await p.key('ArrowDown', 'ArrowDown', 40);
      await p.wait(`(${kept}).value==='snapshot'&&document.querySelectorAll('.kfm-record-card').length<${RECORD_COUNTS.families}`, 'native filter exposes collections with bundled snapshots');
      await p.key('Home', 'Home', 36);
      await p.wait(`(${kept}).value==='all'&&document.querySelectorAll('.kfm-record-card').length===${RECORD_COUNTS.families}`, 'native filter restores all collections');
    };
    try {
      assert.equal(STORIES.length, 34, 'every current registry card is included in this journey');
      for (const story of STORIES) {
        active = story.id;
        await catalog();
        const mode=recordMode(story),href=labsAddress(recordRoute(story)),destination=new URL(libraryAddress(href),origin);
        await labsCardClick(p,`document.querySelector(${JSON.stringify('.kfm-record-card a[href="'+href+'"]')})`);
        if (mode==='guided'||mode==='archive'||mode==='provider') {
          await p.wait(`location.pathname===${JSON.stringify(destination.pathname)}&&location.search===${JSON.stringify(destination.search)}&&!document.querySelector('#research-labs')&&document.querySelector('main h1')`,story.title+': canonical study is mounted');
          if(mode!=='guided'){
            await p.wait(`document.querySelector('.kfm-source-context .kfm-figure-marks')&&!document.querySelector('.kfm-source-context .kfm-figure-empty')`,story.title+': actual retained source figure, even if current read is unavailable');
          }
          await p.wait(`!document.querySelector('main [aria-busy="true"]')&&![...document.querySelectorAll('main [role="status"]')].some(e=>e.checkVisibility()&&/Loading|Reading .*observations|Building your county workspace|Looking for the record|Waiting for the verified county snapshot/.test(e.textContent.trim()))`, story.title + ': source loading has settled');
          results.push({ id: story.id, kind:mode, phases: await labsReadingInput(p, 'main', story.title) });
        } else {
          assert.equal(mode,'snapshot');
          await p.wait(`document.querySelector('.story-lab[data-story=${JSON.stringify(story.id)}] .story-lab-body')&&document.querySelector('#story-lab-title')?.textContent===${JSON.stringify(story.title)}`, story.title + ': its real modal is mounted');
          await p.wait(`document.querySelector('.story-lab .story-provenance')&&!document.querySelector('.story-lab .story-waiting')`,story.title+': verified snapshot is rendered');
          assert.ok(await p.evaluate(`document.querySelector('.story-lab [aria-label="Sources and limits"]')?.textContent.includes('Limits')`), 'source limitations remain in the actual scroll body');
          const background = await p.evaluate('({document:document.scrollingElement.scrollTop,atlas:document.querySelector("#research-labs").closest("main").scrollTop})');
          const phases = await labsReadingInput(p, '.story-lab-body', story.title);
          assert.deepEqual(await p.evaluate('({document:document.scrollingElement.scrollTop,atlas:document.querySelector("#research-labs").closest("main").scrollTop})'), background, 'modal reading never scrolls its isolated background');
          assert.ok(await p.evaluate(`!!document.querySelector('#research-labs').closest('[inert]')`), 'the catalog remains inert while reading the modal');
          results.push({ id: story.id, kind: story.status, bundled: Object.hasOwn(PUBLIC_LAB_SNAPSHOTS, story.id), phases });
          if (story.id === 'census-mosaic' || story.id === 'species') await labsScrollEvidence(p, `labs-scroll-${story.id}-${width}x${height}`, phases);
          await p.key('Escape', 'Escape', 27);
          await p.wait(`!document.querySelector('.story-lab')&&!document.querySelector('#research-labs').closest('[inert]')`, 'Escape restores the real catalog');
        }
      }
      const workspaces = ['/science?show=all', '/science?show=sources', '/science'];
      for (const href of workspaces) {
        active = href;
        await catalog();
        await labsCardClick(p, `document.querySelector('main a[href=${JSON.stringify(href)}]')`);
        await p.wait(`location.pathname+location.search===${JSON.stringify(href)}&&!document.querySelector('#research-labs')&&document.querySelector('main h1')`, href + ': the linked workspace is mounted');
        await p.wait(`!document.querySelector('main [aria-busy="true"]')&&![...document.querySelectorAll('main [role="status"]')].some(e=>e.checkVisibility()&&/Loading|Reading .*public source snapshots|Reading this browser/.test(e.textContent.trim()))`, href + ': its source or empty notebook state settles');
        results.push({ href, kind: 'workspace', phases: await labsReadingInput(p, 'main', href) });
      }
      active = 'return-to-kansas';
      await catalog();
      await labsCardClick(p, `document.querySelector('header[data-site-header] a[href="/kansas"]')`);
      await p.wait(`location.pathname==='/kansas'&&document.querySelector('main h1')&&!document.querySelector('#research-labs')&&!document.querySelector('[data-labs-layout]')`, 'the actual catalog return link opens Kansas and releases the Labs layout');
      await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: width / 2, y: height / 2, deltaX: 0, deltaY: 320 });
      await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      assert.ok(await p.evaluate('document.documentElement.scrollWidth<=innerWidth+1&&document.scrollingElement.scrollTop===0'), 'Kansas keeps its own screen after Labs');
      results.push({ id: active });
      active = 'return-to-explorer';
      await catalog();
      await labsCardClick(p, `document.querySelector('[data-site-menu]')`);
      await p.wait(`document.querySelector('[data-site-panel] a[href="/?map=expert"]')?.checkVisibility()`, 'the menu shows the Expert map');
      await labsCardClick(p, `document.querySelector('[data-site-panel] a[href="/?map=expert"]')`);
      await p.wait(`document.querySelector('.map-chrome-dock')&&history.state?.kfmExplorerView&&!document.querySelector('[data-labs-layout]')`, 'the Expert map link releases the Labs layout');
      const mapState = `({top:document.scrollingElement.scrollTop,max:document.scrollingElement.scrollHeight-innerHeight,bodyOverflow:getComputedStyle(document.body).overflowY,width:document.documentElement.scrollWidth,height:innerHeight,map:document.querySelector('.map-stage')?.getBoundingClientRect().toJSON()})`;
      const mapBefore = await p.evaluate(mapState);
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: width / 2, y: height / 2 });
      await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: width / 2, y: height / 2, deltaX: 0, deltaY: 320 });
      await p.key('End', 'End', 35);
      await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      const mapAfter = await p.evaluate(mapState);
      assert.equal(mapAfter.top, 0, 'returning to the map preserves the locked document under wheel and End');
      assert.ok(mapAfter.max <= 1 && mapAfter.width <= width + 1, 'Explorer retains its viewport dimensions');
      assert.equal(mapAfter.bodyOverflow, 'hidden', 'Labs document scrolling does not leak into Explorer');
      assert.ok(mapAfter.map && mapAfter.map.height > 0 && mapAfter.map.top >= -1 && mapAfter.map.bottom <= height + 1, 'the real map stage retains a bounded, usable viewport');
      assert.deepEqual(mapAfter.map, mapBefore.map, 'wheel and End preserve the map stage dimensions after returning from Labs');
      results.push({ id: active, before: mapBefore, after: mapAfter });
      await labsScrollEvidence(p, `labs-scroll-explorer-return-${width}x${height}`, results);
      assert.equal(results.length, STORIES.length + workspaces.length + 2, 'all card destinations, workspace links and the map return were exercised');
      t.diagnostic(JSON.stringify({ viewport: [width, height], registryCards: STORIES.length, workspaces: workspaces.length, completed: results.map(({ id, href, kind }) => ({ id: id || href, kind })) }));
    } catch (error) {
      const failure = { active, state: await p.evaluate(labsScrollState()).catch(() => null), modal: await p.evaluate(labsScrollState('.story-lab-body')).catch(() => null), consumerErrors, error: error.message };
      await labsScrollEvidence(p, `labs-scroll-matrix-${width}x${height}-failure`, { completed: results, failure });
      t.diagnostic(JSON.stringify(failure)); throw error;
    }
  });
}

for (const entry of ['collection finder', 'archive search']) {
  test(`Data Library retains early ${entry} input on 390x844`, { timeout: 45000 }, async t => {
    const b = await browser(t, 'default'), scripts = [], reads = [];
    let holdScripts = true;
    const p = await pageSession(b, 390, 844, {
      waitTimeoutMs: 10000,
      setup: call => call('Fetch.enable', { patterns: [
        { urlPattern: origin.origin + '/assets/*.js' }, { urlPattern: origin.origin + '/api/*' },
      ] }),
      intercept: async ({requestId, request}, call) => {
        const url = new URL(request.url);
        if (url.origin !== origin.origin) return false;
        if (holdScripts && /[.]js$/.test(url.pathname)) {
          scripts.push(requestId);
          return true;
        }
        if (url.pathname !== '/api/local-data/archive-search') return false;
        reads.push(Object.fromEntries(url.searchParams));
        const response = {
          format: 'kfm-local-data-v1', dataset: 'archive-search', count: 1, total: 1,
          rows: [{id: 'early-ocr-1', source: url.searchParams.get('source'), title: 'Synthetic archive text', snippet: 'Fixture', identifier: 'Test'}],
          source: {notes: 'Synthetic browser fixture'}, generatedAt: '2026-11-27T00:00:00Z',
        };
        await call('Fetch.fulfillRequest', {
          requestId, responseCode: 200, responseHeaders: [{name: 'Content-Type', value: 'application/json'}],
          body: Buffer.from(JSON.stringify(response)).toString('base64'),
        });
        return true;
      },
    });
    const type = async (selector, value) => {
      await p.wait(`document.querySelector(${JSON.stringify(selector)})`, 'the server rendered an input');
      await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await p.call('Input.insertText', {text: value});
      assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).value`), value);
    };
    const isCatalog = entry === 'collection finder';
    await p.call('Page.navigate', { url: new URL(isCatalog
      ? '/data-library?find=County&mapped=1&collection=observations-ahcb-county-versions&retained=1'
      : '/data-library?q=barton+county&source=newspapers&title=sn12345678&to=1920&retained=1#archive-text-search', origin).href });
    if (isCatalog) {
      await type('[aria-label="Find a collection"] input[type=search]', 'Railroads');
    } else {
      await type('#archive-search-form input[type=search]', 'dust storm');
      await type('#archive-search-form input[inputmode=numeric]', '1890');
      await p.evaluate('document.querySelector("#archive-search-form select").focus()');
      await p.key('End', 'End', 35);
      assert.equal(await p.evaluate('document.querySelector("#archive-search-form select").value'), 'texts');
    }
    await p.key('Tab', 'Tab', 9);
    assert.ok(scripts.length > 0, 'the edits happened while browser scripts were held');
    if (!isCatalog) {
      const address = await p.evaluate('location.href');
      await p.evaluate(`document.querySelector('#archive-search-form input[type=search]').focus()`);
      await p.key('Enter', 'Enter', 13);
      await pause(250);
      assert.equal(await p.evaluate('location.href'), address, 'native Enter on the unready form preserves the shared link');
      assert.equal(await p.evaluate(`document.querySelector('#archive-search-form input[type=search]').value`), 'dust storm',
        'native Enter on the unready form keeps the typed query');
      assert.deepEqual(reads, [], 'the form has not sent a query while scripts are held');
    }
    holdScripts = false;
    await Promise.all(scripts.map(requestId => p.call('Fetch.continueRequest', {requestId})));
    if (isCatalog) {
      await p.wait(`new URLSearchParams(location.search).get('find')==='Railroads' &&
        [...document.querySelectorAll('[aria-label="Find a collection"] button[aria-pressed]')].some(node=>node.textContent.includes('railroads'))`,
        'the early finder input filters the real catalog after hydration');
      assert.deepEqual(await p.evaluate(`Object.fromEntries(new URLSearchParams(location.search))`),
        {find: 'Railroads', mapped: '1', collection: 'observations-ahcb-county-versions', retained: '1'});
      assert.equal(await p.evaluate(`document.querySelector('[aria-label="Find a collection"] input[type=checkbox]').checked`), true);
      assert.deepEqual(reads, [], 'catalog filtering made no text query');
    } else {
      await p.wait(`[...document.querySelectorAll('#archive-text-search button')].some(button=>button.textContent==='Match exact phrase')`, 'archive draft becomes interactive');
      const values = await p.evaluate(`[...document.querySelectorAll('#archive-search-form input, #archive-search-form select')].map(input=>input.value)`);
      assert.deepEqual(values, ['dust storm', 'texts', '1890', '1920']);
      assert.deepEqual(reads, [], 'arrival does not send an outdated link query or the unsent draft');
      assert.equal(await p.evaluate(`new URLSearchParams(location.search).get('q')`), 'barton county', 'the draft does not replace the shared query');
      await p.wait(`document.querySelector('button[type="submit"][form="archive-search-form"]:enabled')`, 'the archive form accepts submissions after hydration');
      await p.evaluate(`document.querySelector('#archive-search-form input[type=search]').focus()`);
      await p.key('Enter', 'Enter', 13);
      await p.wait("document.querySelector('#archive-results-title')?.textContent.includes('dust storm')", 'Enter on the ready form submits the retained edit');
      assert.deepEqual(reads, [{q: 'dust storm', source: 'texts', from: '1890', to: '1920', facets: '1', offset: '0', limit: '20'}]);
      assert.equal(await p.evaluate(`new URLSearchParams(location.search).get('retained')`), '1');
    }
  });
}

for (const [width, height] of [[1280, 720], [390, 844]]) {
  test(`archive search scrolls and refines a shared query at ${width}x${height}`, { timeout: 45000 }, async t => {
    const b = await browser(t, 'default'), queries = [], searchRequests=[];
    const p = await pageSession(b, width, height, {
      intercept: async ({requestId,request}, call) => {
        const url = new URL(request.url);
        if (url.origin !== origin.origin || url.pathname !== '/api/local-data/archive-search') return false;
        queries.push(url.searchParams.get('q'));
        searchRequests.push(Object.fromEntries(url.searchParams));
        const texts=url.searchParams.get('source')==='texts';
        const response = {
          format:'kfm-local-data-v1', dataset:'archive-search', count:1, total:1,
          rows:[texts?{id:'fixture-text',source:'texts',title:'Synthetic archive text',snippet:'Synthetic text fixture',year:1890,identifier:'Prairie.1900',itemUrl:'https://archive.org/details/synthetic'}:{id:'fixture-1', source:'newspapers', title:'Synthetic Gazette', snippet:'OCR fixture not in the AI draft', pageUrl:'https://www.loc.gov/'}],
          source:{notes:'Synthetic browser fixture'}, generatedAt:'2026-11-27T00:00:00Z',
          cache:{state:searchRequests.length===1?'stale':'fresh',at:'2026-11-27T00:00:00Z'},
        };
        await call('Fetch.fulfillRequest', {requestId, responseCode:200, responseHeaders:[{name:'Content-Type', value:'application/json'}], body:Buffer.from(JSON.stringify(response)).toString('base64')});
        return true;
      },
    });
    const words = 'document.querySelector("#archive-text-search input[type=search]")';
    const library = 'document.querySelector("main[aria-labelledby=data-library-heading]")';
    await p.call('Page.navigate', {url:new URL('/data-library', origin).href});
    await p.wait(`document.querySelector('a[href="#archive-search-title"]')`, 'the archive search shortcut is present');
    await p.evaluate(`document.querySelector('a[href="#archive-search-title"]').focus()`);
    await p.key('Enter','Enter',13);
    await p.wait(`document.activeElement?.id==='archive-search-title' && ${words}.getBoundingClientRect().top>=0 && ${words}.getBoundingClientRect().bottom<=innerHeight`, 'the shortcut gives keyboard focus to the search heading and exposes the form');
    assert.deepEqual(queries,[],'the shortcut does not submit a query');
    await p.call('Page.navigate', {url:new URL('/data-library?q=barton%20county&source=newspapers#archive-text-search', origin).href});
    await p.wait(`document.querySelector('#archive-results-title') && ${words}.value==='barton county'`, 'linked query hydrates');
    assert.equal(await p.evaluate(`document.querySelector("#archive-results-cached")?.textContent`),
      'These are saved results. The archive could not be reached for newer ones.');
    const rect = await p.evaluate(`${words}.getBoundingClientRect().toJSON()`);
    assert.ok(rect.top >= 0 && rect.bottom <= height, 'the shared link exposes the search field');
    assert.equal(await p.evaluate(`${library}.scrollWidth > ${library}.clientWidth+1`), false);
    const activate = async label => {
      const focused = await p.evaluate(`(() => {const button=[...document.querySelectorAll('#archive-text-search button')].find(node=>node.textContent===${JSON.stringify(label)});button?.focus();return document.activeElement===button;})()`);
      assert.equal(focused, true, label+' is keyboard reachable');
      await p.key('Enter','Enter',13);
    };
    await activate('Match exact phrase');
    await p.wait(`new URL(location.href).searchParams.get('q')==='"barton county"' && document.activeElement?.id==='archive-results-title'`, 'the refined results are focused and shareable');
    assert.deepEqual(queries, ['barton county','"barton county"']);
    assert.equal(await p.evaluate(`!!document.querySelector('#archive-results-cached')`),false,'fresh results clear the cached notice');
    await activate('Edit search');
    await p.wait(`document.activeElement===${words}`, 'editing returns focus to the query');
    await activate('Ask KFM for search terms');
    await p.wait(`document.querySelector('dialog[open] textarea')?.value.includes('barton county')`, 'AI opens with an editable draft');
    assert.doesNotMatch(await p.evaluate(`document.querySelector('dialog[open] textarea').value`), /OCR fixture|Synthetic Gazette/);
    await p.key('Escape','Escape',27);
    await p.wait(`!document.querySelector('dialog[open]') && document.activeElement?.textContent==='Ask KFM for search terms'`, 'closing the dialog restores focus');

    await p.evaluate(`(() => {
      window.__kfmArchiveScroll=[];
      for(const type of ['wheel','touchstart','touchmove','touchend','scroll'])document.addEventListener(type,event=>{
        if(type==='scroll' && !event.target.matches?.('main[aria-labelledby="data-library-heading"], [aria-label="Find a collection"]>div:last-child'))return;
        const entry={type,at:performance.now(),target:event.target.tagName+'.'+event.target.className,deltaY:event.deltaY,deltaMode:event.deltaMode,y:event.touches?.[0]?.clientY};
        queueMicrotask(()=>{entry.prevented=event.defaultPrevented;entry.main=${library}.scrollTop;entry.list=document.querySelector('[aria-label="Find a collection"] button[aria-pressed]').parentElement.scrollTop;window.__kfmArchiveScroll.push(entry);if(window.__kfmArchiveScroll.length>30)window.__kfmArchiveScroll.shift();});
      },{capture:true,passive:true});
    })()`);
    await p.evaluate(`(() => {
      ${library}.focus({preventScroll:true});
      const list=document.querySelector('[aria-label="Find a collection"] button[aria-pressed]').parentElement;
      list.scrollIntoView({block:'center',behavior:'instant'});
      list.scrollTop=list.scrollHeight-list.clientHeight;
    })()`);
    await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    await p.wait(`(() => {
      const list=document.querySelector('[aria-label="Find a collection"] button[aria-pressed]').parentElement;
      const r=list.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      return y>50 && y<innerHeight-50 && list.contains(document.elementFromPoint(x,y))
        && Math.abs(list.scrollTop-(list.scrollHeight-list.clientHeight))<1
        && ${library}.scrollHeight-${library}.clientHeight-${library}.scrollTop>250;
    })()`, 'the rendered list boundary is hit-testable with page scroll remaining');
    const point = await p.evaluate(`(() => {
      const list=document.querySelector('[aria-label="Find a collection"] button[aria-pressed]').parentElement;
      const r=list.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2,top:${library}.scrollTop};
    })()`);
    if(width<600){
      await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y+45}]});
      for(let i=1;i<=8;i++){
        await p.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x,y:point.y+45-12*i}]});
        await pause(20);
      }
      await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert.equal(await p.evaluate(`window.__kfmArchiveScroll.some(event=>event.type==='touchmove')`),true,'real touch movement reaches the rendered collection list');
    }else{
      await p.call('Input.synthesizeScrollGesture',{
        x:point.x,y:point.y,xDistance:0,yDistance:-230,speed:800,
        gestureSourceType:'mouse',preventFling:true,
      });
    }
    try {
      await p.wait(`${library}.scrollTop > ${point.top}+20`, 'input at the collection list boundary scrolls the page');
    } catch(error) {
      const diagnostics=await p.evaluate(`(() => {
        const main=${library},list=document.querySelector('[aria-label="Find a collection"] button[aria-pressed]').parentElement;
        const ancestors=[];for(let node=list;node;node=node.parentElement){const s=getComputedStyle(node);ancestors.push({tag:node.tagName,class:node.className,top:node.scrollTop,max:node.scrollHeight-node.clientHeight,overflow:s.overflowY,overscroll:s.overscrollBehaviorY,touch:s.touchAction,rect:node.getBoundingClientRect().toJSON()});}
        return {before:${JSON.stringify(point)},after:main.scrollTop,list:list.scrollTop,hit:document.elementFromPoint(${point.x},${point.y})?.outerHTML.slice(0,300),ancestors,viewport:{width:innerWidth,height:innerHeight,scale:visualViewport.scale,offsetTop:visualViewport.offsetTop},modal:!!document.querySelector('dialog[open],main[inert]'),events:window.__kfmArchiveScroll};
      })()`);
      throw new Error(error.message+'; boundary diagnostics: '+JSON.stringify(diagnostics),{cause:error});
    }
    await p.evaluate(`${library}.focus({preventScroll:true})`);
    await p.key('Home','Home',36);
    await p.wait(`${library}.scrollTop===0`, 'keyboard scrolling returns to the page header');
    const acceptedTextURL=await p.evaluate('location.pathname+location.search+location.hash');
    const otherTextURL='/data-library?q=railroad&source=texts&from=1880&to=1900&title=Prairie.1900#archive-text-search';
    await p.evaluate(`history.pushState(history.state,'',${JSON.stringify(otherTextURL)});history.pushState(history.state,'',${JSON.stringify(acceptedTextURL)});history.back()`);
    await p.wait(`${words}.value==='railroad'&&document.querySelector('#archive-results-title')?.textContent.includes('railroad')&&document.querySelector('#archive-text-search select')?.value==='texts'`,'native Back restores and replays the earlier text query');
    assert.equal(searchRequests.at(-1).offset,'0');assert.equal(searchRequests.at(-1).from,'1880');assert.equal(searchRequests.at(-1).to,'1900');assert.equal(searchRequests.at(-1).title,'Prairie.1900');assert.equal(searchRequests.at(-1).source,'texts');
    await p.evaluate('history.forward()');
    await p.wait(`${words}.value==='"barton county"'&&document.querySelector('#archive-results-title')?.textContent.includes('barton county')&&document.querySelector('#archive-text-search select')?.value==='newspapers'`,'native Forward restores the accepted phrase and source');
    assert.equal(searchRequests.at(-1).q,'"barton county"');assert.equal(searchRequests.at(-1).offset,'0');assert.equal(searchRequests.at(-1).title,undefined);
    const firstCollection='/data-library?collection=observations-ahcb-county-versions&find=County&mapped=1#collections';
    const secondCollection='/data-library?collection=observations-ahcb-changes&find=AHCB#collections';
    const collectionSearch=`document.querySelector('[aria-label="Find a collection"] input[type=search]')`;
    const mapped=`document.querySelector('[aria-label="Find a collection"] input[type=checkbox]')`;
    const collectionTitle=`document.querySelector('[aria-label="Collection records"] h2')?.textContent`;
    await p.call('Page.navigate',{url:new URL(firstCollection,origin).href});
    await p.wait(`${collectionTitle}==='Old county lines: county versions'&&(${collectionSearch})?.value==='County'&&(${mapped})?.checked`,'a collection deep link restores its complete finder controls');
    await p.evaluate(`history.pushState(history.state,'',${JSON.stringify(secondCollection)});history.pushState(history.state,'',${JSON.stringify(firstCollection)});history.back()`);
    await p.wait(`${collectionTitle}==='Old county lines: changes'&&(${collectionSearch})?.value==='AHCB'&&!(${mapped})?.checked`,'native Back restores the earlier collection and filters');
    await p.evaluate('history.forward()');
    await p.wait(`${collectionTitle}==='Old county lines: county versions'&&(${collectionSearch})?.value==='County'&&(${mapped})?.checked`,'native Forward restores the other collection and map filter');
    assert.equal(await p.evaluate(`!![...document.querySelectorAll('button')].find(e=>e.textContent==='Read the records'&&!e.disabled)`),true,'history leaves record acquisition explicit');
    assert.equal(await p.evaluate(`!![...document.querySelectorAll('button')].find(e=>e.textContent==='Download this page (JSON)')`),false,'metadata navigation does not invent a loaded record page');
  });
}

for (const [width,height] of [[1280,720],[390,844]]) {
 test(`archive field reader pages, retries and resets refreshed records at ${width}x${height}`,{timeout:45000},async t=>{
  const b=await browser(t,'default'),requests=[];let edition=0,failNext=true;
  const partText=(start,version)=>{const prefix=`SYNTHETIC PART ${start} EDITION ${version} `;return prefix+'x'.repeat(Math.min(32768,70000-start)-prefix.length);};
  const p=await pageSession(b,width,height,{intercept:async({requestId,request},call)=>{
   const url=new URL(request.url);if(url.origin!==origin.origin||url.pathname!=='/api/local-data/recovered-bulk'||url.searchParams.get('collection')!=='bulk-newspaper-pages')return false;
   const query=Object.fromEntries(url.searchParams);requests.push(query);const field=query.field,start=Number(query.start??0);
   const send=(responseCode,value)=>call('Fetch.fulfillRequest',{requestId,responseCode,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(value)).toString('base64')});
   if(field&&start===32768&&failNext){failNext=false;await send(503,{reasonCode:'QUERY_BUSY'});return true;}
   if(!field)edition++;
   await send(200,{format:'kfm-local-data-v1',dataset:'recovered-bulk',collection:'bulk-newspaper-pages',total:null,count:1,rows:[{id:'[1]',values:field?{ocr_text:partText(start,edition)}:{lccn:'SN12345678',ocr_text:{longField:true,preview:'SYNTHETIC SOURCE PREVIEW'}}}],hasMore:false,nextCursor:null,...(field?{fieldChunk:{field:'ocr_text',start,characters:70000,nextStart:start+32768<70000?start+32768:null}}:{}),generatedAt:'2026-12-01T00:00:00Z',source:{provider:'Synthetic archive fixture',notes:'No real provider request',coverage:'One synthetic record'},cache:{state:'stale',at:'2026-11-30T00:00:00Z'}});return true;
  }});
  await p.call('Page.navigate',{url:new URL('/data-library?collection=bulk-newspaper-pages#collections',origin).href});
  const region=`document.querySelector('[aria-label="Collection records"]')`,reader=`${region}?.querySelector('[aria-label^="Long field"]')`,pre=`${reader}?.querySelector('pre')`;
  const activate=async label=>{await p.wait(`${region}&&[...${region}.querySelectorAll('button')].some(e=>e.textContent===${JSON.stringify(label)}&&!e.disabled)`,label+' is ready');assert.equal(await p.evaluate(`(()=>{const e=[...${region}.querySelectorAll('button')].find(e=>e.textContent===${JSON.stringify(label)});e.focus();return document.activeElement===e;})()`),true);await p.key('Enter','Enter',13);};
  await activate('Read the records');await p.wait(`${region}?.querySelector('details>summary')?.textContent.includes('SN12345678')`,'synthetic source record appears');
  await p.evaluate(`${region}.querySelector('details>summary').focus()`);await p.key('Enter','Enter',13);
  await activate('Open full field');await p.wait(`${pre}?.textContent.startsWith('SYNTHETIC PART 0 EDITION 1')`,'first source-bound part loads');assert.equal(await p.evaluate(`${pre}.textContent.length`),32768);
  assert.equal(await p.evaluate(`getComputedStyle(${reader}.closest('dd')).maxHeight`),'none','field controls and source context stay outside the text scroller');
  await activate('Next part');await p.wait(`${reader}?.textContent.includes('Field unavailable. Retry.')`,'failed part retains recovery');assert.equal(await p.evaluate(`${pre}.textContent.startsWith('SYNTHETIC PART 0 EDITION 1')`),true);
  await activate('Retry part');await p.wait(`${pre}?.textContent.startsWith('SYNTHETIC PART 32768 EDITION 1')`,'exact failed part retries');
  await activate('Next part');await p.wait(`${pre}?.textContent.startsWith('SYNTHETIC PART 65536 EDITION 1')`,'last bounded part loads');assert.equal(await p.evaluate(`${pre}.textContent.length`),4464);await p.wait(`document.activeElement===${pre}`,'lost paging focus returns to the text region');
  await activate('Previous part');await p.wait(`${pre}?.textContent.startsWith('SYNTHETIC PART 32768 EDITION 1')`,'previous source part is readable');assert.deepEqual(requests.filter(q=>q.field).map(q=>q.start),['0','32768','32768','65536','32768']);
  assert.equal(await p.evaluate(`${reader}.textContent.includes('not observation time')&&${reader}.textContent.includes('Cache: stale')`),true);
  await activate('Read the records');await p.wait(`${region}?.querySelector('[aria-label^="Long field"]')&&!${pre}`,'same-ID same-preview record refresh retires its separate part');
  await activate('Open full field');await p.wait(`${pre}?.textContent.startsWith('SYNTHETIC PART 0 EDITION 2')`,'new record visit starts at its own first part');
  await activate('Pin for comparison');await p.wait(`document.querySelector('table')?.textContent.includes('Preview only: SYNTHETIC SOURCE PREVIEW')`,'comparison retains original source preview');assert.equal(await p.evaluate(`document.querySelector('table').textContent.includes('SYNTHETIC PART')`),false);
  assert.equal(await p.evaluate(`document.querySelector('main[aria-labelledby="data-library-heading"]').scrollWidth>document.querySelector('main[aria-labelledby="data-library-heading"]').clientWidth+1`),false);
 });
}

for (const [width, height] of [[2732, 1463], [1280, 800], [829, 823]]) {
  test(`welcome categories scroll without a floating glimpse at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/?motion=off'); await readyWelcome(p);
    await p.evaluate(`document.querySelector('.topic-aviation').focus()`);
    await p.wait(`document.querySelector('.living-welcome')?.dataset.active==='aviation'`, 'category focus updates the backdrop');
    await p.wait(`document.querySelector('.domain-stage')?.dataset.state!=='loading'`, 'the real fixed backdrop has settled');
    const read = () => p.evaluate(`(() => {
      const root=(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome')), r=root.getBoundingClientRect();
      return { top:root.scrollTop,max:root.scrollHeight-root.clientHeight,left:r.left,right:r.right,bottom:r.bottom,viewportTop:r.top,overflow:document.documentElement.scrollWidth>innerWidth+1,padding:getComputedStyle(root).scrollPaddingTop };
    })()`);
    await p.evaluate(`(()=>{const root=(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome'));root.scrollTop=(root.scrollHeight-root.clientHeight)*.5;})()`);
    let state=await read();
    assert.ok(state.max>50, 'the category list has a real scroll range');
    assert.equal(state.overflow,false);
    if(width>700)assert.equal(state.padding,'20px','desktop chooser reserves focus clearance');
    const wheel=async deltaY => p.call('Input.synthesizeScrollGesture',{x:state.right-20,y:state.viewportTop+(state.bottom-state.viewportTop)*.5,xDistance:0,yDistance:-deltaY,speed:800,gestureSourceType:'mouse',preventFling:true});
    await wheel(180);
    await p.wait(`(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome')).scrollTop>${state.top+20}`, 'wheel input scrolls the category chooser down');
    state=await read();
    await wheel(-180);
    await p.wait(`(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome')).scrollTop<${state.top-20}`, 'wheel input scrolls the category chooser up');
    await revealControl(p,'.topic-'+welcomeMapCards.at(-1).id);
    assert.equal(await p.evaluate(`!!document.querySelector('.welcome-preview-brief')`),false,'the last categories remain clear of the retired card');

    if(process.env.KFM_WORKSPACE_SCREENSHOTS){
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
      const capture=await p.call('Page.captureScreenshot',{format:'png'});
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-scroll-${width}x${height}.png`),Buffer.from(capture.data,'base64'));
    }
  });
}


for (const { width, height, input } of [
  { width: 829, height: 823, input: 'small wheel deltas' },
]) {
  test(`welcome categories scroll with ${input} at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/?motion=off'); await readyWelcome(p);
    await p.evaluate("document.querySelector('.topic-aviation').focus()");
    await p.wait("document.querySelector('.living-welcome')?.dataset.active==='aviation'", 'category focus updates the backdrop');
    await p.wait("document.querySelector('.domain-stage')?.dataset.state!=='loading'", 'preview settles before gestures');
    await p.evaluate("(()=>{const r=(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome'));r.scrollTop=(r.scrollHeight-r.clientHeight)*.5;})()");
    const read = () => p.evaluate("(()=>{const r=(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome')),a=r.getBoundingClientRect();return {outer:r.scrollTop,max:r.scrollHeight-r.clientHeight,top:a.top,bottom:a.bottom,x:a.right-20,overflow:document.documentElement.scrollWidth>innerWidth+1};})()");
    const initial = await read();
    assert.ok(initial.max > 80, 'the chooser has scrollable categories');
    if (input === 'touch swipe') await p.call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const gesture = async direction => {
      const s = await read();
      const middle = s.top + (s.bottom - s.top) / 2;
      const x = s.x, start = middle + direction * 60, end = middle - direction * 60;
      if (input === 'touch swipe') {
        await p.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: start }] });
        for (let i = 1; i <= 8; i++) {
          await p.call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: start + (end - start) * i / 8 }] });
          await pause(20);
        }
        await p.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        for (let i = 0; i < 8; i++) {
          await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: s.top + 36, deltaX: 0, deltaY: direction * 12 });
          await pause(20);
        }
      }
      // End the input stream before measuring the next native scroll chain.
      await pause(200);
    };
    await gesture(1);
    await p.wait(`(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome')).scrollTop>${initial.outer+20}`, 'trusted input scrolls the chooser down directly');
    const state = await read();
    await gesture(-1);
    await p.wait(`(innerWidth<=700?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome')).scrollTop<${state.outer-20}`, 'trusted input scrolls the chooser up directly');
    const final = await read();
    assert.equal(final.overflow, false, 'no horizontal overflow');
    t.diagnostic(JSON.stringify({ input, initial, final }));
  });
}

// Regression for the viewport-fixed chosen-map panel. The ordinary chooser
// tests wheel over the right gutter. Also probe the panel edge and the
// chooser immediately beside and beneath it, where the reported dead zone was.
for (const [width,height] of [[1280,800],[1363,936],[1440,720]]) {
  test('welcome categories scroll through the chosen-map panel at '+width+'x'+height, {timeout:90000}, async t=>{
    const b=await browser(t),p=await pageSession(b,width,height);
    await p.open('/?motion=off');await readyWelcome(p);
    await p.wait('!!document.querySelector(".welcome-focus") && !document.querySelector(".welcome-focus").getAnimations().some(a=>a.pending||a.playState==="running")','chosen-map panel is settled');
    const read=()=>p.evaluate('('+(()=>{
      const host=document.querySelector('.living-welcome'),panel=host.querySelector('.welcome-focus');
      const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const box=rect(panel),hostBox=rect(host),point={x:box.left+box.width/2,y:box.top+box.height/2};
      const targetAt=(x,y)=>{
        const hit=document.elementFromPoint(x,y);
        return {x,y,inChooser:host.contains(hit),inPanel:panel.contains(hit),target:hit?.tagName};
      };
      const nearby={
        'panel edge':targetAt(box.left+3,point.y),
        'adjacent gap':targetAt(box.left-8,point.y),
        'below panel':targetAt(point.x,(box.bottom+hostBox.bottom)/2),
      };
      return {
        layout:host.dataset.layout, topic:panel.dataset.topic,
        description:panel.querySelector('summary')?.textContent, expanded:panel.querySelector('details')?.open,
        host:{top:host.scrollTop,max:host.scrollHeight-host.clientHeight,rect:hostBox},
        panel:{top:panel.scrollTop,max:panel.scrollHeight-panel.clientHeight,rect:box},
        point, hit:targetAt(point.x,point.y).inPanel, nearby,
        viewport:{width:innerWidth,height:innerHeight},
        page:{x:scrollX,y:scrollY,top:document.scrollingElement.scrollTop,left:document.scrollingElement.scrollLeft,overflow:document.documentElement.scrollWidth>innerWidth+1},
      };
    }).toString()+')()');
    const geometry=state=>{
      assert.equal(state.layout,'atlas');assert.ok(state.hit,'wheel point belongs to the actual panel, not its gutter');
      assert.deepEqual(state.viewport,{width,height});
      for(const box of [state.host.rect,state.panel.rect]){
        assert.ok(box.width>0&&box.height>0,'scroll surface has real area');
        assert.ok(box.left>=-.5&&box.right<=width+.5&&box.top>=-.5&&box.bottom<=height+.5,'scroll surface stays inside the viewport: '+JSON.stringify(box));
      }
      assert.ok(state.panel.rect.top>=state.host.rect.top-.5&&state.panel.rect.bottom<=state.host.rect.bottom+.5,'panel stays above the attribution strip');
      assert.deepEqual(state.page,{x:0,y:0,top:0,left:0,overflow:false},'wheel cannot displace the document or create horizontal overflow');
    };
    const pinned=(before,after)=>{
      geometry(after);
      assert.equal(after.topic,before.topic,'the same chosen map remains selected');
      assert.match(after.description,/About this map & its records/);
      assert.equal(after.expanded,before.expanded,'scrolling preserves the disclosure state');
      for(const key of ['left','right','top','bottom'])assert.ok(Math.abs(after.panel.rect[key]-before.panel.rect[key])<=1,'panel remains pinned: '+key);
    };
    const centerOuter=()=>p.evaluate('('+(()=>{const host=document.querySelector('.living-welcome');host.scrollTo({top:(host.scrollHeight-host.clientHeight)/2,behavior:'instant'});}).toString()+')()');
    const wheel=async(deltaY,deltaX=0)=>{
      const before=await read();geometry(before);
      await p.call('Input.dispatchMouseEvent',{type:'mouseMoved',...before.point});
      await p.call('Input.dispatchMouseEvent',{type:'mouseWheel',...before.point,deltaX,deltaY});
      return before;
    };
    const capture=async label=>{
      if(!process.env.KFM_WORKSPACE_SCREENSHOTS)return;
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
      const shot=await p.call('Page.captureScreenshot',{format:'png'});
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,'welcome-focus-wheel-'+width+'x'+height+'-'+label+'.png'),Buffer.from(shot.data,'base64'));
    };
    let phase='real-layout';
    try {
      // These use real, unmodified panel geometry: the expanded explanation
      // naturally overflows at 1280x800 and 1440x720 but fits at 1363x936.
      for(const expanded of [false,true]){
        phase=expanded?'real-expanded-layout':'real-closed-layout';
        if(expanded){
          await p.evaluate('document.querySelector(".welcome-focus-more > summary").focus({preventScroll:true})');
          await p.key('Enter','Enter',13);
          await p.wait('document.querySelector(".welcome-focus-more").open','real explanation disclosure opens');
        }
        await centerOuter();
        let state=await read();geometry(state);
        assert.ok(state.host.max>400,'the real chooser has enough range in both directions');
        const expectsOverflow=expanded&&height<=800;
        t.diagnostic(JSON.stringify({case:'native-layout',expanded,expectsOverflow,state}));
        if(expectsOverflow){
          assert.ok(state.panel.max>1,'real expanded explanation naturally overflows in the shorter viewport');
          // Keep the real height. Small native deltas fit even a short range;
          // each direction starts in the middle, before its boundary handoff.
          const delta=Math.min(40,Math.max(1,Math.floor(state.panel.max/4)));
          for(const direction of [1,-1]){
            await centerOuter();
            await p.evaluate('(()=>{const panel=document.querySelector(".welcome-focus");panel.scrollTop=(panel.scrollHeight-panel.clientHeight)/2;})()');
            const before=await wheel(direction*delta);
            assert.ok(before.panel.top>.5&&before.panel.top<before.panel.max-.5,'real expanded explanation starts inside its natural scroll range');
            await p.wait('document.querySelector(".welcome-focus").scrollTop '+(direction>0?'>':'<')+' '+(before.panel.top+direction*delta/2),'native wheel consumes the real expanded explanation range');
            await pause(200);const after=await read();pinned(before,after);
            assert.ok(Math.abs(after.host.top-before.host.top)<=1,'outer chooser does not steal real expanded explanation scrolling');
            t.diagnostic(JSON.stringify({case:'native-expanded-inner-consumption',direction,delta,before,after}));
          }
        }else{
          assert.ok(state.panel.max<=1,'real '+(expanded?'expanded':'closed')+' explanation has no inner overflow');
        }
        for(const direction of [1,-1]){
          if(expectsOverflow){
            await centerOuter();
            await p.evaluate('document.querySelector(".welcome-focus").scrollTop='+(direction>0?'document.querySelector(".welcome-focus").scrollHeight':'0'));
          }
          const before=await wheel(direction*120);
          if(expectsOverflow)assert.ok(direction>0?Math.abs(before.panel.top-before.panel.max)<=1:before.panel.top<=1,'real expanded explanation starts at the requested natural boundary');
          await p.wait('document.querySelector(".living-welcome").scrollTop '+(direction>0?'>':'<')+' '+(before.host.top+direction*20),'trusted wheel over the panel moves the outer chooser');
          await pause(200);const after=await read();pinned(before,after);
          assert.ok(Math.abs(after.panel.top-before.panel.top)<=1,'outer handoff leaves the real explanation scroll position unchanged');
          t.diagnostic(JSON.stringify({case:expectsOverflow?'native-expanded-boundary-handoff':'native-no-overflow',expanded,direction,before,after}));
        }
        if (width===1440) {
          phase=expanded?'expanded-near-panel':'closed-near-panel';
          for (const zone of ['panel edge','adjacent gap','below panel']) {
            await centerOuter();
            for (const direction of [1,-1]) {
              if (expectsOverflow && zone==='panel edge') {
                await p.evaluate('document.querySelector(".welcome-focus").scrollTop='+(direction>0?'document.querySelector(".welcome-focus").scrollHeight':'0'));
              }
              const before=await read();
              geometry(before);
              const point=before.nearby[zone];
              assert.ok(point.inChooser, zone+' targets the chooser: '+JSON.stringify(point));
              assert.equal(point.inPanel, zone==='panel edge', 'input reaches the intended surface');
              await p.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y});
              await p.call('Input.dispatchMouseEvent',{type:'mouseWheel',x:point.x,y:point.y,deltaX:0,deltaY:direction*120});
              await p.wait('document.querySelector(".living-welcome").scrollTop '+(direction>0?'>':'<')+' '+(before.host.top+direction*20), 'native wheel scrolls at '+zone);
              await pause(200);
              const after=await read();
              pinned(before,after);
              assert.ok(Math.abs(after.panel.top-before.panel.top)<=1, 'wheel does not shift the explanation contents at '+zone);
              t.diagnostic(JSON.stringify({zone,expanded,direction,point,before:before.host.top,after:after.host.top,panel:after.panel}));
            }
          }
        }
        await capture(expanded?'native-expanded':'native-closed');
      }
      phase='synthetic-inner-overflow';
      // Deliberate loopback-only geometry fixture: bound the actual panel to
      // 220px without changing its real content. This is not production proof.
      await p.evaluate('('+(()=>{const panel=document.querySelector('.welcome-focus');panel.dataset.scrollFixture='limited-height';panel.style.maxHeight='220px';panel.scrollTop=(panel.scrollHeight-panel.clientHeight)/2;}).toString()+')()');
      await centerOuter();
      let state=await read();geometry(state);
      assert.ok(state.panel.max>200,'explicit height fixture has a real inner scroll range');
      for(const direction of [1,-1]){
        const before=await wheel(direction*40);
        await p.wait('document.querySelector(".welcome-focus").scrollTop '+(direction>0?'>':'<')+' '+(before.panel.top+direction*10),'native panel scrolling consumes input away from its boundary');
        await pause(200);const after=await read();pinned(before,after);
        assert.ok(Math.abs(after.host.top-before.host.top)<=1,'outer chooser does not steal native inner scrolling');
        t.diagnostic(JSON.stringify({case:'synthetic-inner-consumption',direction,before,after}));
      }
      for(const direction of [1,-1]){
        await centerOuter();
        await p.evaluate('document.querySelector(".welcome-focus").scrollTop='+(direction>0?'document.querySelector(".welcome-focus").scrollHeight':'0'));
        const before=await wheel(direction*120);
        assert.ok(direction>0?Math.abs(before.panel.top-before.panel.max)<=1:before.panel.top<=1,'inner fixture starts at the requested boundary');
        await p.wait('document.querySelector(".living-welcome").scrollTop '+(direction>0?'>':'<')+' '+(before.host.top+direction*20),'boundary wheel hands off to the chooser');
        await pause(200);const after=await read();pinned(before,after);
        assert.ok(Math.abs(after.panel.top-before.panel.top)<=1,'handoff leaves the inner panel at its boundary');
        t.diagnostic(JSON.stringify({case:'synthetic-boundary-handoff',direction,before,after}));
      }
      await capture('synthetic-inner-overflow');
      await p.evaluate('('+(()=>{const panel=document.querySelector('.welcome-focus');panel.style.removeProperty('max-height');delete panel.dataset.scrollFixture;panel.scrollTop=0;}).toString()+')()');
      phase='input-guards';await centerOuter();
      const horizontal=await wheel(0,120);await pause(200);
      const afterHorizontal=await read();pinned(horizontal,afterHorizontal);
      assert.ok(Math.abs(afterHorizontal.host.top-horizontal.host.top)<=1&&Math.abs(afterHorizontal.panel.top-horizontal.panel.top)<=1,'native horizontal wheel is not converted into vertical scrolling');
      // Synthetic guard-contract checks only: dispatchEvent cannot establish
      // native browser zoom/pinch behavior, which remains a separate check.
      const guards=await p.evaluate('('+(()=>{
        const panel=document.querySelector('.welcome-focus'),host=document.querySelector('.living-welcome');
        return [{deltaX:80,deltaY:0},{deltaX:80,deltaY:40},{deltaY:80,ctrlKey:true},{deltaY:80,metaKey:true},{deltaY:80,altKey:true},{deltaY:80,shiftKey:true},{deltaY:0}].map(input=>{
          const before=host.scrollTop,event=new WheelEvent('wheel',{bubbles:true,cancelable:true,...input});
          const accepted=panel.dispatchEvent(event);
          return {input,accepted,prevented:event.defaultPrevented,changed:host.scrollTop-before};
        });
      }).toString()+')()');
      for(const result of guards){assert.equal(result.accepted,true);assert.equal(result.prevented,false);assert.equal(result.changed,0);}
      t.diagnostic(JSON.stringify({case:'synthetic-input-noninterception',guards}));
    } finally {
      await capture('last-'+phase);
      await p.evaluate('(()=>{const panel=document.querySelector(".welcome-focus");if(panel){panel.style.removeProperty("max-height");delete panel.dataset.scrollFixture;}})()');
    }
  });
}

test('welcome categories scroll without losing focused map notes to pointer hover', {timeout:60000}, async t=>{
  const fixtures=droughtBrowserFixtures(origin);
  t.after(()=>fixtures.assertDrained());
  const b=await browser(t),p=await pageSession(b,1440,900,fixtures);
  await p.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await p.open('/?motion=off');await readyWelcome(p);
  const leaveCard=()=>p.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:1400,y:10});
  await leaveCard();
  await p.evaluate(`document.querySelector('.topic-transport').focus()`);
  await p.wait(`document.querySelector('.welcome-focus')?.dataset.topic==='transport'`,'keyboard previews transportation');
  await droughtEnter(p,'.welcome-focus-more > summary');
  await p.wait(`document.querySelector('.welcome-focus-more')?.open`,'keyboard opens the map notes');
  const {x,y}=await visibleTargetPoint(p,'.topic-engineering');
  const hoverCard=()=>p.call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  const read=()=>p.evaluate(`({topic:document.querySelector('.welcome-focus')?.dataset.topic,open:document.querySelector('.welcome-focus-more')?.open,focused:document.activeElement.matches('.welcome-focus-more > summary:focus-visible')})`);
  assert.deepEqual(await read(),{topic:'transport',open:true,focused:true});
  await hoverCard();
  await p.wait(`document.querySelector('.topic-engineering:hover')`,'the pointer crosses an adjacent category');
  await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  assert.deepEqual(await read(),{topic:'transport',open:true,focused:true},'the keyboard reader keeps the same source notes and focus');

  await p.evaluate(`document.querySelector('#living-welcome-title').focus({preventScroll:true})`);
  await leaveCard();await hoverCard();
  await p.wait(`document.querySelector('.welcome-focus')?.dataset.topic==='engineering'`,'pointer previews resume after keyboard focus leaves the panel');
});

// Native touch input must center a preview without selecting or opening a map.
for(const [width,height] of [[320,568],[390,690],[390,844],[640,360]]){
 test(`welcome categories scroll horizontally and preview the centered card at ${width}x${height}`,{timeout:90000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,height);
  await p.open('/?motion=off');await readyWelcome(p);
  await p.wait(`document.querySelector('.living-welcome').dataset.carousel==='true'`,'responsive carousel initialized');
  await p.wait(`document.querySelector('.living-welcome').dataset.centeredTopic==='workspace'`,'the first card opens useful research');
  await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const swipe=async direction=>{
   // Short landscape layouts scroll vertically. Measure the visible rail after
   // revealing it so native touch input cannot land below the viewport.
   await p.evaluate(`document.querySelector('.discovery-field--grouped').scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})`);
   await p.wait(`(()=>{const card=document.querySelector('.topic-choice[data-centered="true"]').getBoundingClientRect(),rail=document.querySelector('.discovery-field--grouped').getBoundingClientRect();return Math.abs(card.x+card.width/2-rail.x-rail.width/2)<=1;})()`,'native carousel snap settles before the next swipe');
   const r=await p.evaluate(`(()=>{
    const rail=document.querySelector('.discovery-field--grouped'),box=rail.getBoundingClientRect(),host=rail.closest('.living-welcome').getBoundingClientRect();
    const cards=[...rail.querySelectorAll('.topic-choice')],index=cards.findIndex(card=>card.dataset.centered==='true'),current=cards[index]?.getBoundingClientRect(),next=cards[index+(${direction})]?.getBoundingClientRect();
    if(!current||!next)return {error:'the centered card and its requested neighbor must exist'};
    const stride=Math.abs(next.left+next.width/2-current.left-current.width/2),distance=Math.min(box.width*.68,stride*.8);
    const left=Math.max(0,box.left,host.left),right=Math.min(innerWidth,box.right,host.right),top=Math.max(0,box.top,host.top),bottom=Math.min(innerHeight,box.bottom,host.bottom);
    const start=box.left+box.width*${direction>0?.84:.16},end=start-(${direction})*distance,y=top+(bottom-top)*.4;
    return {start,end,y,stride,distance,visible:bottom>top&&distance>0&&Math.min(start,end)>=left&&Math.max(start,end)<right,hitStart:rail.contains(document.elementFromPoint(start,y)),hitEnd:rail.contains(document.elementFromPoint(end,y))};
   })()`);
   assert.ok(r.visible&&r.hitStart&&r.hitEnd,'swipe endpoints are visible and hit the category rail: '+JSON.stringify(r));
   t.diagnostic('native category swipe: '+JSON.stringify({direction,...r}));
   const {start,end}=r;
   await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start,y:r.y}]});
   for(let i=1;i<=12;i++){await p.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start+(end-start)*i/12,y:r.y}]});await pause(25);}
   // This scenario selects one adjacent card, rather than testing fling
   // distance. Holding the endpoint prevents momentum from skipping a card.
   await pause(150);
   await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await swipe(1);
  await p.wait(`document.querySelector('.living-welcome')?.dataset.centeredTopic==='engineering'&&document.querySelector('.domain-stage')?.dataset.topic==='engineering'`,'the first map after the workspace and its demo agree');
  assert.equal(await p.evaluate(`document.querySelector('.welcome-selection-tray')===null`),true,'swiping is not selection');
  await swipe(-1);
  await p.wait(`document.querySelector('.living-welcome')?.dataset.centeredTopic==='workspace'`,'reverse swipe restores the research card without opening its links');
  assert.equal(await p.evaluate(`document.querySelector('.living-welcome').dataset.selectedCount`),'0','swiping a workspace never changes selected maps');
  await p.wait(`(()=>{const card=document.querySelector('.topic-choice[data-centered="true"]').getBoundingClientRect(),rail=document.querySelector('.discovery-field--grouped').getBoundingClientRect();return Math.abs(card.x+card.width/2-rail.x-rail.width/2)<=1;})()`,'native scroll snap reaches its final position');
  const geometry=await p.evaluate(`(()=>{const card=document.querySelector('.topic-choice[data-centered="true"]').getBoundingClientRect(),rail=document.querySelector('.discovery-field--grouped').getBoundingClientRect(),stage=document.querySelector('.welcome-capability-stage').getBoundingClientRect();return {offset:Math.abs(card.x+card.width/2-rail.x-rail.width/2),stageBottom:stage.bottom,railTop:rail.top,overflow:document.documentElement.scrollWidth>innerWidth+1};})()`);
  assert.ok(geometry.offset<=1,'card snaps to the actual viewport center');assert.equal(geometry.overflow,false);
  if(height>500)assert.ok(geometry.stageBottom<=geometry.railTop,'demo sits above the cards');
  await p.evaluate(`document.querySelector('.topic-engineering').focus()`);await p.key('End','End',35);
  await p.wait(`document.querySelector('.living-welcome').dataset.centeredTopic==='sky'`,'keyboard can reach the last homepage map');
  const last=await p.evaluate(`(()=>{const c=document.querySelector('.topic-choice[data-centered="true"]').getBoundingClientRect(),r=document.querySelector('.discovery-field--grouped').getBoundingClientRect();return Math.abs(c.x+c.width/2-r.x-r.width/2);})()`);assert.ok(last<=1,'last card centers too');
  await p.key('Home','Home',36);await p.wait(`document.querySelector('.living-welcome').dataset.centeredTopic==='workspace'&&document.activeElement?.matches('.topic-workspace')`,'Home returns focus to the research action');
  await p.key('ArrowRight','ArrowRight',39);await p.wait(`document.querySelector('.living-welcome').dataset.centeredTopic==='engineering'&&document.activeElement?.matches('.topic-engineering')`,'Right reaches the first map from the workspace');
  await p.key('Enter','Enter',13);await p.wait(`!document.querySelector('.living-welcome')`,'a deliberate tap or Enter opens the selected map');
 });
}

async function selectWelcomeScientificPreview(p, width, topic) {
  if (topic === 'evidence') await openCategoryPreview(p, topic);
  else {
    if (await p.evaluate(`document.querySelector('.living-welcome').dataset.fullscreen==='true'`)) await returnStage(p);
    if (width > 600) {
      // Returning from the full-screen rail can leave a card beneath a
      // stationary pointer. Start outside the cards before revealing the
      // next target so this case exercises a fresh native pointer entry.
      const outside = await p.evaluate(`(()=>{
        for(const [x,y] of [[innerWidth-4,4],[4,4],[innerWidth-4,innerHeight-4],[4,innerHeight-4]]){
          const hit=document.elementFromPoint(x,y);
          if(hit&&!hit.closest('.topic-choice,.welcome-focus'))return {x,y};
        }
        return null;
      })()`);
      assert.ok(outside, 'a visible point outside the category cards is available');
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...outside, button: 'none', buttons: 0 });
      await p.wait(`!document.querySelector('.topic-callout:hover')`, 'pointer leaves the category cards before the next preview');
    }
    const point = await revealControl(p, '.topic-' + topic);
    if (width > 600) {
      assert.equal(await p.evaluate(`!!document.querySelector('.topic-${topic}:hover')`), false, 'the next card is not already hovered before pointer entry');
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: 'none', buttons: 0 });
      await p.wait(`!!document.querySelector('.topic-${topic}:hover')`, 'native pointer entry reaches the requested card');
    } else await p.evaluate(`document.querySelector('.topic-${topic}').focus()`);
  }
  await p.wait(`document.querySelector('.domain-stage').dataset.topic===${JSON.stringify(topic)} && document.querySelector('.domain-stage-data') && window.__welcomeScientificMap?.isStyleLoaded()`, topic + ' has a settled preview');
  assert.equal(await p.evaluate(`document.querySelector('.living-welcome').dataset.fullscreen`), String(topic === 'evidence'), 'only the explicit source-inspection preview enters the full-screen rail');
  assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage-map canvas').length`), 1, 'one existing renderer');
  assert.equal(await p.evaluate(`!!document.querySelector('.welcome-preview-brief')`), false, 'the removed floating card stays absent');
}

for (const [width, height] of [[1440, 960], [390, 844]]) {
  test(`welcome scientific layers fill preview gaps at ${width}x${height}`, { timeout: 150000 }, async t => {
    const fixtures = await welcomeScientificBrowserFixtures(origin);
    const b = await browser(t), p = await pageSession(b, width, height, fixtures);
    await p.open('/?motion=off'); await readyWelcome(p);
    const before = await p.evaluate(`({url:location.search,topic:document.querySelector('[aria-label="Layer topic"]').value})`);
    const select = topic => selectWelcomeScientificPreview(p, width, topic);
    for (const [topic, layer, source] of [
      ['agriculture', 'tool-usda-cdl-raster', 'tool-usda-cdl'],
      ['flora', 'tool-nlcd-land-cover-raster', 'tool-nlcd-land-cover'],
      ['ecology', 'tool-nlcd-land-cover-raster', 'tool-nlcd-land-cover'],
      ['fauna', 'welcome-gbif-animal-records-2025', 'welcome-gbif-animal-records-2025'],
      ['sky', 'kfm-daylight-context-fill', null],
      ['water', 'external-usgs-wbd-watersheds-raster', null],
      ['evidence', 'external-census-counties-line', null],
      ['public-safety', 'external-deflock-alpr-fill', null],
    ]) {
      await select(topic);
      await p.wait(`(()=>{const m=window.__welcomeScientificMap;return m.getLayer(${JSON.stringify(layer)}) && m.getLayoutProperty(${JSON.stringify(layer)},'visibility')!=='none';})()`, topic + ' draws its actual layer');
      if (source) {
        await p.wait(`window.__welcomeScientificMap.isSourceLoaded(${JSON.stringify(source)})`, 'synthetic classification pixels reach the real renderer');
        const info = await p.evaluate(`window.__welcomeScientificMap.getStyle().sources[${JSON.stringify(source)}]`);
        assert.match(info.tiles[0], topic === 'agriculture' ? /^\/api\/cropland\/tile\?year=2024/ : topic === 'fauna' ? /kind=fauna&date=2025-01-01/ : /NLCD_2021_Land_Cover_L48/);
        await p.wait(`!document.querySelector('.domain-stage-data')?.textContent.includes('loading')`, 'classification reports its loaded state');
        assert.doesNotMatch(await p.evaluate(`document.querySelector('.domain-stage-data').textContent`), /unavailable/);
      }
      if (topic === 'sky') {
        assert.match(await p.evaluate(`document.querySelector('.domain-stage-data').textContent`), /Calculated daylight.*calculated for/);
        assert.equal(await p.evaluate(`window.__welcomeScientificMap.getLayer('kfm-daylight-context-fill').type`), 'custom', 'the existing solar shader draws on the globe');
      }
      if(topic==='fauna'){
        await p.wait(`(()=>{const m=window.__welcomeScientificMap,layer=m.getLayer('external-kdwp-wildlife-areas-fill'),data=m.getSource('external-kdwp-wildlife-areas')?.serialize().data;return layer?.type==='fill'&&m.getLayoutProperty(layer.id,'visibility')!=='none'&&data?.features?.length===1&&data.features[0].properties?.featureId==='offline-kdwp-display-fixture';})()`,'Fauna draws the one labeled offline KDWP polygon alongside animal-record pixels');
        const properties=await p.evaluate(`window.__welcomeScientificMap.getSource('external-kdwp-wildlife-areas').serialize().data.features[0].properties`);
        assert.match(properties.name,/OFFLINE FIXTURE/);assert.equal(properties.evidenceRole,'EXTERNAL_CONTEXT_ONLY');assert.ok(Number.isFinite(Date.parse(properties.retrievedAt)));
        assert.equal(await p.evaluate(`!!window.__welcomeScientificMap.getSource('tool-nlcd-land-cover')`),false,'Fauna leaves vegetation optional');
        assert.ok(fixtures.hits.kdwp>0&&fixtures.hits.animals>0,'both registered Fauna carriers were supplied by isolated offline fixtures');
      }
      if (topic !== 'agriculture') assert.equal(await p.evaluate(`!!window.__welcomeScientificMap.getSource('tool-usda-cdl')`), false, 'crop classes leave with their category');
    }
    assert.ok(fixtures.hits.land > 0 && fixtures.hits.crops > 0, 'both registered classification carriers were requested');
    assert.deepEqual(await p.evaluate(`({url:location.search,topic:document.querySelector('[aria-label="Layer topic"]').value})`), before, 'previewing never selects working-map layers');
    assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=innerWidth+1`), true);
    // A provider failure must be labeled rather than left looking like a successful classification.
    fixtures.failLand(); await select('flora');
    await p.wait(`document.querySelector('.domain-stage-data')?.textContent.includes('Land Cover Database 2021') && document.querySelector('.domain-stage-data').textContent.includes('unavailable')`, 'classification outage is disclosed');
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const shot = await p.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `welcome-scientific-classification-outage-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    }
  });

  test(`welcome scientific layers retain loaded animal records during an isolated KDWP outage at ${width}x${height}`, { timeout: 90000 }, async t => {
    // The successful KDWP read in the other case is deliberately cached for five minutes.
    // Exercise a cold failure in its own browser/profile instead of reloading
    // a renderer with outstanding intercepted raster requests. Chrome can
    // discard those old pause IDs before any matching Network event arrives.
    // The interception tracker and provider isolation remain strict.
    const fixtures = await welcomeScientificBrowserFixtures(origin);
    fixtures.failKdwp();
    assert.equal(fixtures.hits.kdwp, 0, 'a new fixture has no prior successful read');
    const b = await browser(t), p = await pageSession(b, width, height, fixtures);
    await p.open('/?motion=off'); await readyWelcome(p);
    await selectWelcomeScientificPreview(p, width, 'fauna');
    await p.wait(`(()=>{const text=document.querySelector('.domain-stage-data')?.textContent,m=window.__welcomeScientificMap,id='welcome-gbif-animal-records-2025';return text?.includes('Wildlife areas · KDWP · unavailable')&&text.includes('GBIF Animalia · 2025 · coarse occurrence records')&&!text.includes('GBIF Animalia · 2025 · coarse occurrence records · unavailable')&&m.getLayer(id)?.type==='raster'&&m.isSourceLoaded(id)&&m.getLayoutProperty(id,'visibility')!=='none';})()`,'KDWP outage is disclosed while loaded GBIF records remain visible');
    assert.ok(fixtures.hits.kdwp>0 && fixtures.hits.animals>0,'the cold outage check makes fresh isolated KDWP and GBIF requests');
    assert.equal(await p.evaluate(`window.__welcomeScientificMap.getSource('external-kdwp-wildlife-areas').serialize().data.features.length`),0,'a failed KDWP response supplies no area geometry');
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const shot = await p.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `welcome-scientific-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    }
  });
}

for (const width of [390, 768]) {
  test(`Layers opening preserves a newer catalogue focus at ${width}px`, { timeout: 45000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, 844);
    await p.open('/?motion=off', '1');
    await leaveCompactLayers(p);
    await p.evaluate(`(() => {
      window.__layersFocusMoved = false;
      const moveFocus = event => {
        if (!event.target.matches('[aria-label="Close Explorer navigation"]')) return;
        document.removeEventListener('focusin', moveFocus);
        // Put a newer focus choice between the initial panel focus and its
        // queued animation-frame handoff; application callbacks stay intact.
        queueMicrotask(() => {
          document.querySelector('[data-layer-view="official"]').focus();
          window.__layersFocusMoved = true;
        });
      };
      document.addEventListener('focusin', moveFocus);
    })()`);
    await p.evaluate(`document.querySelector('.map-dock-map-menu > summary').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.evaluate(`document.querySelector('.map-dock-menu-quick button:nth-child(2)').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`window.__layersFocusMoved`, 'a newer focus choice reached Browse');
    await p.evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))`);
    assert.equal(await p.evaluate(`document.activeElement === document.querySelector('[data-layer-view="official"]')`), true, 'queued panel opening must not replace the newer catalogue focus');
    await p.key('Enter', 'Enter', 13);
    assert.equal(await p.evaluate(`document.querySelector('.layer-panel').getAttribute('aria-hidden')`), 'false', 'Enter activates Browse without closing Layers');
    await p.wait(`document.querySelector('[data-layer-view="official"]').getAttribute('aria-pressed')==='true'`, 'Browse is active');
  });
}

for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`welcome cards open directly and combine topics on an unobstructed map at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/?motion=off'); await readyWelcome(p);
    for (const topic of ['aviation', 'geology']) {
      await clearChoices(p);
      const selector = '.topic-' + topic;
      let point = await revealControl(p, selector);
      if (width > 600) {
        await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: 'none', buttons: 0 });
        await pause(850);
        assert.equal(await p.evaluate(`document.querySelector('.living-welcome').dataset.cinematic`), 'false', 'hover keeps the chooser available');
        // A glimpse may lift the card slightly, but it must not reflow another target under the pointer.
        const under = await p.evaluate(`(()=>{const hit=document.elementFromPoint(${point.x},${point.y});return hit?.closest('.topic-callout')===document.querySelector(${JSON.stringify(selector)})?'card':String(hit?.closest('button')?.className||hit?.className);})()`);
        assert.equal(under, 'card', `a ${topic} hover glimpse leaves its card under the pointer`);
        // Revalidate the intended hit target after the deliberately slow hover;
        // the welcome may have scrolled/reflowed since its first coordinate read.
        point = await revealControl(p, selector);
        await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
        await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      } else {
        await p.call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
        await p.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...point, id: 1, radiusX: 2, radiusY: 2, force: 1 }] });
        await p.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      await p.wait(`!document.querySelector('.living-welcome') && document.activeElement?.matches('.map-topic-edit, .map-topics-button')`, 'map receives its own editable-topic handoff');
      assert.equal(await p.evaluate(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')`),'true','map entry does not cover the map with Layers');
      assert.equal(await p.evaluate(`document.documentElement.scrollWidth>innerWidth+1`),false);
      await p.evaluate(`document.querySelector('.guide-trigger').focus()`);
      await p.key('Enter', 'Enter', 13); await readyWelcome(p);
    }
    await clearChoices(p);
    for(const id of ['water','weather']){
      await revealControl(p,`.topic-add[data-topic="${id}"]`);
      await p.evaluate(`document.querySelector('.topic-add[data-topic="${id}"]').focus()`);await p.key('Enter','Enter',13);
    }
    if(width<=700){
      // Ticked topics reserve nothing under the card rail, and "The Kansas record" shares the caption row instead of floating over the map.
      assert.equal(await p.evaluate(`document.querySelector('.welcome-map-stage').getBoundingClientRect().bottom-document.querySelector('.welcome-discovery-layout').getBoundingClientRect().bottom<=20`),true,'the card rail sits on the stage’s bottom gutter with no strip beneath it');
      await p.wait(`!!document.querySelector('.story-launcher')`,'The Kansas record button loads on the phone layout');
      assert.equal(await p.evaluate(`(()=>{const a=document.querySelector('.story-launcher').getBoundingClientRect(),c=document.querySelector('.domain-stage-caption')?.getBoundingClientRect(),s=document.querySelector('.welcome-capability-stage').getBoundingClientRect(),d=document.querySelector('.welcome-discovery-layout').getBoundingClientRect();return a.top>=s.top&&a.bottom<d.top-40&&a.right<=s.right&&a.height>=44&&(!c||!c.width||(a.left>=c.right-1&&Math.abs(a.top-c.top)<=8));})()`),true,'The Kansas record button shares the caption row at the top of the map');
    }
    // Hit-testing guards against an inherited pointer-events:none rule leaving
    // a visibly rendered Preview button inert while keyboard checks pass.
    const preview=await revealControl(p,'.topic-preview-weather');
    await p.call('Input.dispatchMouseEvent',{type:'mousePressed',...preview,button:'left',clickCount:1});
    await p.call('Input.dispatchMouseEvent',{type:'mouseReleased',...preview,button:'left',clickCount:1});
    await p.wait(`document.querySelector('.living-welcome').dataset.fullscreen==='true'`,'Preview remains pointer-accessible');
    await returnStage(p);
    assert.equal(await p.evaluate(`document.querySelectorAll('.topic-add[aria-pressed="true"]').length`),2,'preview return keeps both choices');
    await p.evaluate(`document.querySelector('.selection-open').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome')&&document.activeElement?.matches('.map-topic-edit, .map-topics-button')`,'combined map opens');
    assert.match(await p.evaluate(`document.querySelector('.map-topic-bar').textContent`),/2 topics together.*Layers · 3/);
    assert.equal(await p.evaluate(`document.querySelector('.layer-panel').getAttribute('aria-hidden')`),'true');
    await p.key('Enter','Enter',13);await readyWelcome(p);
    await revealControl(p,'.topic-add[data-topic="weather"]');
    await p.evaluate(`document.querySelector('.topic-add[data-topic="weather"]').focus()`);await p.key('Enter','Enter',13);
    await p.evaluate(`document.querySelector('.selection-open').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome')&&document.querySelector('.map-topic-bar').textContent.includes('Layers · 1')`,'removing Weather removes its starters from the next map');
  });
}

for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`startup Layers handoff excludes welcome and restores focus at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height, { interceptScene: true });
    if(width<600)await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await p.holdSceneModule();
    await p.open('/?motion=off');
    await p.wait(`!!document.querySelector('.living-welcome')`, 'welcome is opening');
    await p.waitForSceneModule();
    // No readyWelcome/arrival wait: use the header during welcome startup.
    const click = async selector => {
      const at = await p.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      for (const type of ['mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    };
    await click('.welcome-toolbar > .welcome-primary');
    await p.wait(`!document.querySelector('.living-welcome')`, 'Explore freely releases the map header');
    const trigger = width <= 1100 ? '.map-dock-menu-quick button:nth-child(2)' : '.map-dock-actions > button:nth-child(2)';
    if (width <= 1100) await click('.map-dock-map-menu > summary');
    await click(trigger);
    await p.wait(`!document.querySelector('.living-welcome') && document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`, 'Layers replaces welcome rather than overlapping it');
    await p.wait(`document.activeElement?.closest('.layer-panel')`, 'Layers takes focus');
    await p.releaseSceneModule();
    await pause(350);
    assert.equal(await p.evaluate(`!!document.querySelector('.living-welcome')`), false, 'late preview initialization cannot reopen welcome');
    if (width <= 1100) {
      assert.equal(await p.evaluate(`document.querySelector('.layer-panel').getAttribute('aria-modal')`),'false','Layers is a nonmodal map companion');
      assert.equal(await p.evaluate(`!!document.querySelector('.guide-trigger').closest('[inert]')`),false,'map controls stay available');
      assert.equal(await p.evaluate(`(()=>{const sheet=document.querySelector('.layer-panel').getBoundingClientRect(),map=document.querySelector('#map-canvas').getBoundingClientRect();return sheet.height<=map.height*.55&&sheet.top>=map.top+map.height*.45;})()`),true,'more than half the map remains visible');
      await p.evaluate(`document.querySelector('#map-canvas').focus()`);
      assert.equal(await p.evaluate(`!!document.activeElement?.closest('#map-canvas')`),true,'focus can move from the sheet into the map');
    }
    await p.key('Escape', 'Escape', 27);
    await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true'`, 'one Escape closes Layers');
    await p.wait(width <= 1100 ? `document.activeElement?.matches('.map-dock-map-menu > summary')` : `document.activeElement===document.querySelector(${JSON.stringify(trigger)})`, 'focus returns to the visible Layers trigger');
    assert.equal(await p.evaluate(`!!document.activeElement.closest('[inert]')`), false, 'closing releases background input');
    // Settled startup: reopen welcome, then immediately choose an actual card.
    await click('.guide-trigger');
    await readyWelcome(p);
    const card = await revealControl(p, '.topic-science');
    if (width < 600) {
      await p.call('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{...card,id:1,radiusX:2,radiusY:2,force:1}] });
      await p.call('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    } else for (const type of ['mousePressed','mouseReleased']) await p.call('Input.dispatchMouseEvent',{type,...card,button:'left',clickCount:1});
    await p.wait(`!document.querySelector('.living-welcome') && document.activeElement?.matches('.map-topic-edit, .map-topics-button')`, 'rapid selection opens the map once');
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, {recursive:true});
      const shot=await p.call('Page.captureScreenshot',{format:'png'});
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`startup-handoff-${width}x${height}.png`),Buffer.from(shot.data,'base64'));
    }
    assert.equal(await p.evaluate(`document.querySelector('.layer-panel').getAttribute('aria-hidden')`),'true','map remains uncovered');
    await p.evaluate(`document.querySelector('.guide-trigger').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!!document.querySelector('.living-welcome')`, 'welcome reopened for skip-link entry');
    await p.evaluate(`document.querySelector('.skip-link').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome') && !document.querySelector('.explorer-shell').inert && document.activeElement?.closest('#map-canvas')`, 'Skip to map releases welcome and focuses the usable map');
    assert.equal(await p.evaluate(`document.querySelector('[aria-label="Layer topic"]').value`),'science','skip navigation preserves the selected category');
  });
}

for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`delayed startup category handoff and saved map state at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b=await browser(t),p=await pageSession(b,width,height);
    // Delay zero-delay startup work, rather than waiting out the race. The
    // fixture is installed before hydration and released explicitly below.
    const {identifier}=await p.call('Page.addScriptToEvaluateOnNewDocument',{source:`
      history.replaceState({},'');
      window.__startupTasks=[];
      (()=>{const later=window.setTimeout;let hold=true;
        window.setTimeout=(fn,ms,...args)=>later(()=>{
          if(hold&&ms===0&&document.querySelector('.atlas-studio[data-startup="pending"]'))window.__startupTasks.push(()=>fn(...args));
          else fn(...args);
        },ms);
        window.__releaseStartup=()=>{hold=false;for(const fn of window.__startupTasks.splice(0))fn();};
      })();
    `});
    await p.call('Page.navigate',{url:new URL('/?welcome=1',origin).href});
    await p.wait(`document.querySelector('.atlas-studio')?.dataset.startup==='pending' && window.__startupTasks?.length>0`, 'restoration is deliberately held');
    assert.equal(await p.evaluate(`document.querySelector('.topbar').inert && document.querySelector('.explorer-shell').inert && document.querySelector('.skip-link').inert`),true,'pending startup disables every map entry point');
    await p.key('Tab','Tab',9);
    assert.equal(await p.evaluate(`!!document.activeElement?.closest('.topbar,.explorer-shell,.skip-link')`),false,'Tab cannot enter unresolved controls');
    // A slow entrance makes the in-transition activation deterministic even
    // when software WebGL work occupies the renderer between browser calls.
    await p.call('Animation.enable');
    await p.call('Animation.setPlaybackRate',{playbackRate:0.05});
    await p.evaluate(`window.__releaseStartup()`);
    await p.call('Page.removeScriptToEvaluateOnNewDocument',{identifier});
    await p.wait(`!!document.querySelector('.topic-engineering')`, 'first category arrives');
    assert.equal(await p.evaluate(`document.querySelector('.explorer-shell').inert`),true,'the welcome excludes covered map controls');
    // Activate a card at its first hydrated frame, while arrival is running.
    const at=await revealControl(p,'.topic-engineering');
    const inputState=await p.evaluate(`(()=>{
      const card=document.querySelector('.topic-engineering'),style=getComputedStyle(card),point=${JSON.stringify(at)},hit=document.elementFromPoint(point.x,point.y);
      return {point,bounds:card.getBoundingClientRect().toJSON(),hit:card.contains(hit),hitClass:hit?.getAttribute('class'),
        computed:{animationName:style.animationName,transitionProperty:style.transitionProperty,transform:style.transform,opacity:style.opacity,pointerEvents:style.pointerEvents},
        animations:card.getAnimations().map(a=>({type:a.constructor.name,name:a.animationName??null,property:a.transitionProperty??null,playState:a.playState,pending:a.pending,
          target:a.effect?.target?.getAttribute?.('class')??null,pseudoElement:a.effect?.pseudoElement??null,timing:a.effect?.getComputedTiming(),keyframes:a.effect?.getKeyframes()}))};
    })()`);
    t.diagnostic('startup card before native input: '+JSON.stringify(inputState));
    assert.equal(inputState.hit,true,'the first hydrated card owns the native input point: '+JSON.stringify(inputState));
    assert.equal(inputState.computed.transform,'none','hydrated topic control stays at its layout position');
    assert.equal(inputState.computed.transitionProperty,'none','interactive card does not inherit decorative transitions');
    assert.equal(inputState.animations.some(a=>a.playState==='running'||a.pending),false,'topic controls have no entrance animation blocking input: '+JSON.stringify(inputState));
    if(width<600){
      await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...at,id:1,radiusX:2,radiusY:2,force:1}]});
      await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,...at,button:'left',clickCount:1});
    await p.wait(`!document.querySelector('.living-welcome') && document.activeElement?.matches('.map-topic-edit, .map-topics-button')`, 'first-frame category selection opens the map');
    await p.call('Animation.setPlaybackRate',{playbackRate:1});
    assert.equal(await p.evaluate(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')`),'true','the map starts without a catalogue overlay');

    // Exercise the inverse handoff with an explicit layer stack and camera.
    await p.open('/?topic=science&base=midnight&ctx=noaa-goes-geocolor&c=-99,38.4&z=7&motion=off','1',`localStorage.setItem('kfm-scene-effects-v1',JSON.stringify({sunSync:false,waterFlow:false}));`);
    await leaveCompactLayers(p);
    const snapshot=()=>p.evaluate(`(()=>{const params=new URLSearchParams(history.state.kfmExplorerView);return{view:Object.fromEntries(['topic','base','ctx','ctxo','c','z','p','b','scene','motion','l','o'].map(key=>[key,params.get(key)])),settings:localStorage.getItem('kfm-scene-effects-v1'),dismissed:localStorage.getItem('kfm.explorer.guide.dismissed.v2')};})()`);
    const before=await snapshot();
    assert.equal(before.view.ctx,'noaa-goes-geocolor','the visitor explicitly enabled the satellite layer');
    await p.evaluate(`document.querySelector('.guide-trigger').focus()`);await p.key('Enter','Enter',13);
    await readyWelcome(p);
    assert.equal(await p.evaluate(`document.querySelector('.layer-panel').getAttribute('aria-hidden')`),'true','reopening welcome revokes retained Layers');
    // Source notes are a nested modal. Its cleanup must not reapply welcome's
    // former inert hold over the newly active Layers workspace.
    await p.evaluate(`document.querySelector('.topic-preview-science').click()`);
    await openStageNotes(p);
    await p.evaluate(`document.querySelector('.welcome-open-map').focus()`);
    await p.key('Tab','Tab',9);
    // Use the sources action to preserve this map; opening the default map is
    // a separate, explicitly state-changing action.
    await p.evaluate(`(()=>{const button=[...document.querySelectorAll('.welcome-dialog button')].find(b=>b.textContent==='Explore satellite observations sources →');button.focus();button.click();button.click();button.click();})()`);
    await p.wait(`!document.querySelector('.living-welcome') && document.activeElement?.closest('.layer-panel') && !document.querySelector('.explorer-shell').inert`, 'nested notes release to a single usable Layers owner');
    await p.wait(`document.querySelector('[aria-label="Layer topic"]')?.value==='science'`, 'the selected category survives');
    assert.deepEqual(await snapshot(),before,'Layers navigation preserves selected layers, camera, category and saved device settings');
    await p.key('Escape','Escape',27);
    await p.wait(`document.querySelector('.layer-panel').getAttribute('aria-hidden')==='true'`, 'Escape releases the nested handoff');
    assert.equal(await p.evaluate(`!!document.querySelector('.living-welcome')`),false,'no late callback resurrects welcome');
  });
}

for (const delayToolFocus of [false, true]) for (const width of [320, 390, 768, 1280]) {
  test(`Sky daylight keyboard selection and readable chart at ${width}px${delayToolFocus ? ' with delayed tool focus' : ''}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, 844);
    await p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.open('/?motion=off'); await readyWelcome(p);
    const enter = async selector => { await revealControl(p, selector); await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`); await p.key('Enter', 'Enter', 13); };
    await enter('.topic-preview-sky'); await openStageNotes(p);
    await p.wait(`!!document.querySelector('.welcome-open-map')`, 'Sky map action');
    await enter('.welcome-open-map');
    await p.wait(`!document.querySelector('.living-welcome') && document.querySelector('[aria-label="Layer topic"]')?.value==='sky'`, 'real Sky workspace');
    if (delayToolFocus) await p.evaluate(`(()=>{
      window.__heldCategoryFocus=[];window.__nativeCategoryFrame=window.requestAnimationFrame;
      window.requestAnimationFrame=function(callback){
        if(callback.toString().includes('data-category-tool')){window.__heldCategoryFocus.push(callback);return -window.__heldCategoryFocus.length;}
        return window.__nativeCategoryFrame.call(window,callback);
      };
    })()`);
    await openCategoryTool(p,'Sun & Moon through the year');
    await leaveCompactLayers(p);
    await p.evaluate(`[...document.querySelectorAll('.category-map-dock-tool')].find(b=>b.textContent==='Daylight through the year').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`!!document.querySelector('.category-map-dock-sun-location') && !!document.querySelector('[data-band="day"]')`, 'daylight chart');
    await p.evaluate(`(()=>{window.__skyFocusTrace=[];document.addEventListener('focusin',event=>{window.__skyFocusTrace.push({at:performance.now(),name:event.target.name,html:event.target.outerHTML.slice(0,300)});window.__skyFocusTrace=window.__skyFocusTrace.slice(-12);});})()`);
    let toolFocusPending = delayToolFocus;
    const location = async (lat, lon) => {
      await p.evaluate(`document.querySelector('.category-map-dock-sun-location input[name="latitude"]').focus()`);
      assert.equal(await p.evaluate(`document.activeElement?.name`), 'latitude', 'latitude owns focus before native keyboard editing');
      await p.key('a', 'KeyA', 65, 2); await p.call('Input.insertText', { text: String(lat) });
      await p.key('Tab', 'Tab', 9);
      assert.equal(await p.evaluate(`document.activeElement.name`), 'longitude', 'native Tab reaches longitude: '+JSON.stringify(await p.evaluate(`({active:document.activeElement?.outerHTML.slice(0,500),trace:window.__skyFocusTrace,inputs:[...document.querySelectorAll('.category-map-dock-sun-location input')].map(input=>({name:input.name,value:input.value,rect:input.getBoundingClientRect().toJSON(),inert:!!input.closest('[inert]')}))})`)));
      await p.key('a', 'KeyA', 65, 2); await p.call('Input.insertText', { text: String(lon) });
      await p.key('Tab', 'Tab', 9);
      assert.equal(await p.evaluate(`document.activeElement.textContent`), 'Chart location');
      if (toolFocusPending) {
        assert.equal(await p.evaluate(`window.__heldCategoryFocus.length`), 1, 'hold the actual tool-opening callback');
        await p.evaluate(`new Promise(resolve=>{
          window.requestAnimationFrame=window.__nativeCategoryFrame;
          for(const callback of window.__heldCategoryFocus.splice(0))requestAnimationFrame(callback);
          requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        })`);
        assert.equal(await p.evaluate(`document.activeElement.textContent`), 'Chart location', 'delayed category entry preserves the newer keyboard focus: '+JSON.stringify(await p.evaluate(`window.__skyFocusTrace`)));
        toolFocusPending = false;
      }
      await p.key('Enter', 'Enter', 13);
    };
    await location(39.35, -101.71); // Goodland: Mountain local time, explicitly displayed as Central here.
    await p.wait(`document.querySelector('.category-map-dock').textContent.includes('At 39.35°N, 101.71°W')`, 'keyboard-selected Kansas location');
    assert.equal(await p.evaluate(`document.querySelector('.category-map-dock').textContent.includes('All Sun and Moon times use Central time (CDT/CST)')`), true);
    assert.equal(await p.evaluate(`document.querySelector('.category-map-dock').textContent.includes('Mountain clocks read one hour earlier')`), true);
    const before = await p.evaluate(`document.querySelector('[data-band="day"]').getAttribute('d')`);
    await location(39.95, -94.85); // Inside the old rectangle, across the Missouri River from Kansas.
    await p.wait(`document.querySelector('.category-map-dock').textContent.includes('choose coordinates or click inside the state')`, 'outside selection message');
    assert.equal(await p.evaluate(`document.querySelector('[data-band="day"]').getAttribute('d')`), before, 'outside selection preserves the chart');
    const geometry = await p.evaluate(`(() => {const form=document.querySelector('.category-map-dock-sun-location'),figure=document.querySelector('.category-map-dock-hydrograph');return {overflow:document.documentElement.scrollWidth>innerWidth+1,chart:figure.getBoundingClientRect().width,background:getComputedStyle(document.querySelector('.category-map-dock')).backgroundColor,controls:[...form.querySelectorAll('input,button')].map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})),legend:[...figure.querySelectorAll('.category-map-dock-fema-families span')].map(e=>({text:e.textContent,color:getComputedStyle(e).color,width:e.getBoundingClientRect().width}))};})()`);
    assert.equal(geometry.overflow, false); assert.ok(geometry.chart > 150 && geometry.chart <= width);
    assert.ok(geometry.controls.every(r=>r.w>30 && r.h>=32));
    assert.deepEqual(geometry.legend.map(e=>e.text), ['Day','Civil twilight','Nautical','Astronomical','Night']);
    const luminance = color => color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const [red,green,blue,alpha=1]=geometry.background.match(/[\d.]+/g).map(Number);
    const background=luminance(`rgb(${[red,green,blue].map(v=>v*alpha+255*(1-alpha)).join(',')})`);
    assert.ok(geometry.legend.every(e=>(luminance(e.color)+.05)/(background+.05)>=4.5), 'legend uses light text, independently of its dark color chips');
    await p.evaluate(`document.querySelector('.category-map-dock-hydrograph').scrollIntoView({block:'center'})`);
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const shot=await p.call('Page.captureScreenshot', { format:'png' });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `sky-daylight-${width}${delayToolFocus ? '-delayed-focus' : ''}.png`), Buffer.from(shot.data,'base64'));
    }
    await p.evaluate(`[...document.querySelectorAll('.category-map-dock button')].find(b=>b.textContent==='Back to the centre of Kansas').focus()`);
    await p.key('Enter','Enter',13);
    await p.wait(`document.querySelector('.category-map-dock').textContent.includes('At the geographic centre of Kansas, Barton County')`, 'keyboard reset');
    await p.evaluate(`[...document.querySelectorAll('.category-map-dock-tool')].find(b=>b.textContent==='Hide daylight through the year').focus()`);
    await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('[data-band="day"]')`, 'keyboard hides the chart');
  });
}

// Unlike the static dock geometry fixture, these cases open the real Agriculture
// workspace, load the chart through its API effects, and send native input.
// Synthetic values establish UI behavior, not the public provider's history.
const droughtWeekInput = 'input[aria-labelledby="category-map-dock-drought-week"]';
const droughtPlayButton = '.category-map-dock-drought-steps button:last-child';
const droughtSourceLink = '.category-map-dock-drought a[href="https://droughtmonitor.unl.edu/"]';

async function visibleTargetPoint(p, selector) {
  await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})`);
  await p.wait(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),r=node?.getBoundingClientRect();return r&&r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`, 'uncovered drought/navigation target: '+selector);
  return p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,left:r.left,width:r.width};})()`);
}

async function droughtEnter(p, selector) {
  await visibleTargetPoint(p, selector);
  await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  await p.key('Enter','Enter',13);
}

for (const [width, height] of [[1440, 900], [393, 852]]) {
  test(`2D county fallback works with WebGL disabled at ${width}x${height}`, { timeout: 60000 }, async t => {
    const b = await browser(t, 'disabled');
    const p = await pageSession(b, width, height);
    await p.open('/?base=midnight&c=-98,38.5&z=7&motion=off');
    await p.wait(`document.querySelectorAll('[data-county-map-fallback] svg [data-county]').length === 105`, 'the published county boundaries are drawn');
    assert.equal(await p.evaluate(`document.createElement('canvas').getContext('webgl2') === null`), true);
    assert.equal(await p.evaluate(`document.querySelector('.maplibregl-canvas, .map-tool-rail') === null`), true);
    assert.equal(await p.evaluate(`document.querySelector('.map-dock-current-view')?.textContent`), '2D county map');

    const county = '[data-county-map-fallback] [data-county="20173"]';
    const point = await visibleTargetPoint(p, county);
    await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await p.wait(`document.querySelector('[data-county-map-fallback] a[href="/counties/sedgwick"]')?.textContent === 'Open Sedgwick County'`, 'a county click reveals its page');

    await p.evaluate(`document.getElementById('county-map-fallback-selection').focus()`);
    await p.key('Home', 'Home', 36);
    await p.key('ArrowDown', 'ArrowDown', 40);
    await p.wait(`document.querySelector('[data-county="20001"]')?.dataset.selected === 'true'`, 'keyboard selection highlights Allen County');

    await p.evaluate(`document.querySelector('[data-county-map-fallback] button').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector('[aria-label="Map layers"]')?.getAttribute('aria-hidden') === 'false'`, 'Layer Catalog opens from the fallback');
  });
}

test('Explorer uses MapLibre when WebGL2 is available and falls back if context creation fails', { timeout: 60000 }, async t => {
  const b = await browser(t);
  const p = await pageSession(b, 1440, 900);
  const url = '/?base=midnight&c=-98,38.5&z=7&motion=off';
  await p.open(url);
  await p.wait(`!!document.querySelector('#map-canvas .maplibregl-canvas') && !!document.querySelector('.map-tool-rail')`, 'the full map and its controls start');
  assert.equal(await p.evaluate(`document.querySelector('[data-county-map-fallback]') === null`), true);

  await p.open(url, null, `const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
      return kind === 'webgl2' && this.classList.contains('maplibregl-canvas') ? null : getContext.call(this, kind, ...args);
    };`);
  await p.wait(`document.querySelectorAll('[data-county-map-fallback] svg [data-county]').length === 105`, 'MapLibre context creation failure opens the county map');
  assert.equal(await p.evaluate(`document.createElement('canvas').getContext('webgl2') !== null`), true, 'the independent preflight could create a WebGL2 context');
});

async function openDroughtWorkbench(p, { motion = false } = {}) {
  await p.call('Emulation.setEmulatedMedia', { features: [{ name:'prefers-reduced-motion', value:motion?'no-preference':'reduce' }] });
  await p.open('/?motion=off'); await readyWelcome(p);
  await revealControl(p,'.topic-agriculture');
  await p.evaluate(`document.querySelector('.topic-agriculture').focus()`); await p.key('Enter','Enter',13);
  await p.wait(`!document.querySelector('.living-welcome') && document.querySelector('[aria-label="Layer topic"]')?.value==='agriculture'`, 'actual Agriculture map entry');
  await p.wait(`!!document.querySelector('[data-county-map-fallback]')`, 'the 2D map is present when WebGL2 is unavailable');
  await openCategoryTool(p,'Drought history & change');
  await droughtEnter(p,'[data-category-tool="drought"]');
  await p.wait(`document.querySelector('[data-category-tool="drought"]')?.getAttribute('aria-pressed')==='true'`, 'Drought Monitor enabled through its visible control');
}

async function droughtSource(p) {
  const source = await p.evaluate(`(()=>{const a=document.querySelector(${JSON.stringify(droughtSourceLink)});return a&&{text:a.textContent,href:a.href,target:a.target,rel:a.rel};})()`);
  assert.deepEqual(source, { text:'U.S. Drought Monitor source ↗', href:'https://droughtmonitor.unl.edu/', target:'_blank', rel:'noreferrer' }, 'the loaded instrument identifies its public source');
}

async function droughtLoaded(p, week) {
  await p.wait(`document.querySelector(${JSON.stringify(droughtWeekInput)})?.getAttribute('aria-valuetext')===${JSON.stringify(week.label)} && document.querySelector('.category-map-dock-drought .category-map-dock-reading')?.textContent.startsWith(${JSON.stringify('Valid '+week.label)})`, 'selected historical week loaded: '+week.date);
}

async function droughtScroll(p, selector, touch = false) {
  await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollTo({top:0,behavior:'instant'})`);
  // Let the compositor commit the reset, then start on passive panel content.
  // A native range input can consume a touch gesture intended for scrolling.
  await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
  const before = await p.evaluate(`(()=>{
    const node=document.querySelector(${JSON.stringify(selector)}),r=node.getBoundingClientRect();
    const points=[.75,.6,.45].flatMap(fraction=>[{x:r.left+r.width/2,y:r.top+r.height*fraction},{x:r.left+8,y:r.top+r.height*fraction}]);
    const point=points.find(point=>{const hit=document.elementFromPoint(point.x,point.y);return hit&&node.contains(hit)&&!hit.closest('button,input,select,a,summary,[role="slider"]');});
    if(!point)throw new Error('No visible passive panel content for native scrolling');
    const hit=document.elementFromPoint(point.x,point.y),ancestors=[];
    for(let current=hit;current;current=current.parentElement)ancestors.push({tag:current.tagName,class:String(current.className),touchAction:getComputedStyle(current).touchAction});
    const state={point,top:node.scrollTop,max:node.scrollHeight-node.clientHeight,height:r.height,target:{tag:hit.tagName,class:String(hit.className)},ancestors,page:[scrollX,scrollY],viewport:{width:innerWidth,height:innerHeight,outerWidth,outerHeight}};
    window.__droughtScrollTrace={before:state,events:[]};
    for(const type of ['touchstart','touchmove','touchcancel','scroll'])node.addEventListener(type,event=>{queueMicrotask(()=>window.__droughtScrollTrace.events.push({type:event.type,trusted:event.isTrusted,prevented:event.defaultPrevented,target:String(event.target?.className),top:node.scrollTop}));},{passive:true,once:true});
    return state;
  })()`);
  assert.ok(before.max>2, 'the real panel content needs scrolling');
  if (touch) {
    const {x,y}=before.point,distance=Math.min(80,before.height*.3);
    await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(let index=1;index<=8;index++){
      await p.call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-distance*index/8}]});
      await pause(25);
    }
    await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } else {
    await p.call('Input.dispatchMouseEvent', { type:'mouseMoved', ...before.point });
    await p.call('Input.dispatchMouseEvent', { type:'mouseWheel', ...before.point, deltaX:0, deltaY:240 });
  }
  try {
    await p.wait(`document.querySelector(${JSON.stringify(selector)}).scrollTop>1`, 'native gesture scrolls the instrument itself');
  } catch(error) {
    throw new Error(error.message+'; drought native-scroll trace: '+JSON.stringify(await p.evaluate(`window.__droughtScrollTrace`)));
  }
  if(touch){
    const events=await p.evaluate(`window.__droughtScrollTrace.events`);
    assert.ok(['touchstart','touchmove'].every(type=>events.some(event=>event.type===type&&event.trusted)), 'the panel received trusted native touch input');
  }
  assert.deepEqual(await p.evaluate(`[scrollX,scrollY]`), before.page, 'the gesture does not displace the page');
  assert.equal(await p.evaluate(`document.documentElement.scrollWidth>innerWidth+1`), false, 'no horizontal page overflow');
}

for (const [width,height,touch] of [[1440,900,false],[1366,500,false],[393,852,true],[844,393,true]]) {
  test(`drought chart remains usable above unsupported WebGL at ${width}x${height}`, { timeout:120000 }, async t => {
    const fixtures = droughtBrowserFixtures(origin,{history:'held'});
    t.after(()=>fixtures.assertDrained());
    const b=await browser(t),p=await pageSession(b,width,height,fixtures);
    if(touch){
      await p.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
      await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    }
    await openDroughtWorkbench(p);
    await p.wait(`document.querySelector('.category-map-dock-drought [role="status"]')?.textContent==='Loading Kansas drought history…'`, 'independent history request announces loading');
    await p.wait(`document.querySelector('.category-map-dock-drought .category-map-dock-reading')?.textContent.startsWith('Valid ')`, 'weekly map can finish while history is still pending');
    await droughtSource(p);
    assert.equal(await p.evaluate(`!!document.querySelector('.category-map-dock-drought-chart')`),false,'pending history is not presented as a loaded chart');
    await fixtures.releaseHistory();
    await p.wait(`document.querySelectorAll('.category-map-dock-drought-chart svg path').length===5 && !document.querySelector('.category-map-dock-drought [role="status"]')`, 'five hydrated drought bands replace the history loading state');
    await droughtLoaded(p,fixtures.newest); await droughtSource(p);
    const chart = await visibleTargetPoint(p,'.category-map-dock-drought-chart svg');
    assert.ok(chart.width>150,'chart has readable layout width');
    assert.equal(await p.evaluate(`[...document.querySelectorAll('.category-map-dock-drought-chart svg path')].every(path=>{const box=path.getBBox();return box.width>0&&box.height>0&&getComputedStyle(path).fill!=='none';})`),true,'all five filled bands have rendered SVG geometry');
    assert.equal(await p.evaluate(`!!document.querySelector('.living-welcome,.welcome-focus')`),false,'welcome and its chosen-map panel cannot cover the open chart');
    await droughtScroll(p,'.category-map-dock',touch);

    // Home/End and arrows must drive both the accessible date and the real
    // dated API request. A held map separately exercises weekly loading.
    if(width===1440)fixtures.holdMap(fixtures.weeks[0].date);
    await visibleTargetPoint(p,droughtWeekInput); await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).focus()`);
    await p.key('Home','Home',36);
    await p.wait(`document.querySelector(${JSON.stringify(droughtWeekInput)})?.value==='0'`, 'Home selects the first historical week');
    if(width===1440){
      await p.wait(`document.querySelector('.category-map-dock-drought .category-map-dock-reading')?.textContent.startsWith('Reading the Drought Monitor')`, 'weekly map loading remains distinct from history loading');
      assert.equal(await p.evaluate(`document.querySelectorAll('.category-map-dock-drought-chart svg path').length`),5,'historical chart stays available while the selected map loads');
      await droughtSource(p); await fixtures.releaseMap(fixtures.weeks[0].date);
    }
    await droughtLoaded(p,fixtures.weeks[0]);
    assert.equal(await p.evaluate(`document.querySelector('[aria-label="Week before"]').disabled`),true,'the first USDM week is a real boundary');
    await p.key('ArrowRight','ArrowRight',39); await droughtLoaded(p,fixtures.weeks[1]);
    assert.ok(fixtures.hits.maps.includes(fixtures.weeks[1].date),'native keyboard selection requests its historical map');
    await p.key('End','End',35); await droughtLoaded(p,fixtures.newest);
    assert.equal(await p.evaluate(`document.querySelector('[aria-label="Week after"]').disabled`),true,'Newest is the final available week');
    await p.key('ArrowLeft','ArrowLeft',37); await droughtLoaded(p,fixtures.weeks.at(-2));

    const point=await visibleTargetPoint(p,'.category-map-dock-drought-chart svg');
    const at={x:point.left+point.width*20/(fixtures.weeks.length-1),y:point.y};
    if(touch){
      await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...at,id:1,radiusX:2,radiusY:2,force:1}]});
      await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,...at,button:'left',clickCount:1});
    await droughtLoaded(p,fixtures.weeks[20]);
    assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).value`),'20','a native chart click/tap selects the plotted week');
    await droughtEnter(p,'.category-map-dock-drought-steps button:nth-child(2)'); await droughtLoaded(p,fixtures.newest);
    await p.key('Tab','Tab',9);
    assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(droughtSourceLink)})`),true,'keyboard Tab reaches the always-present source link when disabled playback/next-week controls are skipped');
    await visibleTargetPoint(p,droughtSourceLink);
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){
      await visibleTargetPoint(p,'.category-map-dock-drought-chart svg');
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
      const shot=await p.call('Page.captureScreenshot',{format:'png'});
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`drought-chart-${width}x${height}.png`),Buffer.from(shot.data,'base64'));
    }
    const comparison='.category-map-dock-drought-compare';
    const comparisonSummary=comparison+' > summary';
    const comparisonResult=comparison+' [data-comparison-result]';
    const comparisonSeverity=comparison+' select';
    const comparisonA=comparison+' [data-comparison-week="a"] input[type=date]';
    const comparisonB=comparison+' [data-comparison-week="b"] input[type=date]';
    const comparisonNext=comparison+' [aria-label="Next recorded week for A"]';
    const mapRequests=[...fixtures.hits.maps], historyRequests=fixtures.hits.history;
    const isoDate=week=>week.date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    const assertComparison=async (index, severity) => {
      const change=fixtures.newest.shares[severity]-fixtures.weeks[index].shares[severity];
      const message=await p.evaluate(`document.querySelector(${JSON.stringify(comparisonResult)})?.textContent`);
      assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(comparisonA)})?.value`),isoDate(fixtures.weeks[index]));
      assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(comparisonB)})?.value`),isoDate(fixtures.newest));
      assert.equal(message,`Week B is ${change.toFixed(2)} percentage points higher than week A.`);
    };
    assert.match(await p.evaluate(`document.querySelector(${JSON.stringify(comparisonSummary)})?.textContent`),/Compare two weeks/);
    assert.equal(await p.evaluate(`!!document.querySelector(${JSON.stringify(comparisonResult)})`),false,'collapsed comparison has no status to announce');
    await droughtEnter(p,comparisonSummary);
    await p.wait(`document.querySelector(${JSON.stringify(comparison)})?.open && document.querySelector(${JSON.stringify(comparisonResult)})?.getAttribute('role')==='status'`, 'keyboard opens the drought comparison and exposes the result');
    await assertComparison(0,2);
    if (!touch) {
      const previous=comparison+' [aria-label="Previous recorded week for A"]';
      await droughtEnter(p,previous);
      assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(previous)}) && document.activeElement.getAttribute('aria-disabled')==='true'`),true,'the first-week boundary preserves keyboard focus');
      await assertComparison(0,2);
    }

    if(touch){
      const {x,y}=await visibleTargetPoint(p,comparisonNext);
      await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1,radiusX:2,radiusY:2,force:1}]});
      await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else await droughtEnter(p,comparisonNext);
    await p.wait(`document.querySelector(${JSON.stringify(comparisonA)})?.value===${JSON.stringify(isoDate(fixtures.weeks[1]))}`, 'native input advances only comparison week A');
    await assertComparison(1,2);
    await visibleTargetPoint(p,comparisonSeverity);
    await p.evaluate(`document.querySelector(${JSON.stringify(comparisonSeverity)}).focus()`);
    await p.key('Home','Home',36);
    await p.wait(`document.querySelector(${JSON.stringify(comparisonSeverity)})?.value==='0'`, 'native keyboard changes the severity threshold');
    await assertComparison(1,0);
    await visibleTargetPoint(p,comparisonResult);
    assert.equal(await p.evaluate(`document.documentElement.scrollWidth>innerWidth+1 || document.querySelector('.category-map-dock').scrollWidth>document.querySelector('.category-map-dock').clientWidth+1`),false,'the expanded comparison fits the viewport and the dock');
    await droughtLoaded(p,fixtures.newest);
    assert.deepEqual(fixtures.hits.maps,mapRequests,'comparison controls do not request a different map');
    assert.equal(fixtures.hits.history,historyRequests,'comparison reuses the loaded statewide history');

    await droughtEnter(p,'.category-map-dock-close');
    const opener=width<=1100?'.map-dock-map-menu > summary':'.map-dock-actions > button:nth-child(2)';
    await p.wait(`!document.querySelector('.category-map-dock') && document.activeElement===document.querySelector(${JSON.stringify(opener)})`, 'close returns focus to the visible Layers opener or its closed-menu summary');
    await visibleTargetPoint(p,opener);

    // The panel previously called Inside this map lives in quick start. Its
    // actual desktop disclosure must remain usable after the chart closes.
    await droughtEnter(p,'.guide-trigger'); await readyWelcome(p);
    assert.equal(await p.evaluate(`!!document.querySelector('.category-map-dock')`),false,'quick start excludes the chart dock');
    if(width>1100){
      await droughtEnter(p,'.welcome-focus-more > summary');
      await p.wait(`document.querySelector('.welcome-focus-more')?.open`, 'About this map and its records expands');
      const overflow=await p.evaluate(`document.querySelector('.welcome-focus').scrollHeight-document.querySelector('.welcome-focus').clientHeight`);
      if(height<=500)assert.ok(overflow>2,'the short-height chosen-map panel has real overflow');
      if(overflow>2)await droughtScroll(p,'.welcome-focus');
      await visibleTargetPoint(p,'.welcome-focus-actions .welcome-primary');
    }else{
      assert.equal(await p.evaluate(`!!document.querySelector('.welcome-focus')`),false,'compact layouts use the responsive chooser instead of the desktop aside');
      await revealControl(p,'.topic-agriculture');
    }
    t.diagnostic(JSON.stringify({viewport:{width,height,touch},syntheticWeeks:fixtures.weeks.length,datedMapRequests:fixtures.hits.maps}));
  });
}

test('drought comparison survives reopening and the shared view restores it in a fresh phone tab', { timeout:120000 }, async t => {
  const fixtures=droughtBrowserFixtures(origin), recipient=droughtBrowserFixtures(origin);
  t.after(()=>{fixtures.assertDrained();recipient.assertDrained();});
  const b=await browser(t),p=await pageSession(b,1440,900,fixtures);
  await openDroughtWorkbench(p);
  await droughtLoaded(p,fixtures.newest);
  const summary='.category-map-dock-drought-compare > summary';
  const result='.category-map-dock-drought-compare [data-comparison-result]';
  const severity='.category-map-dock-drought-compare select';
  const dates=`[...document.querySelectorAll('.category-map-dock-drought-compare input[type=date]')].map(input=>input.value.replaceAll('-',''))`;
  const expected=[fixtures.weeks[1].date, fixtures.weeks.at(-2).date];
  const expectedResult='Both weeks cover the same share of Kansas.';
  const hasSelections=`JSON.stringify(${dates})===${JSON.stringify(JSON.stringify(expected))} && document.querySelector(${JSON.stringify(severity)})?.value==='4' && document.querySelector(${JSON.stringify(result)})?.textContent===${JSON.stringify(expectedResult)}`;
  const mapRequests=[...fixtures.hits.maps], historyRequests=fixtures.hits.history;

  await droughtEnter(p,summary);
  await p.wait(`!!document.querySelector(${JSON.stringify(result)})`, 'comparison controls open');
  await droughtEnter(p,'[aria-label="Next recorded week for A"]');
  await droughtEnter(p,'[aria-label="Previous recorded week for B"]');
  await visibleTargetPoint(p,severity);
  await p.evaluate(`document.querySelector(${JSON.stringify(severity)}).focus()`);
  await p.key('End','End',35);
  await p.wait(hasSelections,'both dates, severity and computed result update');
  await droughtEnter(p,'.category-map-dock-close');
  await p.wait(`!document.querySelector('.category-map-dock')`, 'closing removes the dock');
  await openCategoryTool(p,'Drought history & change');
  await p.wait(hasSelections,'a remounted dock reopens the selected comparison');
  assert.deepEqual(fixtures.hits.maps,mapRequests,'reopening never changes the map week');
  assert.equal(fixtures.hits.history,historyRequests,'reopening reuses the loaded history');

  await droughtEnter(p,'summary[aria-label="More site actions"]');
  await p.wait(`document.querySelector('.header-overflow-menu').open`,'More opens the share action');
  await droughtEnter(p,'.share-action');
  await p.wait(`document.querySelector('#map-share-dialog')?.open`,'Share current view presents its link');
  const share=new URL(await p.evaluate(`document.querySelector('#map-share-dialog textarea').value`));
  assert.equal(share.searchParams.get('drought'),'newest');
  assert.equal(share.searchParams.get('droughtCompare'),`${expected.join(',')},4,1`);

  const phone=await pageSession(b,393,852,recipient);
  await phone.call('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});
  await phone.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await phone.open(share.pathname+share.search);
  await phone.wait(hasSelections,'a fresh phone-sized tab opens the exact shared comparison');
  await visibleTargetPoint(phone,result);
  await droughtLoaded(phone,recipient.newest);
  assert.deepEqual(recipient.hits.maps,[recipient.newest.date],'receiving the link reads just the original map week');
});

test('drought retained history discloses the original retrieval and keeps comparison usable on a phone', { timeout:90000 }, async t => {
  const retrievedAt='2026-11-22T12:00:00.000Z';
  const fixtures=droughtBrowserFixtures(origin,{retained:'incomplete',retrievedAt});
  t.after(()=>fixtures.assertDrained());
  const b=await browser(t),p=await pageSession(b,393,852,fixtures);
  await p.call('Emulation.setDeviceMetricsOverride',{width:393,height:852,deviceScaleFactor:1,mobile:true});
  await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await openDroughtWorkbench(p);
  await droughtLoaded(p,fixtures.newest);
  const notice='.category-map-dock-drought [role="status"]';
  await p.wait(`document.querySelector(${JSON.stringify(notice)})?.textContent.includes('The USDM returned an incomplete Kansas history.')`, 'retained history visibly identifies the incomplete refresh');
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(notice + ' time')})?.dateTime`),retrievedAt);
  await visibleTargetPoint(p,notice);
  assert.equal(await p.evaluate(`document.querySelectorAll('.category-map-dock-drought-chart svg path').length`),5,'the retained series still draws');
  await droughtEnter(p,'.category-map-dock-drought-compare > summary');
  await p.wait(`document.querySelector('[data-comparison-result]')?.textContent==='Week B is 9.00 percentage points higher than week A.'`,'comparison uses the retained dates');
  const next=await visibleTargetPoint(p,'[aria-label="Next recorded week for A"]');
  await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:next.x,y:next.y,id:1}]});
  await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.wait(`document.querySelector('[data-comparison-result]')?.textContent==='Week B is 8.00 percentage points higher than week A.'`,'native touch steps a retained comparison week');
  assert.equal(fixtures.hits.history,1,'comparison reuses the retained response');
  assert.deepEqual(fixtures.hits.maps,[fixtures.newest.date],'comparison does not fetch another map');
});

test('drought statistics failure preserves a usable weekly reading and public source', { timeout:90000 }, async t => {
  const fixtures=droughtBrowserFixtures(origin,{history:'failed'});
  t.after(()=>fixtures.assertDrained());
  const b=await browser(t),p=await pageSession(b,1440,900,fixtures);
  await openDroughtWorkbench(p);
  await p.wait(`document.querySelector('.category-map-dock-drought')?.textContent.includes('The USDM statistics did not answer; the shares are measured on the map.')`, 'history failure is explicit');
  await p.wait(`document.querySelector('.category-map-dock-drought .category-map-dock-reading')?.textContent.startsWith('Valid ')`, 'the separate weekly response still renders');
  assert.equal(await p.evaluate(`!!document.querySelector('.category-map-dock-drought [role="status"],.category-map-dock-drought-chart')`),false,'failed history neither spins forever nor invents a time series');
  assert.match(await p.evaluate(`document.querySelector('.category-map-dock-drought .category-map-dock-reading').textContent`),/shares measured on the map/);
  await droughtSource(p); await visibleTargetPoint(p,droughtSourceLink);
});

test('drought playback pauses while quick start, Reports or Stories owns the screen', { timeout:120000 }, async t => {
  const fixtures=droughtBrowserFixtures(origin);
  t.after(()=>fixtures.assertDrained());
  const b=await browser(t),p=await pageSession(b,1440,900,fixtures);
  await openDroughtWorkbench(p,{motion:true}); await droughtLoaded(p,fixtures.newest);
  await visibleTargetPoint(p,droughtWeekInput); await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).focus()`); await p.key('Home','Home',36);
  await droughtLoaded(p,fixtures.weeks[0]);
  await droughtEnter(p,droughtPlayButton);
  await p.wait(`Number(document.querySelector(${JSON.stringify(droughtWeekInput)})?.value)>=1`, 'playback advances a historical week');
  await droughtEnter(p,droughtPlayButton);
  const paused=await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).value`);
  await pause(1700);
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).value`),paused,'explicit Pause keeps the selected date');

  const workspaceButton=async(title,scope)=>{
    await p.evaluate(`(()=>{const button=[...document.querySelectorAll(${JSON.stringify(scope+' button')})].find(node=>node.textContent.trim()===${JSON.stringify(title)});if(!button)throw new Error('Missing workspace action');button.scrollIntoView({block:'center',behavior:'instant'});button.focus();})()`);
    await p.key('Enter','Enter',13);
  };
  for(const destination of ['quick start','Reports','Stories']){
    const index=Number(await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).value`));
    await droughtLoaded(p,fixtures.weeks[index]); // Arm Play only after its map is loaded.
    const requests=fixtures.hits.maps.length;
    await droughtEnter(p,droughtPlayButton);
    await p.wait(`document.querySelector(${JSON.stringify(droughtPlayButton)})?.getAttribute('aria-pressed')==='true'`, 'loaded-week advance timer is armed');
    if(destination==='quick start'){
      await droughtEnter(p,'.guide-trigger'); await readyWelcome(p);
    }else{
      if(!await p.evaluate(`document.querySelector('.header-overflow-menu').open`))await droughtEnter(p,'summary[aria-label="More site actions"]');
      await workspaceButton(destination,'.header-overflow-workspaces');
      await p.wait(`document.querySelector('.primary-workspace-surface')?.dataset.workspace===${JSON.stringify(destination.toLowerCase())}`, destination+' is visible');
    }
    assert.equal(await p.evaluate(`!!document.querySelector('.category-map-dock')`),false,'the covered instrument is not mounted');
    await pause(1700); // Beyond the production 1200 ms advance interval.
    assert.equal(fixtures.hits.maps.length,requests,destination+' cancels a pending advance before another map request');
    if(destination==='quick start')await droughtEnter(p,'.welcome-skip');
    else await workspaceButton('Return to map','[aria-label="Report and story workspaces"]');
    await droughtLoaded(p,fixtures.weeks[index]);
    assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(droughtWeekInput)}).value`),String(index),destination+' preserves the date');
    assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(droughtPlayButton)}).getAttribute('aria-pressed')`),'false','returning to the map does not resume hidden playback');
  }
  await droughtEnter(p,droughtPlayButton);
  await p.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await p.wait(`document.querySelector(${JSON.stringify(droughtPlayButton)})?.disabled && document.querySelector(${JSON.stringify(droughtPlayButton)})?.getAttribute('aria-pressed')==='false'`, 'reduced motion disables and stops playback');
});

for(const nextOwner of ['newer keyboard focus','reopened tool']){
  test(`drought close handoff preserves ${nextOwner}`, { timeout:90000 }, async t => {
    const fixtures=droughtBrowserFixtures(origin);
    t.after(()=>fixtures.assertDrained());
    const b=await browser(t),p=await pageSession(b,393,852,fixtures);
    await openDroughtWorkbench(p); await droughtLoaded(p,fixtures.newest);
    // Delay only the production close callback, as the existing Sky test delays
    // its entry callback. All asserted outcomes are real focus/navigation state.
    await p.evaluate(`(()=>{window.__droughtCloseFrames=[];window.__droughtNativeFrame=window.requestAnimationFrame;window.requestAnimationFrame=function(callback){if(callback.toString().includes('[data-category-dock-return]')){window.__droughtCloseFrames.push(callback);return -window.__droughtCloseFrames.length;}return window.__droughtNativeFrame.call(window,callback);};})()`);
    await droughtEnter(p,'.category-map-dock-close');
    await p.wait(`!document.querySelector('.category-map-dock') && window.__droughtCloseFrames.length===1`, 'actual close focus handoff is pending');
    if(nextOwner==='newer keyboard focus'){
      await p.evaluate(`document.querySelector('.guide-trigger').focus()`); await p.key('Tab','Tab',9);
      await p.evaluate(`void(window.__droughtNextFocus=document.activeElement)`);
      assert.equal(await p.evaluate(`document.activeElement===document.body || !!document.activeElement.closest('[inert]')`),false,'a newer native Tab choice owns visible focus');
    }else{
      await openCategoryTool(p,'Drought history & change');
      await p.wait(`document.activeElement?.matches('[data-category-tool="drought"]')`, 'new tool entry completes its own focus handoff');
      await p.evaluate(`void(window.__droughtNextFocus=document.activeElement)`);
    }
    await p.evaluate(`new Promise(resolve=>{window.requestAnimationFrame=window.__droughtNativeFrame;for(const callback of window.__droughtCloseFrames.splice(0))requestAnimationFrame(callback);requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})`);
    assert.equal(await p.evaluate(`document.activeElement===window.__droughtNextFocus`),true,'delayed close cannot steal the newer focus owner');
    if(nextOwner==='reopened tool')assert.equal(await p.evaluate(`!!document.activeElement.closest('.category-map-dock')`),true,'the reopened dock keeps focus');
  });
}

for (const width of [1280, 390]) {
  test(`terrain detail automatic fallback and ready recovery at ${width}px (synthetic DEM transport)`, { timeout: 150000 }, async t => {
    const fixtures = await terrainBrowserFixtures(origin);
    const b = await browser(t), p = await pageSession(b, width, 844, fixtures);
    await p.open('/?base=midnight&scene=elevation-3d&c=-98,38.5&z=10.5&p=58&motion=off&panel=scene');
    const ready = provider => `document.querySelector('.terrain-mode-source')?.textContent.includes('${provider} · DEM ready') && document.querySelector('.screenreader-status')?.textContent.includes('The map is ready') && !document.querySelector('.runtime-degraded-banner')`;
    await p.wait(ready('Mapzen'), 'initial Mapzen surface and runtime are ready');
    assert.equal(fixtures.hits.usgs, 0, 'regional view retains Mapzen');
    await p.evaluate(`void window.__terrainAcceptanceMap.jumpTo({zoom:12})`);
    await p.wait(ready('Mapzen'), 'automatic 3DEP outage recovers to Mapzen and runtime ready');
    await p.wait(`window.__terrainAcceptanceAnnouncements?.some(text=>text.includes('did not load'))`, 'fallback announcement');
    assert.ok(fixtures.hits.usgs > 0, 'real 3DEP requests hit the failed transport');
    assert.ok(fixtures.hits.mapzen > 0 && fixtures.hits.instrumented > 0);
    await p.evaluate(`void window.__terrainAcceptanceMap.fire('error',{sourceId:'kfm-terrain-dem',source:{type:'raster-dem',tiles:['/api/3dep-dem-tile?v=2&z={z}&x={x}&y={y}']},error:new Error('Synthetic late 3DEP failure')})`);
    await p.evaluate(`void window.__terrainAcceptanceMap.triggerRepaint()`);
    await p.wait(ready('Mapzen'), 'late replaced-source failure leaves runtime ready');
    const surface = await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap;return {source:m.getTerrain()?.source,elevation:m.queryTerrainElevation(m.getCenter()),pitch:m.getPitch(),attribution:document.querySelector('.maplibregl-ctrl-attrib')?.textContent,status:document.querySelector('.terrain-mode-source')?.textContent};})()`);
    assert.equal(surface.source, 'kfm-terrain-dem'); assert.ok(surface.elevation > 0 && Number.isFinite(surface.elevation), 'loaded elevation still drives the real terrain mesh');
    assert.ok(surface.pitch > 40); assert.match(surface.attribution, /Mapzen/); assert.doesNotMatch(surface.attribution, /dynamic DEM mosaic/);
    assert.match(surface.status, /coarse beyond z11/);
    const before = await p.evaluate(`window.__terrainAcceptanceMap.getCenter().lng`);
    await p.evaluate(`window.__terrainAcceptanceMap.getCanvas().focus()`); await p.key('ArrowRight', 'ArrowRight', 39);
    await p.wait(`window.__terrainAcceptanceMap.getCenter().lng !== ${before} && !window.__terrainAcceptanceMap.isMoving()`, 'keyboard pan still works in 3D');
    await p.key('ArrowRight', 'ArrowRight', 39, 8);
    await p.wait(`Math.abs(window.__terrainAcceptanceMap.getBearing())>1 && !window.__terrainAcceptanceMap.isMoving()`, 'keyboard 3D rotation still works');
    await p.wait(ready('Mapzen'), 'navigation settles back to ready');
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const capture = await p.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `terrain-fallback-${width}.png`), Buffer.from(capture.data, 'base64'));
    }
    t.diagnostic(JSON.stringify({ transport: 'synthetic elevations; no provider I/O', hits: fixtures.hits, surface }));
  });
}

test('terrain detail successful 3DEP and manual provider recovery (synthetic DEM transport)', { timeout: 150000 }, async t => {
  const fixtures = await terrainBrowserFixtures(origin, { fail3dep: false, traceReadiness: true });
  const b = await browser(t), p = await pageSession(b, 1280, 844, fixtures);
  await p.open('/?base=midnight&scene=elevation-3d&c=-98,38.5&z=12&p=58&motion=off&panel=scene');
  const ready = provider => `document.querySelector('.terrain-mode-source')?.textContent.includes('${provider} · DEM ready') && document.querySelector('.screenreader-status')?.textContent.includes('The map is ready') && !document.querySelector('.runtime-degraded-banner')`;
  const captureReadiness = async result => {
    const observed = await p.evaluate(`(()=>{
      const m=window.__terrainAcceptanceMap, source=m?.getSource('kfm-terrain-dem');
      const text=selector=>document.querySelector(selector)?.textContent.slice(0,1000)??null;
      return {
        terrain:text('.terrain-mode-source'),runtime:text('.screenreader-status'),degraded:text('.runtime-degraded-banner'),
        announcements:(window.__terrainAcceptanceAnnouncements??[]).slice(-8).map(value=>value.slice(0,300)),
        trace:window.__terrainAcceptanceTrace??null,
        map:m?{styleLoaded:m.isStyleLoaded(),tilesLoaded:m.areTilesLoaded(),loaded:m.loaded(),moving:m.isMoving(),
          zoom:m.getZoom(),pitch:m.getPitch(),terrain:m.getTerrain(),terrainSourceLoaded:source?m.isSourceLoaded('kfm-terrain-dem'):null,
          terrainTiles:source?.serialize()?.tiles?.slice(0,2)??[],
          sources:Object.keys(m.getStyle()?.sources??{}).slice(0,64).map(id=>({id,loaded:m.isSourceLoaded(id)}))}:null
      };
    })()`);
    const diagnostic = { phase: 'automatic-3dep-readiness', result, transport: 'synthetic elevations; no provider I/O',
      responses: fixtures.transport, hits: { ...fixtures.hits }, observed };
    t.diagnostic(JSON.stringify(diagnostic));
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const name = join(process.env.KFM_WORKSPACE_SCREENSHOTS, 'terrain-detail-readiness-' + result);
      await writeFile(name + '.json', JSON.stringify(diagnostic, null, 2));
      if (result === 'failure') {
        const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        await writeFile(name + '.png', Buffer.from(shot.data, 'base64'));
      }
    }
    return observed.trace;
  };
  try {
    await p.wait(ready('USGS 3DEP'), 'automatic successful 3DEP is runtime ready');
  } catch (error) {
    // Preserve the failed readiness assertion, including when capture fails.
    try {
      await captureReadiness('failure');
    } catch (diagnosticError) {
      t.diagnostic('Terrain readiness evidence capture failed: ' + String(diagnosticError).slice(0,1000));
    }
    throw error;
  }
  const initialTrace = await captureReadiness('ready');
  assert.ok(initialTrace.events.some(event => event.currentTerrain?.provider === 'usgs-3dep' && event.currentTerrain.loaded), 'trace observes real initial DEM readiness');
  assert.deepEqual(initialTrace.observationErrors, [], 'passive readiness observation remains healthy');
  assert.ok(await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap;const tiles=m.style.tileManagers['kfm-terrain-dem']?._inViewTiles.getAllTiles();return !!tiles?.some(t=>t.state==='loaded'&&t.actor&&t.dem)&&m.queryTerrainElevation(m.getCenter())>0;})()`), 'ready 3DEP has current decoded in-view mesh data and a real renderer elevation');
  assert.match(await p.evaluate(`document.querySelector('.maplibregl-ctrl-attrib').textContent`), /3D Elevation Program/);
  const choose = async provider => p.evaluate(`(()=>{const e=document.querySelector('[aria-label="Terrain elevation source"]');e.value=${JSON.stringify(provider)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await choose('mapzen'); await p.wait(ready('Mapzen'), 'manual Mapzen choice is ready');
  const requests = fixtures.hits.usgs;
  await p.evaluate(`void window.__terrainAcceptanceMap.jumpTo({zoom:13})`);
  await p.wait(ready('Mapzen'), 'manual choice remains Mapzen past threshold');
  assert.equal(fixtures.hits.usgs, requests, 'manual selection disables automatic detail');
  fixtures.fail3dep(true); await choose('usgs-3dep');
  await p.wait(`document.querySelector('.terrain-mode-source')?.textContent.includes('USGS 3DEP · DEM unavailable') && !!document.querySelector('.runtime-degraded-banner')`, 'genuine manual provider failure remains visible');
  await p.wait(`document.querySelector('.runtime-degraded-banner')?.textContent.includes('Retry the selected DEM in Terrain controls')`, 'the failure retains an actionable recovery message after map health updates');
  assert.doesNotMatch(await p.evaluate(`document.querySelector('.runtime-degraded-banner').textContent`), /runtime proof is incomplete|MAP_SOURCE_FAILED/, 'the visitor sees recovery instructions instead of an internal diagnostic code');
  await p.evaluate(`[...document.querySelectorAll('button')].find(e=>e.textContent==='Use display DEM').click()`);
  await p.wait(ready('Mapzen'), 'explicit display DEM action restores terrain and runtime');
  assert.match(await p.evaluate(`document.querySelector('.maplibregl-ctrl-attrib').textContent`), /Mapzen/);
  const recoveredTrace = await p.evaluate('window.__terrainAcceptanceTrace');
  assert.ok(recoveredTrace.errors.some(event => event.eventProvider === 'usgs-3dep' && event.error.status === 503), 'trace retains the controlled failed provider event');
  assert.deepEqual(recoveredTrace.observationErrors, []);
  assert.ok(recoveredTrace.events.length <= 256 && recoveredTrace.errors.length <= 64 && fixtures.transport.responses.length <= 256, 'trace storage remains bounded');
});

// Preserve existing successful/failure journeys; this adds a partial-progress
// transport case rather than increasing their wait budget.
for (const width of [1280, 390]) {
  test(`terrain detail delayed successful 3DEP at ${width}px (synthetic DEM transport)`, { timeout: 150000 }, async t => {
    const fixtures = await terrainBrowserFixtures(origin, {
      fail3dep: false, traceReadiness: true, delay3dep: { after: 8, releaseAfterMs: 12_000, minimumHoldMs: 6_000 },
    });
    const b = await browser(t), p = await pageSession(b, width, 844, fixtures);
    await p.open('/?base=midnight&scene=elevation-3d&c=-98,38.5&z=12&p=58&motion=off&panel=scene');
    await p.wait(`document.querySelector('.terrain-mode-source')?.textContent.includes('USGS 3DEP · DEM ready') && document.querySelector('.screenreader-status')?.textContent.includes('The map is ready') && !document.querySelector('.runtime-degraded-banner')`, 'delayed but progressing 3DEP remains the active ready terrain');
    const observed = await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap;return {trace:window.__terrainAcceptanceTrace,announcements:window.__terrainAcceptanceAnnouncements,template:m.getSource('kfm-terrain-dem').serialize().tiles[0],elevation:m.queryTerrainElevation(m.getCenter()),attribution:document.querySelector('.maplibregl-ctrl-attrib').textContent};})()`);
    // Emit the trace before asserting so a fixture timing failure is diagnosable.
    t.diagnostic(JSON.stringify({ phase: 'delayed-3dep-readiness', width, responses: fixtures.transport, observed }));
    const delivered = fixtures.transport.responses.filter(r => r.provider === 'usgs-3dep' && r.completedAt !== null);
    assert.ok(delivered.some(r => r.completedAt-r.requestedAt >= 5_000), 'at least one actual response was delayed');
    const attached = observed.trace.transitions.find(e => e.terrain?.provider === 'usgs-3dep' && e.attachedTerrain === 'kfm-terrain-dem');
    const settled = observed.trace.transitions.find(e => e.terrain?.provider === 'usgs-3dep' && e.attachedTerrain === 'kfm-terrain-dem' && e.terrain.loaded);
    assert.ok(attached && settled && settled.elapsedMs-attached.elapsedMs > 10_000, 'the actual attached 3DEP mesh settles beyond the original soft cutoff');
    assert.ok(observed.trace.transitions.some(e => e.terrain?.provider === 'usgs-3dep' && e.decodedMeshProgress && !e.terrain.loaded), 'the current mesh decoded a tile before global source settlement');
    assert.ok(!observed.announcements.some(text => text.includes('USGS 3DEP elevation did not load')), 'no false recovery announcement');
    assert.ok(observed.elevation > 0 && Number.isFinite(observed.elevation));
    assert.match(observed.template, /3dep-dem-tile/); assert.match(observed.attribution, /3D Elevation Program/);
    assert.deepEqual(observed.trace.observationErrors, []);
  });
}

// The first terrain frame can freeze a slow device or software renderer for
// seconds. Answers that arrive meanwhile must be read before 3DEP is abandoned.
test('terrain detail frozen page keeps answered 3DEP (synthetic DEM transport)', { timeout: 150000 }, async t => {
  const fixtures = await terrainBrowserFixtures(origin, { fail3dep: false, traceReadiness: true, stallPageMs: 10_500 });
  const b = await browser(t), p = await pageSession(b, 390, 844, fixtures);
  await p.open('/?base=midnight&scene=elevation-3d&c=-98,38.5&z=12&p=58&motion=off&panel=scene');
  await p.wait(`/DEM ready/.test(document.querySelector('.terrain-mode-source')?.textContent) && !document.querySelector('.runtime-degraded-banner')`, 'terrain settles after the freeze');
  const observed = await p.evaluate(`({status:document.querySelector('.terrain-mode-source').textContent,announcements:window.__terrainAcceptanceAnnouncements,transitions:window.__terrainAcceptanceTrace.transitions})`);
  t.diagnostic(JSON.stringify({ phase: 'frozen-page-readiness', hits: fixtures.hits, observed }));
  assert.ok(!observed.announcements.some(text => text.includes('USGS 3DEP elevation did not load')), 'a frozen page is not a provider outage');
  assert.match(observed.status, /USGS 3DEP · DEM ready/);
});

// A relief tile that fails while the view changes is not requested again by
// MapLibre once that view settles, so the gap and its warning would both stay.
test('basemap relief recovers by itself after a brief outage and resize (synthetic DEM transport)', { timeout: 150000 }, async t => {
  const fixtures = await terrainBrowserFixtures(origin);
  const b = await browser(t), p = await pageSession(b, 375, 844, fixtures);
  await p.open('/?base=midnight&c=-98,38.5&z=8&motion=off&panel=layers');
  const relief = `(()=>{const tiles=window.__terrainAcceptanceMap?.style?.tileManagers?.['basemap-relief-dem']?._inViewTiles.getAllTiles()??[];return {total:tiles.length,decoded:tiles.filter(t=>t.state==='loaded'&&t.dem).length,errored:tiles.filter(t=>t.state==='errored').length};})()`;
  const complete = `(r=>r.total>0&&r.decoded===r.total)(${relief})`;
  await p.wait(complete, 'initial relief is complete');
  fixtures.failMapzen(true);
  await p.evaluate(`void window.__terrainAcceptanceMap.jumpTo({center:[-95.7,39.05],zoom:9})`);
  await p.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.wait(`document.querySelector('.status-bar')?.textContent.includes('Background map incomplete') && ${relief}.errored>0`, 'a genuine gap in view is reported');
  const failed = await p.evaluate(relief), camera = await p.evaluate(`JSON.stringify([window.__terrainAcceptanceMap.getCenter(),window.__terrainAcceptanceMap.getZoom()])`);
  fixtures.failMapzen(false);
  await p.wait(`${complete} && !document.querySelector('.status-bar')?.textContent.includes('Background map incomplete')`, 'the relief gap fills and its warning clears without visitor input');
  assert.equal(await p.evaluate(`JSON.stringify([window.__terrainAcceptanceMap.getCenter(),window.__terrainAcceptanceMap.getZoom()])`), camera, 'recovery does not move the map');
  t.diagnostic(JSON.stringify({ phase: 'relief-recovery', failed, recovered: await p.evaluate(relief), hits: fixtures.hits }));

  // A lasting outage stays visible and stops asking after two attempts.
  fixtures.failMapzen(true);
  await p.evaluate(`void window.__terrainAcceptanceMap.jumpTo({center:[-100.9,37.9],zoom:9})`);
  await p.wait(`document.querySelector('.status-bar')?.textContent.includes('Background map incomplete') && ${relief}.errored>0`, 'a lasting outage is reported');
  await pause(24_000);
  const settled = fixtures.hits.mapzen;
  await pause(10_000);
  assert.equal(fixtures.hits.mapzen, settled, 'retries are bounded during a lasting outage');
  assert.match(await p.evaluate(`document.querySelector('.status-bar')?.textContent ?? ''`), /Background map incomplete/, 'a real gap still warns after retries end');
});

// Synthetic native-source transport; real installed WebGL2 shaders, color/ID
// rendering and pointer dispatcher. Native-provider delivery is a separate lane.
for(const width of [1280,390])test(`native cloud GPU picking, display scale and cleanup at ${width}px (synthetic source)`,{timeout:150000},async t=>{
  const fixtures=await nativeLidarBrowserFixtures(origin),b=await browser(t),p=await pageSession(b,width,844,fixtures);
  await p.open('/?motion=off');await readyWelcome(p);
  assert.equal(await p.evaluate(`!!document.querySelector('.living-welcome .terrain-source-entry')`),false,'the Terrain welcome card has no historical pilot subcard');
  await revealControl(p,'.topic-callout.topic-terrain');await p.evaluate(`document.querySelector('.topic-callout.topic-terrain').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`!!document.querySelector('[aria-label="Kansas LiDAR layers"]') && window.__terrainAcceptanceMap?.getProjection()?.type==='mercator'`,'Terrain native source controls ready');
  assert.equal(fixtures.hits.manifest,0,'rendering Terrain controls does not acquire native data');
  // The dock can mount before styleReady enables its native actions. Focusing
  // a disabled button is a no-op and would send Enter to the old close/opener.
  const press=async text=>{await p.wait(`(()=>{const e=[...document.querySelectorAll('.category-map-dock button')].find(e=>e.textContent===${JSON.stringify(text)});if(!e||e.disabled)return false;e.scrollIntoView({block:'center'});e.focus();return document.activeElement===e;})()`,'enabled native action owns keyboard focus: '+text);await p.key('Enter','Enter',13);};
  const openNativeOptions=async()=>{if(await p.evaluate(`!document.querySelector('[data-native-points]').open`)){await p.evaluate(`document.querySelector('[data-native-points]>summary').focus()`);await p.key('Enter','Enter',13);await p.wait(`document.querySelector('[data-native-points]').open`,'secondary raw point options open without acquiring data');}};
  const openGroundModel=async()=>{if(await p.evaluate(`!document.querySelector('.category-map-dock-ground').open`)){await p.evaluate(`const e=document.querySelector('.category-map-dock-ground>summary');e.scrollIntoView({block:'center'});e.focus()`);await p.key('Enter','Enter',13);await p.wait(`document.querySelector('.category-map-dock-ground').open`,'base elevation disclosure opens by keyboard');}};
  const hideControls=async()=>{await p.evaluate(`document.querySelector('.category-map-dock-close').focus()`);await p.key('Enter','Enter',13);await p.wait(`!document.querySelector('.category-map-dock')`,'native layer persists when its controls close');};
  const selectPoint=async point=>{await p.evaluate(`window.__nativeDispatchedPick=null`);for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1});const picked=await p.evaluate('window.__nativeDispatchedPick');assert.ok(picked&&picked.frame>0,'real click synchronously samples the actual displayed ID frame');return {...point,...picked};};
  await openNativeOptions();await press('LiDAR points · off');await p.wait(`[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] button')].some(e=>e.textContent==='LiDAR points · on'&&e.getAttribute('aria-pressed')==='true')`,'explicit keyboard action enables native points while controls remain open');await hideControls();
  await p.wait(`!!window.__nativeVisiblePoint()`,'real color/ID point frame has an exposed rendered pixel');
  let point=await p.evaluate(`window.__nativeVisiblePoint()`);
  point=await selectPoint(point);
  await p.wait(`!!document.querySelector('.category-map-dock')`,'visible pixel opens linked source controls');
  assert.equal(await p.evaluate(`!!document.querySelector('[aria-label="Kansas LiDAR map identity"]')`),false,'closed-control badge does not cover open readings');
  const nativeReading=`(()=>{const panel=document.querySelector('[aria-label="Kansas LiDAR layers"]'),term=[...panel.querySelectorAll('dt')].find(e=>e.textContent==='Exact native asset / record');return {identity:term?.nextElementSibling.textContent,height:panel.querySelector('output small')?.parentElement?.textContent};})()`;
  const selected=await p.evaluate(nativeReading);assert.equal(selected.identity,point.asset+' / '+point.record);assert.ok(selected.height.includes(point.z.toFixed(3)+' m'),'actual clicked source elevation remains unscaled');
  await p.evaluate(`document.querySelector('.category-map-dock-body').scrollTop=0`);
  if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`native-controls-synthetic-${width}.png`),Buffer.from(shot.data,'base64'));}
  await p.evaluate(`document.querySelector('.category-map-dock-body').scrollTop=100000`);
  await p.wait(`(()=>{const dock=document.querySelector('.category-map-dock'),button=dock.querySelector('.category-map-dock-close'),r=button.getBoundingClientRect(),d=dock.getBoundingClientRect(),stage=document.querySelector('.map-stage').getBoundingClientRect();return r.width>=44&&r.height>=44&&r.top>=d.top&&r.bottom<=d.bottom&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))&&d.height<=stage.height*.6+1;})()`,'bounded Terrain body scrolls under its separate fixed close header');
  const reading=`document.querySelector('[aria-label="Kansas LiDAR map identity"]')?.textContent`;
  assert.deepEqual(await p.evaluate('window.__nativeFixtureErrors'),[],'production shader/MRT/composite path emits no WebGL errors');
  await openGroundModel();await press('True vertical scale · 1×');await hideControls();await p.wait(`${reading}?.includes('1.0× display') && !!window.__nativeVisiblePoint()`,'scale change renders a new cloud frame');
  assert.ok((await p.evaluate(reading)).includes('asset '+point.asset+' / record '+point.record));assert.ok((await p.evaluate(reading)).includes(point.z.toFixed(3)+' m'),'display scale leaves native values unchanged');
  await selectPoint(await p.evaluate(`window.__nativeVisiblePoint()`));await p.wait(`!!document.querySelector('.category-map-dock')`,'open controls for the explicit angle action');
  await p.evaluate(`window.__nativeBeforeAngleResource=window.__terrainAcceptanceMap.getLayer('external-native-lidar-points')?.implementation`);
  const beforeAngle=await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter();return {center:[c.lng,c.lat],zoom:m.getZoom(),bearing:m.getBearing()};})()`);await openNativeOptions();await press('Look down here');
  await p.wait(`!document.querySelector('.category-map-dock')&&!window.__terrainAcceptanceMap.isMoving()&&window.__terrainAcceptanceMap.getPitch()<=35&&window.__terrainAcceptanceMap.getLayer('external-native-lidar-points')?.implementation!==window.__nativeBeforeAngleResource&&!!window.__nativeVisiblePoint()`,'actual angle action closes controls and renders a new pickable source frame');
  const afterAngle=await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter();return {center:[c.lng,c.lat],zoom:m.getZoom(),bearing:m.getBearing()};})()`);for(let i=0;i<2;i++)assert.ok(Math.abs(afterAngle.center[i]-beforeAngle.center[i])<1e-9);assert.equal(afterAngle.zoom,beforeAngle.zoom);assert.equal(afterAngle.bearing,beforeAngle.bearing);
  const angledPoint=await selectPoint(await p.evaluate(`window.__nativeVisiblePoint()`));await p.wait(`!!document.querySelector('.category-map-dock')`,'angle-adjusted pixel opens linked controls');const angledReading=await p.evaluate(nativeReading);assert.equal(angledReading.identity,angledPoint.asset+' / '+angledPoint.record);assert.ok(angledReading.height.includes(angledPoint.z.toFixed(3)+' m'));await hideControls();await p.wait(`${reading}?.includes('asset ${angledPoint.asset} / record ${angledPoint.record}')`,'closed-map badge retains the angle-adjusted source identity');
  if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`native-points-synthetic-${width}.png`),Buffer.from(shot.data,'base64'));}
  const cleanupPoint=await selectPoint(await p.evaluate(`window.__nativeVisiblePoint()`));await p.wait(`!!document.querySelector('.category-map-dock')`,'visible-point selection reopens its linked controls');
  await p.evaluate(`window.__nativeCleanupResource=window.__terrainAcceptanceMap.getLayer('external-native-lidar-points').implementation`);
  // The actual source-pixel click above reopens this same dock/footprint.
  // Opening desktop Layers instead resizes the canvas and correctly acquires a
  // new viewport resource; that is different from reopening these controls.
  // A remounted dock does not retain <details> openness: expose it by keyboard.
  await openNativeOptions();
  assert.equal(await p.evaluate(`window.__terrainAcceptanceMap.getLayer('external-native-lidar-points')?.implementation===window.__nativeCleanupResource`),true,'opening controls retains the cloud that Clear must actually dispose');
  assert.equal((await p.evaluate(nativeReading)).identity,cleanupPoint.asset+' / '+cleanupPoint.record);
  const beforeReload={manifest:fixtures.hits.manifest,chunks:fixtures.hits.chunks};
  await press('Clear native layers');await p.wait(`!window.__terrainAcceptanceMap.getLayer('external-native-lidar-points') && !document.querySelector('[aria-label="Kansas LiDAR map identity"]')`,'clear releases cloud resource and source reading');
  await openNativeOptions();await press('LiDAR points · off');await p.wait(`[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] button')].some(e=>e.textContent==='LiDAR points · on'&&e.getAttribute('aria-pressed')==='true')`,'explicit keyboard action enables native points while controls remain open');await hideControls();await p.wait(`!!window.__nativeVisiblePoint()`,'reload compiles and renders a fresh owned cloud');assert.equal(fixtures.hits.manifest,beforeReload.manifest+1);assert.equal(fixtures.hits.chunks,beforeReload.chunks+1);
  t.diagnostic(JSON.stringify({source:'explicitly synthetic; no provider acceptance',hits:fixtures.hits,point,frames:await p.evaluate('window.__nativeFixtureFrames')}));
});

// Solid synthetic raster source; production top/wall shaders and source-cell ID
// picking. This proves renderer integration, never native survey/field accuracy.
// SwiftShader measured ~38 s Ground readiness plus multi-second frames/captures;
// three modes share one cold start. This 240 s functional software-rendering
// budget does not establish user performance acceptance; wait/CDP bounds stay fixed.
for(const width of [1280,390])test(`solid Ground Surface Canopy render and source readings at ${width}px (synthetic grids)`,{timeout:240000},async t=>{
 const started=Date.now(),stages=[];let lastStage='setup';
 const record=async(event,stage,extra={})=>{const row={width,event,stage,at:new Date().toISOString(),elapsedMs:Date.now()-started,...extra};stages.push(row);console.log('KFM_SOLID_STAGE '+JSON.stringify(row));if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});await appendFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`solid-stages-${width}.jsonl`),JSON.stringify(row)+'\n');}};
 const phase=async(name,action)=>{lastStage=name;const at=Date.now();await record('start',name);try{const value=await action();await record('end',name,{durationMs:Date.now()-at});return value;}catch(error){await record('failed',name,{durationMs:Date.now()-at,error:String(error).slice(0,500)});const state=await Promise.race([p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m?.getCenter(),panel=document.querySelector('[aria-label="Kansas LiDAR layers"]');return {camera:m?{center:[c.lng,c.lat],zoom:m.getZoom(),pitch:m.getPitch(),bearing:m.getBearing(),moving:m.isMoving(),allStyleSourcesLoaded:m.isStyleLoaded()}:null,canvas:m?.getCanvas().getBoundingClientRect().toJSON(),mode:[...panel?.querySelectorAll('button[aria-pressed="true"]')??[]].map(e=>e.textContent),status:panel?.querySelector('[role="status"]')?.textContent,runtime:{overlay:document.querySelector('.runtime-overlay')?.textContent.slice(0,1000),overlayClass:document.querySelector('.runtime-overlay')?.className,degraded:document.querySelector('.runtime-degraded-banner')?.textContent.slice(0,1000),liveStatus:document.querySelector('.screenreader-status')?.textContent.slice(0,1000),summary:[...document.querySelectorAll('.map-runtime-summary article')].slice(0,6).map(e=>({state:e.dataset.state,text:e.textContent.slice(0,500)})),mapCanvases:[...document.querySelectorAll('#map-canvas canvas')].slice(0,3).map(e=>({className:e.className,width:e.width,height:e.height,rect:e.getBoundingClientRect().toJSON()})),assets:performance.getEntriesByType('resource').filter(e=>/maplibre|map-engine/.test(new URL(e.name,location.href).pathname)).slice(-10).map(e=>({path:new URL(e.name,location.href).pathname,durationMs:Math.round(e.duration),bytes:e.decodedBodySize}))},bounds:m?.getBounds().toArray(),identity:document.querySelector('[aria-label="Kansas LiDAR map identity"]')?.textContent,probe:window.__solidProbeStats,frames:window.__solidFixtureFrames,glErrors:window.__nativeFixtureErrors};})()`).catch(e=>({unavailable:String(e).slice(0,300)})),pause(750).then(()=>({unavailable:'browser snapshot not available within750ms'}))]);await record('failure-state',name,{...state,hits:{...fixtures.hits}});throw error;}};
 t.after(async()=>{await record('test-ended',lastStage);if(process.env.KFM_WORKSPACE_SCREENSHOTS)await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`solid-stages-${width}.json`),JSON.stringify({kind:'synthetic CI stage diagnostics; no provider acceptance',stages},null,2));});
 const fixtures=await nativeLidarBrowserFixtures(origin,{solid:true}),b=await browser(t),p=await pageSession(b,width,844,fixtures);
 await phase('startup',async()=>{await p.open('/?motion=off');await readyWelcome(p);await revealControl(p,'.topic-callout.topic-terrain');await p.evaluate(`document.querySelector('.topic-callout.topic-terrain').focus()`);await p.key('Enter','Enter',13);});
 const pressSolid=async text=>{await p.wait(`(()=>{const e=[...document.querySelectorAll('.category-map-dock button')].find(e=>(e.getAttribute?.('aria-label')??e.textContent)===${JSON.stringify(text)});if(!e||e.disabled)return false;e.scrollIntoView({block:'center'});e.focus();return document.activeElement===e;})()`,'solid layer action ready: '+text);await p.key('Enter','Enter',13);};
 const openSolidAppearance=async()=>{const closed=await p.evaluate(`(()=>{const summary=[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] details>summary')].find(e=>e.textContent.startsWith('Display & backdrop'));if(!summary)throw Error('Landscape appearance disclosure missing');if(summary.parentElement.open)return false;summary.scrollIntoView({block:'center'});summary.focus();return true;})()`);if(closed)await p.key('Enter','Enter',13);};
 const waitSolidReady=async(mode,label)=>p.wait(`(()=>{const panel=document.querySelector('[aria-label="Kansas LiDAR layers"]'),selected=[...panel?.querySelectorAll('[aria-label="Terrain layer selection"] button')??[]].find(e=>(e.getAttribute?.('aria-label')??e.textContent)===${JSON.stringify(label)}),inspect=[...panel?.querySelectorAll('button')??[]].find(e=>e.textContent==='Inspect landscape in 3D'),layer=window.__terrainAcceptanceMap?.getLayer('external-kansas-lidar-grid')?.implementation,receipt=${JSON.stringify(mode)}==='ground'||[...panel?.querySelectorAll('li')??[]].some(e=>e.querySelector('strong')?.textContent===${JSON.stringify(mode)}&&['ready','partial'].includes(e.querySelector('span')?.textContent.trim()));return selected?.getAttribute('aria-pressed')==='true'&&inspect&&!inspect.disabled&&!!layer&&!layer.failed&&receipt;})()`,'selected '+mode+' receipt and applied solid grid are ready for inspection');
 const clickCell=async()=>{const pixel=await p.evaluate('window.__solidVisibleCell()');assert.ok(pixel);await p.evaluate('window.__solidDispatchedPick=null');for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,x:pixel.x,y:pixel.y,button:'left',clickCount:1});const picked=await p.evaluate('window.__solidDispatchedPick');assert.ok(picked&&picked.frame>0,'actual click reads the displayed solid-cell ID');await p.wait(`!!document.querySelector('.category-map-dock')`,'solid cell opens linked reading');const source=await p.evaluate(`(()=>{const reading=document.querySelector('[aria-label="Kansas LiDAR layers"] [data-source-key]'),input=reading?.querySelector('input[type="text"]');return {requestKey:reading?.dataset.sourceKey,index:Number(input?.value)-1};})()`);assert.ok(fixtures.grids.has(source.requestKey),'click resolves to an actual source tile');assert.ok(source.index>=0);return source;};
 await phase('controls-mounted',()=>p.wait(`!!document.querySelector('[aria-label="Kansas LiDAR layers"]')&&window.__terrainAcceptanceMap?.getProjection()?.type==='mercator'`,'generic Terrain controls mounted'));
 await phase('first-use-controls',async()=>{await p.wait(`!document.querySelector('.runtime-overlay')`,'base map runtime is ready before checking visible first-use controls');await p.evaluate(`document.querySelector('.category-map-dock-body').scrollTop=0`);assert.equal(await p.evaluate(`(()=>{const panel=document.querySelector('[aria-label="Kansas LiDAR layers"]');return [...panel.querySelectorAll('[aria-label="Terrain layer selection"] button')].every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})&&panel.querySelector('svg')?.getAttribute('aria-label').includes('Not measured terrain')&&document.documentElement.scrollWidth<=innerWidth;})()`),true,'first-use layer buttons are full-sized with no horizontal overflow and diagram is explicitly illustrative');if(process.env.KFM_WORKSPACE_SCREENSHOTS){const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`terrain-instrument-${width}.png`),Buffer.from(shot.data,'base64'));}});
 await phase('enable-cell-layer',()=>pressSolid('3D cells'));
 for(const [mode,label] of [['ground','Ground'],['surface','Surface'],['canopy','Canopy height']]){
  if(mode!=='ground'){await phase(mode+':select',()=>pressSolid(label));await phase(mode+':detail-if-needed',async()=>{await p.wait(`(()=>{const panel=document.querySelector('[aria-label="Kansas LiDAR layers"]');return [...panel?.querySelectorAll('button')??[]].some(e=>e.textContent==='Zoom for native detail')||!!window.__terrainAcceptanceMap?.getLayer('external-kansas-lidar-grid');})()`,'native detail action or applied layer');if(await p.evaluate(`[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] button')].some(e=>e.textContent==='Zoom for native detail')`))await pressSolid('Zoom for native detail');});}
  await phase(mode+':ready',()=>waitSolidReady(mode,label));
  await phase(mode+':mosaic-coverage',()=>p.wait(`(()=>{const statuses=[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] [role="status"]')].map(e=>e.textContent),row=statuses.find(s=>s.includes('visible-area tiles loaded')),n=row?.split(' visible-area')[0].split(' / ').map(Number);return n&&n.length===2&&n[0]>0&&n[0]===n[1]&&!row.includes('preparing')&&!row.includes('unavailable');})()`,'all visible synthetic source tiles are loaded'));
  assert.ok(fixtures.workerAssets.some(path=>/^\/assets\/terrain-preparation-worker-[\w-]+\.js$/.test(path)),'solid geometry arrived through the emitted production worker asset');
  const cameraBeforeInspect=await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter();return {center:[c.lng,c.lat],zoom:m.getZoom()};})()`);
  await phase(mode+':appearance',openSolidAppearance);await phase(mode+':relief3x',async()=>{await pressSolid('3× visual relief');await p.wait(`!!document.querySelector('[aria-label="Kansas LiDAR layers"] [data-display-scale="3"]')`,'3x geometry finishes preparation before the camera action');});await phase(mode+':inspect',()=>pressSolid('Inspect landscape in 3D'));
  await phase(mode+':viewport',()=>p.wait(`document.querySelector('[aria-label="Kansas LiDAR map identity"]')?.textContent.includes('3.0× display')&&Math.abs(window.__terrainAcceptanceMap.getPitch()-52)<.1&&!window.__terrainAcceptanceMap.isMoving()`,'current viewport is tilted at explicit3x relief'));
  const cameraAfterInspect=await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter();return {center:[c.lng,c.lat],zoom:m.getZoom()};})()`);assert.ok(Math.abs(cameraBeforeInspect.zoom-cameraAfterInspect.zoom)<1e-6,'tilt does not zoom out and replace detail with a coarse study window');assert.ok(cameraBeforeInspect.center.every((v,i)=>Math.abs(v-cameraAfterInspect.center[i])<1e-6),'tilt preserves the current location');
  const source=mode==='ground'?'USGS 3DEP mosaic':'KS_Statewide_B6A_2018';
  await phase(mode+':visible3x',()=>p.wait(`document.querySelector('[aria-label="Kansas LiDAR map identity"]')?.textContent.includes(${JSON.stringify(label+' cells')})&&document.querySelector('[aria-label="Kansas LiDAR map identity"]')?.textContent.includes(${JSON.stringify(source)})&&!!window.__solidVisibleCell()`,'production '+mode+' solid frame has an exposed cell pixel'));
  if(mode==='ground')assert.equal(fixtures.hits.manifest,0,'Ground requests no native EPT manifest or chunks');
  if(process.env.KFM_WORKSPACE_SCREENSHOTS)await phase(mode+':screenshot3x',async()=>{await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`solid-${mode}-synthetic-3x-${width}.png`),Buffer.from(shot.data,'base64'));});
  const selected=await phase(mode+':click3x',clickCell),grid=fixtures.grids.get(selected.requestKey),value=grid[mode][selected.index];assert.notEqual(value,null);
  const reading=await p.evaluate(`[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] output')].find(e=>e.querySelector('small'))?.textContent`);
  assert.ok(reading?.includes(value.toFixed(3)+' m'),'clicked source cell height remains unscaled');
  assert.equal(await p.evaluate(`!!document.querySelector('[aria-label="Kansas LiDAR map identity"]')`),false,'open cell reading is not covered by its persistent badge');
  await phase(mode+':appearance1x',openSolidAppearance);await phase(mode+':true-scale',()=>pressSolid('True scale · 1×'));await phase(mode+':close1x',()=>pressSolid('View map'));await phase(mode+':visible1x',()=>p.wait(`!!window.__solidVisibleCell()&&document.querySelector('[aria-label="Kansas LiDAR map identity"]')?.textContent.includes('1.0× display')`,'unscaled source geometry redraws at true scale'));
  if(process.env.KFM_WORKSPACE_SCREENSHOTS)await phase(mode+':screenshot1x',async()=>{await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`solid-${mode}-synthetic-${width}.png`),Buffer.from(shot.data,'base64'));});
  await phase(mode+':click1x',clickCell);if(mode==='ground'&&process.env.KFM_WORKSPACE_SCREENSHOTS){await p.evaluate(`document.querySelector('[aria-label="Kansas LiDAR layers"] [data-source-key]').scrollIntoView({block:'center'})`);const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`terrain-reading-${width}.png`),Buffer.from(shot.data,'base64'));}await phase(mode+':diagnostics',async()=>{const state=await p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter();return {camera:{center:[c.lng,c.lat],zoom:m.getZoom(),pitch:m.getPitch(),bearing:m.getBearing()},probe:window.__solidProbeStats,frames:window.__solidFixtureFrames};})()`);await record('state',mode,{...state,hits:{...fixtures.hits}});});assert.deepEqual(await p.evaluate('window.__nativeFixtureErrors'),[],'production solid shaders and shared color/ID pipeline have no GL error');
 }
 await phase('profile:ground',async()=>{await pressSolid('Ground');await waitSolidReady('ground','Ground');await p.wait(`(()=>{const panel=document.querySelector('[aria-label="Kansas LiDAR layers"]'),row=[...panel.querySelectorAll('[role="status"]')].map(e=>e.textContent).find(s=>s.includes('visible-area tiles loaded')),n=row?.split(' visible-area')[0].split(' / ').map(Number);return !window.__terrainAcceptanceMap.isMoving()&&n&&n[0]>0&&n[0]===n[1]&&!row.includes('preparing');})()`,'Ground source tiles settled before keyboard line placement');});
 await phase('profile:start',async()=>{await pressSolid('Draw a cross-section');await p.wait(`!!document.querySelector('#map-canvas[data-terrain-line-placement="true"]')&&!!document.querySelector('[data-place-map-center]')`,'source-profile center placement is active');});
 const beforeFirst={...fixtures.hits};
 await phase('profile:first-center',async()=>{await pressSolid('Add map center to line 0 / 64');await p.wait(`document.querySelector('[data-place-map-center]')?.textContent.includes('1 / 64')`,'first distinct center placed');});
 assert.deepEqual(fixtures.hits,beforeFirst,'placing a stationary center acquires no additional source data');
 if(process.env.KFM_WORKSPACE_SCREENSHOTS)await phase('profile:drawing-screenshot',async()=>{const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`terrain-keyboard-drawing-${width}.png`),Buffer.from(shot.data,'base64'));});
 await phase('profile:duplicate',async()=>{await pressSolid('Add map center to line 1 / 64');await p.wait(`document.querySelector('[data-terrain-transect] [role="status"]')?.textContent.includes('That is the last line point')`,'duplicate center has an explicit explanation');assert.equal(await p.evaluate(`document.querySelector('[data-place-map-center]').textContent.includes('1 / 64')`),true);});
 const originalCenter=await p.evaluate(`(()=>{const c=window.__terrainAcceptanceMap.getCenter();return [c.lng,c.lat]})()`);
 await phase('profile:keyboard-pan',async()=>{await pressSolid('Pan map with arrow keys');assert.equal(await p.evaluate(`document.activeElement===window.__terrainAcceptanceMap.getCanvas()`),true,'visible pan action focuses the actual map canvas');await p.key('ArrowRight','ArrowRight',39);await p.wait(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter(),button=document.querySelector('[data-place-map-center]');return !m.isMoving()&&!button.disabled&&Math.abs(c.lng-(${JSON.stringify(originalCenter[0])}))+Math.abs(c.lat-(${JSON.stringify(originalCenter[1])}))>1e-8;})()`,'actual map arrow key moves and settles before placement');await p.wait(`(()=>{const row=[...document.querySelectorAll('[aria-label="Kansas LiDAR layers"] [role="status"]')].map(e=>e.textContent).find(s=>s.includes('visible-area tiles loaded')),n=row?.split(' visible-area')[0].split(' / ').map(Number);return n&&n[0]>0&&n[0]===n[1]&&!row.includes('preparing')&&!row.includes('unavailable');})()`,'ordinary pan tile lifecycle settles separately from placement');});
 const beforeSecond={...fixtures.hits};
 await phase('profile:keyboard-center',async()=>{await p.key('Enter','Enter',13);await p.wait(`document.querySelector('[data-place-map-center]')?.textContent.includes('2 / 64')&&document.activeElement===document.querySelector('[data-place-map-center]')`,'canvas Enter places the second center and returns focus directly to the line instrument');});
 assert.deepEqual(fixtures.hits,beforeSecond,'keyboard placement does not acquire more source data; ordinary panning has its separate tile lifecycle');
 assert.equal(await p.evaluate(`(()=>{const root=document.querySelector('[data-terrain-transect]'),buttons=[root.querySelector('[data-place-map-center]'),[...root.querySelectorAll('button')].find(e=>e.textContent==='Pan map with arrow keys')];return buttons.every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44;})&&document.activeElement.matches(':focus-visible')&&document.documentElement.scrollWidth<=innerWidth&&getComputedStyle(document.querySelector('#map-canvas'),'::after').pointerEvents==='none';})()`),true,'placement controls retain visible keyboard focus, full-sized targets, no overflow and a noninteractive center cue');
 await phase('profile:finish',async()=>{await p.key('Tab','Tab',9,8);assert.equal(await p.evaluate(`document.activeElement?.textContent`),'Finish profile','one reverse Tab reaches Finish from the returned placement control');await p.key('Enter','Enter',13);await p.wait(`!!document.querySelector('[data-terrain-transect] svg')&&!!document.querySelector('[data-terrain-transect] input[aria-label="Explore terrain transect stations"]')&&!document.querySelector('#map-canvas[data-terrain-line-placement]')`,'completed source-backed profile replaces its placement cue');});
 const finishToast=await phase('profile:toast-geometry',async()=>{
  await p.wait(`(()=>{const toast=document.querySelector('.toast[data-visible="true"]');return toast&&Number(getComputedStyle(toast).opacity)===1&&toast.textContent==='Screen measurement finished locally; it is not survey or evidence';})()`,'actual Finish announcement is visibly rendered before its rectangles are measured');
  const geometry=await p.evaluate(`(()=>{const toast=document.querySelector('.toast[data-visible="true"]'),nav=document.querySelector('.map-mobile-actions'),style=getComputedStyle(toast),rect=e=>e.getBoundingClientRect().toJSON(),r=nav.getBoundingClientRect();return {toast:rect(toast),text:toast.textContent,role:toast.getAttribute('role'),live:toast.getAttribute('aria-live'),pointerEvents:style.pointerEvents,bottomRule:style.bottom,viewport:{width:innerWidth,height:innerHeight},nav:rect(nav),navVisible:r.width>0&&r.height>0&&getComputedStyle(nav).display!=='none',clearance:r.top-toast.getBoundingClientRect().bottom};})()`);
  await record('state','profile:toast-geometry',geometry);
  if(process.env.KFM_WORKSPACE_SCREENSHOTS){const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`terrain-profile-toast-${width}.png`),Buffer.from(shot.data,'base64'));}
  return geometry;
 });
 const readProfileStation=()=>p.evaluate(`(()=>{const root=document.querySelector('[data-terrain-transect]'),reading=root.querySelector('div[aria-live="polite"]'),slider=root.querySelector('input[aria-label="Explore terrain transect stations"]'),key=[...reading.querySelectorAll('dt')].find(e=>e.textContent==='Request key')?.nextElementSibling.textContent,position=reading.textContent.match(/Row ([0-9]+) · column ([0-9]+)/),support=[...root.querySelectorAll('dt')].find(e=>e.textContent==='Supported stations')?.nextElementSibling.textContent,pending=[...root.querySelectorAll('[role="status"]')].map(e=>e.textContent).find(s=>s.includes('source tiles still arriving'));return {key,row:Number(position?.[1]),column:Number(position?.[2]),value:reading.querySelector('strong').textContent,index:Number(slider.value),max:Number(slider.max),support,pending:Number(pending?.match(/^([0-9]+)/)?.[1]??0)};})()`);
 let station=await readProfileStation();
 await phase('profile:source-station',async()=>{
  const initial=station;assert.ok(Number.isInteger(station.max)&&station.max>=1&&station.max<321,'keyboard station browsing retains the existing 321-station maximum');
  await record('state','profile:first-station',{station,lineStart:originalCenter,groundFootprints:[...fixtures.grids.values()].filter(g=>g.format==='kfm-3dep-ground-grid-v1').slice(-24).map(g=>({key:g.requestKey,bounds3857:g.bounds3857}))});
  if(!station.key||station.value==='No supported height at this station')assert.equal(station.value,'No supported height at this station','an initially unsupported station remains an explicit gap while current source tiles arrive');
  await p.wait(`(()=>{const root=document.querySelector('[data-terrain-transect]'),reading=root?.querySelector('div[aria-live="polite"]'),support=[...root?.querySelectorAll('dt')??[]].find(e=>e.textContent==='Supported stations')?.nextElementSibling.textContent,key=[...reading?.querySelectorAll('dt')??[]].find(e=>e.textContent==='Request key')?.nextElementSibling.textContent,pending=[...root?.querySelectorAll('[role="status"]')??[]].some(e=>e.textContent.includes('source tiles still arriving'));return Number.parseInt(support)>0&&!pending&&!!key&&reading?.querySelector('strong').textContent!=='No supported height at this station';})()`,'current profile receives a finite source station after ordinary pan tile arrivals');
  station=await readProfileStation();await record('state','profile:source-arrival',{initial,station,syntheticSourceGrids:fixtures.grids.size});
  const beforeScrub=station,forward=station.index<station.max,target=station.index+(forward?1:-1);
  await p.evaluate(`(()=>{const slider=document.querySelector('[data-terrain-transect] input[aria-label="Explore terrain transect stations"]');slider.scrollIntoView({block:'center'});slider.focus();})()`);await p.key(forward?'ArrowRight':'ArrowLeft',forward?'ArrowRight':'ArrowLeft',forward?39:37);await p.wait(`Number(document.querySelector('[data-terrain-transect] input[aria-label="Explore terrain transect stations"]').value)===${target}`,'native arrow key moves to a neighboring current-source profile station');station=await readProfileStation();
  await record('state','profile:source-station',{beforeScrub,station,syntheticSourceGrids:fixtures.grids.size});
  const profileGrid=fixtures.grids.get(station.key);assert.ok(profileGrid,'keyboard profile must contain a station bound to an actual loaded synthetic source grid');assert.ok(Number.isInteger(station.row)&&station.row>=1&&station.row<=profileGrid.height&&Number.isInteger(station.column)&&station.column>=1&&station.column<=profileGrid.width,'station row and column address the exact source grid');const value=profileGrid.ground[(station.row-1)*profileGrid.width+station.column-1];assert.ok(Number.isFinite(value),'the selected source cell supplies a finite observation rather than NoData');assert.equal(station.value,value.toFixed(3)+' m','finished keyboard profile retains unscaled source-cell metres');
 });
 await phase('profile:reading-shortcuts',async()=>{
  const beforeHits={...fixtures.hits};
  for(const label of ['Highest reading','Lowest reading']){
   await pressSolid(label);
   await p.wait(`(()=>{const svg=document.querySelector('[data-terrain-transect] figure svg'),selected=svg?.querySelector('circle[r="4"]'),ys=[...svg?.querySelectorAll('circle[r="1.35"]')??[]].map(e=>Number(e.getAttribute('cy')));return !!selected&&ys.length>0&&Number(selected.getAttribute('cy'))===Math.${label==='Highest reading'?'min':'max'}(...ys);})()`,'profile shortcut selects its actual plotted source extreme: '+label);
   const selected=await readProfileStation(),grid=fixtures.grids.get(selected.key);assert.ok(grid,'shortcut retains an actual source grid');assert.equal(selected.value,grid.ground[(selected.row-1)*grid.width+selected.column-1].toFixed(3)+' m','shortcut reads unscaled source metres');
  }
  const summary=await p.evaluate(`(()=>{const root=document.querySelector('[data-terrain-transect]'),csv=[...root.querySelectorAll('button')].find(e=>e.textContent==='Download stations · CSV'),shortcuts=[...root.querySelectorAll('button')].filter(e=>['Lowest reading','Highest reading'].includes(e.textContent));return {csvEnabled:!!csv&&!csv.disabled,explanation:root.textContent.includes('distinct source cells')&&root.textContent.includes('axes scale independently'),support:!!root.querySelector('svg[aria-label^="Sampled station support"]'),targets:shortcuts.every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44;}),overflow:document.documentElement.scrollWidth>innerWidth};})()`);
  assert.deepEqual(summary,{csvEnabled:true,explanation:true,support:true,targets:true,overflow:false});assert.deepEqual(fixtures.hits,beforeHits,'profile summary and shortcuts acquire no source data');await record('state','profile:reading-shortcuts',summary);
 });
 assert.equal(await p.evaluate(`document.querySelector('[data-terrain-transect]').textContent.includes('no height interpolation')&&document.querySelector('[data-terrain-transect]').textContent.includes('not harmonized')`),true,'profile keeps scientific sampling and cross-source limits');
 await phase('profile:native-disclosures',async()=>{
  const beforeStation=await readProfileStation(),beforeHits={...fixtures.hits},camera=()=>p.evaluate(`(()=>{const m=window.__terrainAcceptanceMap,c=m.getCenter();return {center:[c.lng,c.lat],zoom:m.getZoom(),pitch:m.getPitch(),bearing:m.getBearing()};})()`),beforeCamera=await camera(),measurements=[];
  for(const label of ['This station’s source','Distance, sampling & scientific limits']){
   const summary=`[...document.querySelectorAll('[data-terrain-transect] details>summary')].find(e=>e.textContent===${JSON.stringify(label)})`;
   await p.evaluate(`(()=>{const e=${summary};if(!e)throw Error('Profile disclosure missing');e.scrollIntoView({block:'center'});e.focus();})()`);
   await p.wait(`(()=>{const e=${summary},r=e.getBoundingClientRect();return document.activeElement===e&&r.top>=0&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint(r.right-4,r.top+r.height/2));})()`,'native profile summary and its outer edge are visible: '+label);
   const geometry=await p.evaluate(`(()=>{const e=${summary},r=e.getBoundingClientRect(),style=getComputedStyle(e);return {label:e.textContent,rect:r.toJSON(),display:style.display,listStyleType:style.listStyleType,focusVisible:e.matches(':focus-visible'),outlineStyle:style.outlineStyle,outlineWidth:style.outlineWidth,outlineColor:style.outlineColor,overflow:document.documentElement.scrollWidth>innerWidth,open:e.parentElement.open};})()`);
   measurements.push(geometry);await record('state','profile:disclosure-geometry',geometry);
   assert.equal(geometry.open,false,'profile disclosure starts natively closed: '+label);
   assert.equal(geometry.display,'list-item','native disclosure marker is retained: '+label);
   assert.notEqual(geometry.listStyleType,'none','native disclosure marker is not suppressed: '+label);
   assert.equal(geometry.focusVisible,true,'profile summary exposes visible keyboard focus: '+label);
   assert.notEqual(geometry.outlineStyle,'none','profile summary retains its focus outline: '+label);
   assert.ok(Number.parseFloat(geometry.outlineWidth)>=2,'profile summary focus outline remains at least two pixels: '+label);
   await p.key('Enter','Enter',13);await p.wait(`(${summary}).parentElement.open`,'Enter opens native profile disclosure: '+label);
   if(label==='This station’s source'){
    const fields=await p.evaluate(`(()=>{const details=(${summary}).parentElement;return Object.fromEntries([...details.querySelectorAll('dt')].map(e=>[e.textContent,e.nextElementSibling.textContent]));})()`);
    for(const field of ['Source','Vertical reference','Acquisition'])assert.ok(fields[field]?.trim(),'opened station keeps '+field);
    assert.equal(fields['Request key'],beforeStation.key,'opened station disclosure retains the selected source identity');
   }else assert.match(await p.evaluate(`(${summary}).parentElement.querySelector('p').textContent`),/no height interpolation.*not harmonized.*admission and release remain unverified/,'native scientific disclosure exposes the actual sampling and review limits');
   await p.key(' ','Space',32);await p.wait(`!(${summary}).parentElement.open`,'Space closes native profile disclosure: '+label);
   if(width<=760){
    for(const open of [true,false]){const point=await p.evaluate(`(()=>{const e=${summary};e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.right-4,y:r.top+r.height/2};})()`);await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1,radiusX:2,radiusY:2,force:1}]});await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.wait(`(${summary}).parentElement.open===${open}`,'touch near the full summary edge '+(open?'opens':'closes')+' native disclosure: '+label);}
   }
  }
  assert.deepEqual(await camera(),beforeCamera,'native profile disclosures do not pan, zoom, tilt or rotate the map');
  assert.deepEqual(fixtures.hits,beforeHits,'native profile disclosures do not acquire additional source data');
  assert.deepEqual(await readProfileStation(),beforeStation,'native disclosure input preserves the selected station and exact source height');
  for(const geometry of measurements){assert.ok(geometry.rect.width>=44&&geometry.rect.height>=44,'profile disclosure has a measured target of at least44×44px: '+geometry.label);assert.equal(geometry.overflow,false,'profile disclosure adds no horizontal page overflow: '+geometry.label);}
 });
 if(process.env.KFM_WORKSPACE_SCREENSHOTS)await phase('profile:screenshot',async()=>{await p.evaluate(`document.querySelector('[data-terrain-transect] figure').scrollIntoView({block:'center'})`);const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`terrain-keyboard-profile-${width}.png`),Buffer.from(shot.data,'base64'));});
 await phase('profile:toast-clearance',async()=>{
  assert.equal(finishToast.role,'status','terrain announcement retains native live-status semantics');assert.equal(finishToast.live,'polite');assert.equal(finishToast.pointerEvents,'none','visible terrain announcement remains pointer-inert');
  assert.ok(finishToast.toast.left>=0&&finishToast.toast.right<=finishToast.viewport.width&&finishToast.toast.top>=0&&finishToast.toast.bottom<=finishToast.viewport.height,'the actual terrain announcement remains inside its viewport');
  if(width<=760){
   assert.equal(finishToast.navVisible,true,'phone navigation is visibly composed with the actual terrain announcement');
   assert.ok(finishToast.clearance>=8,'terrain announcement clears phone navigation by at least8px; measured '+finishToast.clearance+'px');
   const point=await p.evaluate(`(()=>{const button=document.querySelector('.map-mobile-actions [data-category-dock-return]'),r=button.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
   await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1,radiusX:2,radiusY:2,force:1}]});await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`,'real phone navigation touch still opens Map layers after the terrain announcement');
  }
 });
 assert.equal(fixtures.hits.chunks,0,'surface/canopy grid journey does not download raw point chunks');t.diagnostic(JSON.stringify({source:'synthetic analytic grids; no provider or owner-hardware acceptance',hits:fixtures.hits,frames:await p.evaluate('window.__solidFixtureFrames')}));
});

// Exercise actual DomainStage failures, rather than injecting React state.
// Provider I/O remains isolated by pageSession; these are UI acceptance checks.
for (const [width,height] of [[1280,800],[390,844],[568,320]]) {
  test(`expanded welcome failure and recovery at ${width}x${height}`,{timeout:150000},async t=>{
    const b=await browser(t),p=await pageSession(b,width,height);
    const activate=async selector=>{
      await revealControl(p,selector);
      await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await p.key('Enter','Enter',13);
    };
    const expand=async id=>{
      await activate('.topic-preview-'+id); await openStageNotes(p);
      await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`,'category detail owns focus');
      await activate('.welcome-dialog-body>.welcome-preview-action');
      await p.wait(`document.querySelector('.living-welcome')?.dataset.fullscreen==='true'&&document.activeElement?.matches('.welcome-preview-expand')`,'expanded category returns focus to Return');
    };
    for(const failure of ['webgl','construction']){
      await p.open('/',null,`(() => {
        window.__kfmPreviewFault=${JSON.stringify(failure)};window.__kfmPreviewFaultHits=0;
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args){
          if(/^webgl/.test(type)&&window.__kfmPreviewFault==='webgl'){window.__kfmPreviewFaultHits++;return null;}
          if(/^webgl/.test(type)&&window.__kfmPreviewFault==='construction'&&this.closest('.domain-stage')){window.__kfmPreviewFaultHits++;throw new Error('Isolated preview construction failure');}
          return original.call(this,type,...args);
        };
      })();`);
      await readyWelcome(p);
      await p.wait(`document.querySelector('.domain-stage')?.dataset.state==='unavailable'`,'actual preview reports '+failure+' failure');
      assert.ok(await p.evaluate('window.__kfmPreviewFaultHits>0'),'the intended failure path was exercised');
      await expand('weather');
      const failed=`document.querySelector('.welcome-layer-demo-state')?.textContent==='Map preview unavailable. Open the map to inspect source status.'`;
      await p.wait(failed,'failure replaces loading without a topic identifier');
      assert.equal(await p.evaluate(`document.querySelector('.welcome-layer-demo-state').getAttribute('role')`),'status');
      await activate('.welcome-layer-demo-actions button[aria-pressed]');
      await p.wait(failed,'hidden overlays do not mask map failure');
      await p.key('Escape','Escape',27);
      await p.wait(`document.querySelector('.living-welcome').dataset.fullscreen==='false'&&document.activeElement?.matches('.topic-preview-weather')`,'Escape restores categories and focus');
      await expand('history');
      await p.wait(failed,'failure persists when another category is selected');
      await revealControl(p,'.welcome-layer-demo-actions button:last-child');
      await p.evaluate(`document.querySelector('.welcome-layer-demo-actions button:last-child').focus()`);
      assert.equal(await p.evaluate(`document.activeElement?.matches('.welcome-layer-demo-actions button:last-child')`),true);
      await p.key('Enter','Enter',13);
      await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`,'source notes remain keyboard accessible after failure');
      await p.key('Escape','Escape',27);
      await p.wait(`document.activeElement?.matches('.welcome-layer-demo-actions button:last-child')`,'notes restore their exact opening action');
      await p.evaluate(`document.querySelector('.welcome-layer-demo-state').scrollIntoView({block:'nearest',behavior:'instant'})`);
      assert.equal(await p.evaluate(`(()=>{const e=document.querySelector('.welcome-layer-demo-state'),r=e.getBoundingClientRect(),a=e.closest('aside').getBoundingClientRect();return r.top>=a.top&&r.bottom<=a.bottom&&r.left>=0&&r.right<=innerWidth;})()`),true,'failure guidance is readable within the scrolling guide');
      if(process.env.KFM_WORKSPACE_SCREENSHOTS){
        await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
        const capture=await p.call('Page.captureScreenshot',{format:'png'});
        await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-${failure}-${width}x${height}.png`),Buffer.from(capture.data,'base64'));
      }
      // The complete reverse route from Return bypasses the category rail.
      await p.key('Tab','Tab',9);
      assert.equal(await p.evaluate(`document.activeElement.matches('.welcome-preview-expand')`),true);
      await p.key('Tab','Tab',9,8);
      assert.equal(await p.evaluate(`document.activeElement.matches('.welcome-layer-demo-actions button:last-child')`),true);
      await p.key('Tab','Tab',9,8);
      assert.equal(await p.evaluate(`document.activeElement.matches('.welcome-layer-demo-actions button[aria-pressed]')`),true);
      await p.key('Tab','Tab',9,8);
      assert.equal(await p.evaluate(`document.activeElement.matches('.welcome-open-category')`),true);
      await p.key('Enter','Enter',13);
      await p.wait(`!document.querySelector('.living-welcome')&&document.activeElement?.matches('.map-topic-edit, .map-topics-button')&&document.querySelector('[aria-label="Layer topic"]')?.value==='history'`,'full category map entry remains available');
      await leaveCompactLayers(p);
      // A later mount can recover when WebGL/construction becomes available.
      await p.evaluate('window.__kfmPreviewFault=null');
      await p.evaluate(`document.querySelector('.guide-trigger').focus()`);await p.key('Enter','Enter',13);
      await readyWelcome(p);await expand('weather');
      await p.wait(`document.querySelector('.welcome-layer-demo-state')?.textContent.startsWith('Provider context preview.')`,'recovered map replaces the unavailable message');
      await activate('.welcome-layer-demo-actions button[aria-pressed]');
      await p.wait(`document.querySelector('.welcome-layer-demo-state')?.textContent.startsWith('Base context only.')`,'starter comparison still hides overlays');
      await activate('.welcome-layer-demo-actions button[aria-pressed]');
      await p.wait(`document.querySelector('.welcome-layer-demo-state')?.textContent.startsWith('Provider context preview.')`,'starter comparison restores provider context');
    }
  });
}

// Opt-in measurement pass uses the same hydrated app and network isolation as
// navigation acceptance. Timings describe this runner's empty-style/failure
// fixture, never provider cartography, production INP or physical mobile GPUs.
for (const profile of [
  { id: 'desktop', width: 1440, height: 960, ratio: 1, cpu: 1, latency: 0, throughput: -1, reduced: false },
  { id: 'mobile-4x', width: 390, height: 844, ratio: 2, cpu: 4, latency: 80, throughput: 200000, reduced: false },
  { id: 'mobile-reduced', width: 390, height: 844, ratio: 2, cpu: 4, latency: 80, throughput: 200000, reduced: true },
]) {
  test(`welcome performance ${profile.id}`, { skip: process.env.KFM_WELCOME_PERFORMANCE !== '1', timeout: 240000 }, async t => {
    const b = await browser(t), p = await pageSession(b, profile.width, profile.height, { waitTimeoutMs: 60000 });
    const report = { schema: 'kfm-welcome-performance/v1', profile, source: process.env.KFM_PERFORMANCE_SOURCE ?? null, browser: await b.call('Browser.getVersion'),
      scope: 'Built application; isolated empty styles; unavailable API providers; software WebGL; emulated CPU/network. Renderer JS heap excludes workers, native and GPU memory.',
      completed: false, network: { requests: 0, transferredBytes: 0 }, startup: null, frames: [], actions: [], memory: [] };
    const artifactDir = process.env.KFM_WELCOME_PERFORMANCE_ARTIFACTS;
    const matchedNetwork = welcomeNetworkAccounting(origin.origin);
    t.after(async () => {
      report.networkMatched = matchedNetwork.snapshot();
      t.diagnostic('KFM_WELCOME_PERFORMANCE ' + JSON.stringify(report));
      if (artifactDir) {
        await mkdir(artifactDir, { recursive: true });
        await writeFile(join(artifactDir, profile.id + '.json'), JSON.stringify(report, null, 2) + '\n');
      }
    });
    b.listeners.add(message => {
      matchedNetwork.observe(message);
      if (message.sessionId !== undefined && message.method === 'Network.requestWillBeSent'
        && message.params.request.url.startsWith(origin.origin + '/')) report.network.requests++;
      if (message.method === 'Network.loadingFinished') report.network.transferredBytes += message.params.encodedDataLength;
    });
    await p.call('Emulation.setDeviceMetricsOverride', { width: profile.width, height: profile.height, deviceScaleFactor: profile.ratio, mobile: profile.width < 600 });
    await p.call('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
    await p.call('Network.emulateNetworkConditions', { offline: false, latency: profile.latency, downloadThroughput: profile.throughput, uploadThroughput: profile.throughput });
    await p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: profile.reduced ? 'reduce' : 'no-preference' }] });
    await p.call('Performance.enable');
    await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      window.__kfmWelcomePerf = { lcp: 0, cls: 0, longTasks: [], events: [] };
      for (const type of ['largest-contentful-paint', 'layout-shift', 'longtask', 'event']) {
        if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
        new PerformanceObserver(list => { for (const entry of list.getEntries()) {
          const state = window.__kfmWelcomePerf;
          if (type === 'largest-contentful-paint') state.lcp = entry.startTime;
          if (type === 'layout-shift' && !entry.hadRecentInput) state.cls += entry.value;
          if (type === 'longtask' && state.longTasks.length < 500) state.longTasks.push(entry.duration);
          if (type === 'event' && state.events.length < 500) state.events.push({ name: entry.name, durationMs: entry.duration, inputDelayMs: entry.processingStart - entry.startTime });
        }}).observe({ type, buffered: true, ...(type === 'event' ? { durationThreshold: 16 } : {}) });
      }
    })();` });
    const metrics = async () => Object.fromEntries((await p.call('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
    const twoFrames = () => p.evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now()))))`);
    const sample = async label => {
      const before = await metrics();
      const cadence = await p.evaluate(`new Promise(resolve => {
        const gaps = [], start = performance.now(); let previous = start;
        function frame(now) { gaps.push(now - previous); previous = now;
          if (now - start < 1200) requestAnimationFrame(frame);
          else { gaps.sort((a,b)=>a-b); resolve({ sampleMs: now-start, callbacks: gaps.length, medianGapMs: gaps[Math.floor(gaps.length*.5)], p95GapMs: gaps[Math.floor(gaps.length*.95)], maxGapMs: gaps.at(-1) }); }
        } requestAnimationFrame(frame);
      })`);
      const after = await metrics();
      report.frames.push({ label, ...cadence, taskMs: (after.TaskDuration - before.TaskDuration) * 1000,
        scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000, layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000,
        styleMs: (after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000 });
    };
    const keyAction = async (selector, label, condition) => {
      await revealControl(p, selector);
      await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); window.__kfmWelcomeActionAt = performance.now()`);
      await p.key('Enter', 'Enter', 13);
      await p.wait(condition, label);
      const at = await twoFrames();
      const elapsedMs = at - await p.evaluate('window.__kfmWelcomeActionAt');
      report.actions.push({ label, readinessMsIncludingAutomation: elapsedMs });
      assert.ok(elapsedMs < 15000, label + ' remains usable within the fixture timeout');
    };
    await p.open('/'); await readyWelcome(p); await twoFrames();
    report.startup = await p.evaluate(`({ readyMs: performance.now(), paints: performance.getEntriesByType('paint').map(e=>({name:e.name,ms:e.startTime})), lcpMs: window.__kfmWelcomePerf.lcp })`);
    await p.wait(`document.querySelector('.domain-stage .maplibregl-canvas')`, 'software WebGL preview is actually mounted');
    await p.wait(`document.querySelector('.domain-stage')?.dataset.state==='ready'`, 'default preview draws its first settled fixture frame');
    report.startup.mapReadyMs = await p.evaluate('performance.now()');
    await sample('unselected-still');
    assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage .maplibregl-canvas').length`), 1, 'one shared preview renderer');
    assert.equal(await p.evaluate(`document.querySelectorAll('.living-welcome video').length`), 0, 'no initial decoder');
    if (profile.reduced) assert.equal(await p.evaluate(`document.querySelector('.living-welcome').dataset.motion`), 'paused');
    for (let cycle = 0; cycle < 3; cycle++) {
      if (cycle) {
        await p.key('Enter', 'Enter', 13);
        await readyWelcome(p);
      }
      await keyAction('.topic-preview-weather', 'weather-stage-' + cycle, `document.querySelector('.living-welcome')?.dataset.cinematic==='true'`);
      await openStageNotes(p);
      assert.equal(await p.evaluate(`document.querySelectorAll('.welcome-dialog video').length`), 0, 'opening a category does not admit a decoder');
      await keyAction('.welcome-dialog-body > .welcome-preview-action', 'expand-map-' + cycle, `document.querySelector('.living-welcome')?.dataset.fullscreen==='true'`);
      await p.wait(`document.querySelector('.domain-stage')?.dataset.topic==='weather'`, 'selected map preview');
      await p.wait(`document.querySelector('.domain-stage')?.dataset.state==='ready'`, 'selected preview draws before sampling');
      await twoFrames();
      assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage .maplibregl-canvas').length`), 1);
      if (!cycle) {
        await sample('selected-preview');
        if (artifactDir) {
          await mkdir(artifactDir, { recursive: true });
          const capture = await p.call('Page.captureScreenshot', { format: 'png' });
          await writeFile(join(artifactDir, profile.id + '.png'), Buffer.from(capture.data, 'base64'));
        }
      }
      if (!profile.reduced) {
        await keyAction('.welcome-preview-pause', 'pause-' + cycle, `document.querySelector('.living-welcome')?.dataset.motion==='paused'`);
        if (!cycle) await sample('explicitly-paused');
        await keyAction('.welcome-preview-pause', 'resume-' + cycle, `document.querySelector('.living-welcome')?.dataset.motion==='playing'`);
      }
      await p.key('Escape', 'Escape', 27);
      await p.wait(`document.querySelector('.living-welcome')?.dataset.fullscreen==='false'`, 'return to categories');
      await p.key('Escape', 'Escape', 27);
      await p.wait(`!document.querySelector('.living-welcome')&&document.activeElement?.matches('.guide-trigger')`, 'dismissal restores real map controls');
      await twoFrames();
      assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage .maplibregl-canvas,.capability-preview video').length`), 0, 'preview renderer and decoders leave on dismissal');
      await p.call('HeapProfiler.collectGarbage');
      const heap = await p.call('Runtime.getHeapUsage'), runtime = await metrics();
      report.memory.push({ cycle, usedBytes: heap.usedSize, backingStoreBytes: heap.backingStorageSize ?? null, nodes: runtime.Nodes, documents: runtime.Documents });
    }
    report.retainedGrowthBytes = report.memory.at(-1).usedBytes - report.memory[0].usedBytes;
    assert.ok(report.retainedGrowthBytes < 32 * 1024 * 1024, 'three short reopen cycles do not retain another 32 MiB of renderer JS heap');
    await p.key('Enter', 'Enter', 13); await readyWelcome(p);
    await keyAction('.topic-preview-aviation', 'aviation-stage', `document.querySelector('.living-welcome')?.dataset.cinematic==='true'`);
    await openStageNotes(p);
    const destination = await p.evaluate(`document.querySelector('.welcome-map-look strong').textContent`);
    await keyAction('.welcome-open-map', 'open-category-map', `!document.querySelector('.living-welcome')&&document.activeElement?.matches('.map-topic-edit, .map-topics-button')`);
    assert.equal(await p.evaluate(`document.querySelector('[aria-label="Layer topic"]').value`), 'aviation', 'preview enters the real category workspace');
    report.transition = { topic: 'aviation', dock: destination };
    report.observed = await p.evaluate('window.__kfmWelcomePerf');
    assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage').length`), 0);
    report.completed = true;
  });
}

// The test limit also covers starting Chrome, and this is the first test the navigation job runs, so a cold
// runner can spend most of a short limit before the first assertion. The limit matches its neighbours; the
// 10-second deadline below still bounds the navigation and blocking checks themselves.
for (const unavailableApis of [false, true]) test(`isolated browser leaves canceled assets unpaused while enforcing network and fixture boundaries (${unavailableApis?'unavailable APIs':'intercepted APIs'})`, {timeout:90000}, async t => {
  const b=await browser(t);
  const {targetId}=await b.call('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await b.call('Target.attachToTarget',{targetId,flatten:true});
  const call=(method,params={})=>b.call(method,params,sessionId);
  const paused=[],blocked=[],errors=[];
  b.listeners.add(message=>{
    if(message.sessionId!==sessionId)return;
    if(message.method==='Network.loadingFailed')blocked.push(message.params);
    if(message.method==='Fetch.requestPaused'){
      paused.push(message.params.request.url);
      const requestId=message.params.requestId;
      const reply=new URL(message.params.request.url).pathname==='/api/build'
        ? call('Fetch.continueRequest',{requestId})
        : call('Fetch.fulfillRequest',{requestId,responseCode:503,body:Buffer.from('isolated').toString('base64')});
      void reply.catch(error=>errors.push(String(error)));
    }
  });
  await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
  // This standalone network test removes CSP as a confounder. Product
  // acceptance sessions keep their normal CSP and security settings.
  await call('Page.setBypassCSP',{enabled:true});
  await isolateBrowserNetwork(call,origin,{unavailableApis});
  await call('Page.navigate',{url:new URL('/robots.txt',origin).href});
  const evaluate=async expression=>{
    const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    assert.equal(result.exceptionDetails,undefined);return result.result.value;
  };
  const deadline=Date.now()+10000;
  while(!await evaluate(`location.pathname==='/robots.txt' && !!document.body`)){assert.ok(Date.now()<deadline);await pause(10);}
  assert.equal(await evaluate(`fetch('/welcome/demos/weather-1.jpg').then(r=>{r.body.cancel();return r.ok})`),true,'real local assets remain available');
  const engine = (await readdir('dist/client/assets')).find(name => /^map-engine-.*\.js$/.test(name));
  assert.ok(engine, 'the production build contains the real lazy map engine');
  assert.equal(await evaluate(`fetch(${JSON.stringify('/assets/' + engine)}).then(async r=>r.ok && (await r.text()).length>0)`),true,'the real engine is served without a Fetch pause in ordinary sessions');
  await evaluate(`(async()=>{for(let i=0;i<5;i++){const v=document.createElement('video');v.preload='auto';v.src='/welcome/demos/weather-1.webm?cancel='+i;document.body.append(v);v.load();await new Promise(r=>setTimeout(r,10));v.removeAttribute('src');v.load();v.remove();}})()`);
  assert.equal(await evaluate(`fetch('/api/browser-isolation-probe').then(r=>r.status)`),503,'the API fixture remains unavailable');
  if(unavailableApis) {
    assert.equal(await evaluate(`new Promise((resolve,reject)=>{const url=URL.createObjectURL(new Blob([${JSON.stringify("fetch("+JSON.stringify(new URL('/api/browser-isolation-probe',origin).href)+").then(r=>postMessage('sent:'+r.status),()=>postMessage('blocked'))")}],{type:'text/javascript'}));const worker=new Worker(url);const timer=setTimeout(()=>{worker.terminate();URL.revokeObjectURL(url);reject(Error('Worker isolation timeout'));},5000);worker.onmessage=event=>{clearTimeout(timer);worker.terminate();URL.revokeObjectURL(url);resolve(event.data);};worker.onerror=event=>{clearTimeout(timer);worker.terminate();URL.revokeObjectURL(url);reject(Error(event.message));};})`),'sent:503','worker API requests receive their transport fixture before reaching the real server');
    assert.equal(await evaluate(`fetch('/api/build').then(r=>r.ok)`),true,'the actual build receipt remains available');
  }
  assert.deepEqual(await evaluate(`fetch('https://tiles.openfreemap.org/styles/liberty').then(r=>r.json()).then(s=>[s.version,Object.keys(s.sources).length,s.layers[0].id])`),[8,0,'test-background']);
  for(const url of ['https://kfm-network-probe.invalid/data','http://kfm-network-probe.invalid/data',new URL('http://127.0.0.1:5184/').href]) {
    assert.equal(await evaluate(`fetch(${JSON.stringify(url)}).then(()=>false,()=>true)`),true,'off-origin requests must fail');
  }
  while(blocked.filter(e=>e.blockedReason==='inspector').length<3 && Date.now()<deadline)await pause(10);
  assert.ok(blocked.filter(e=>e.blockedReason==='inspector').length>=3,`browser blocking, not DNS failure, prevents off-origin I/O: ${JSON.stringify(blocked)}`);
  assert.deepEqual(paused,[new URL('/api/browser-isolation-probe',origin).href,...(unavailableApis?[new URL('/api/build',origin).href]:[])],unavailableApis?'only the worker fixture and real build pass-through acquire Fetch IDs':'only the explicit window API fixture acquires a Fetch ID');
  assert.deepEqual(errors,[]);
});

for (const [width, height] of [[1366, 768], [390, 844]]) {
  test(`interrupted welcome dismissal at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height, { interceptScene: true });
    p.holdSceneModule();
    await p.open('/', null, `for (const method of ['getItem','setItem','removeItem']) Object.defineProperty(Storage.prototype,method,{value(){throw new DOMException('Storage blocked','SecurityError')}});`);
    await p.wait(`document.querySelector('.explorer-guide.living-welcome')?.contains(document.activeElement)`, 'animated welcome owns keyboard while the map engine loads');
    assert.equal(await p.evaluate(`document.querySelectorAll('.explorer-guide:not(.living-welcome),.welcome-legacy-questions').length`), 0);
    await p.waitForSceneModule();
    await p.key('Escape', 'Escape', 27);
    await p.wait(`!document.querySelector('.explorer-guide') && document.activeElement.matches('.guide-trigger')`, 'welcome dismissal returns focus despite blocked storage');
    await p.releaseSceneModule();
    // Finishing the delayed scene download must not reopen the welcome or steal focus.
    await pause(250);
    assert.equal(await p.evaluate(`!document.querySelector('.explorer-guide') && document.activeElement.matches('.guide-trigger')`), true);
    for (let attempt = 0; attempt < 3; attempt++) {
      await p.key('Enter', 'Enter', 13);
      await p.wait(`document.querySelector('.living-welcome')?.contains(document.activeElement)`, 'loaded welcome owns keyboard on each reopen');
      await p.key('Escape', 'Escape', 27);
      await p.wait(`!document.querySelector('.explorer-guide') && document.activeElement.matches('.guide-trigger')`, 'loaded dismissal returns focus');
      await p.key('Escape', 'Escape', 27);
      assert.equal(await p.evaluate(`!document.querySelector('.explorer-guide') && document.activeElement.matches('.guide-trigger')`), true, 'repeated Escape cannot reopen welcome');
    }
  });
  test(`startup destinations at ${width}x${height}`, { timeout: 240000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await t.test('Find and Chat retain DOM order and responsive keyboard access before map controls', async () => {
      await p.open('/', '1');
      assert.equal(await p.evaluate(`(() => {
        const header = document.querySelector('header.topbar');
        const find = header?.querySelector('button.atlas-scope-control');
        const ask = header?.querySelector('button.welcome-ai-entry');
        const controls = header?.querySelector('nav.map-chrome-dock');
        return !!(find && ask && controls
          && find.textContent.includes('Find') && ask.textContent.includes('Chat with KFM')
          && [find, ask].every(button => !button.disabled && button.tabIndex === 0
            && !button.closest('[inert], [aria-hidden="true"]')
            && (button.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING)));
      })()`), true, 'both named buttons remain before map navigation in the DOM');
      await p.evaluate(`document.querySelector('.atlas-scope-control').focus()`);
      assert.equal(await p.evaluate(`document.activeElement.matches('.atlas-scope-control')`), true);
      // Chat remains available as a compact AI badge on phones.
      // Preserve header DOM order and require its Tab order at both sizes.
      assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('.welcome-ai-entry')).display !== 'none'`), true);
      {
        await p.key('Tab', 'Tab', 9);
        assert.equal(await p.evaluate(`document.activeElement.matches('.welcome-ai-entry')`), true);
      }
      let reachedMap = false;
      for (let index = 0; index < 20; index++) {
        await p.key('Tab', 'Tab', 9);
        if (await p.evaluate(`!!document.activeElement.closest('.map-chrome-dock')`)) {
          reachedMap = true;
          break;
        }
      }
      assert.equal(reachedMap, true, 'Tab reaches map controls after Find and Chat');
    });
    await t.test('direct topic and restored shared topic URL', async () => {
      for (const url of ['/?topic=engineering', '/?topic=groundwater&layerView=imagery&c=-98.2,38.6&z=7&t=2026']) {
        await p.open(url);
        await p.wait(`document.querySelector('[aria-label="Layer topic"]')?.value === ${JSON.stringify(new URL(url, origin).searchParams.get('topic'))}`, 'requested topic selected');
        await p.unobstructed('[aria-label="Layer topic"]');
      }
    });
    await t.test('catalogue tool destinations', async () => {
      for (const tool of ['measure', 'compare', 'inspect', 'scene', 'history']) {
        await p.open(`/?maptab=${tool}&mapui=open`);
        await p.wait(`document.querySelector('.map-utility-panel[data-open="true"][data-view="${tool}"]')`, 'requested utility restored');
        await p.unobstructed('.map-utility-panel button');
        await p.key('Escape', 'Escape', 27);
        await p.wait(`document.querySelector('.map-utility-panel')?.getAttribute('aria-hidden') === 'true'`, 'Escape closes requested utility');
      }
    });
    await t.test('the address opens the map, a link opens the welcome, and the keyboard closes and reopens it', async () => {
      await p.open('/', '1');
      assert.equal(await p.evaluate(`!!document.querySelector('.explorer-guide')`), false, 'the plain address is the map');
      await p.open('/');
      await p.wait(`document.querySelector('.explorer-guide')?.contains(document.activeElement)`, 'welcome autofocus');
      await p.key('Tab', 'Tab', 9);
      await p.key('Escape', 'Escape', 27);
      await p.wait(`!document.querySelector('.explorer-guide') && document.activeElement?.matches('.guide-trigger')`, 'Escape returns focus to guide trigger');
      await p.key('Enter', 'Enter', 13);
      await p.wait(`document.querySelector('.explorer-guide')?.contains(document.activeElement)`, 'keyboard guide reopen');
      await p.call('Page.reload');
      await p.wait(`document.querySelector('.explorer-guide')?.contains(document.activeElement)`, 'reload returns to the welcome where the visitor had it open');
      await p.open('/', null, `Object.defineProperty(Storage.prototype,'getItem',{value(){throw new DOMException('Storage blocked','SecurityError')}});`);
      await p.wait(`document.querySelector('.explorer-guide')?.contains(document.activeElement)`, 'blocked storage preserves a keyboard-ready welcome');
      await p.key('Escape', 'Escape', 27);
      await p.wait(`!document.querySelector('.explorer-guide')`, 'blocked storage still permits dismissal');
    });
    await t.test('shared camera and retained source-status routes bypass without opt-out', async () => {
      for (const url of ['/?c=-98.2,38.6&z=7&t=2026', '/?layers=sources', '/?maptab=localAtlas', '/?panel=layers']) {
        await p.open(url);
        assert.equal(await p.evaluate(`!!document.querySelector('.explorer-guide')`), false, url);
        if (url === '/?panel=layers') {
          await p.wait(`document.querySelector('[aria-label="Map layers"]')?.getAttribute('aria-hidden') === 'false'`, 'library return opens Layers');
          const browse = '[data-layer-view="official"]';
          await p.wait(`(() => { const e=document.querySelector('${browse}'),r=e?.getBoundingClientRect();return e && !e.closest('[inert], [aria-hidden="true"]') && r.width>0 && r.height>0 && e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })()`, 'Browse is a visible, unobscured target');
          const at = await p.evaluate(`(() => {const r=document.querySelector('${browse}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
          for (const type of ['mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', {type, ...at, button:'left', clickCount:1});
          await p.unobstructed('[aria-label="Layer topic"]');
          assert.equal(await p.evaluate(`!!document.querySelector('#map-source-status')`), false, 'Layers does not open source status');
        }
      }
    });
    await t.test('a real subject link and browser back/forward', async () => {
      await p.call('Storage.clearDataForOrigin', { origin: origin.origin, storageTypes: 'local_storage' });
      await p.call('Page.navigate', { url: new URL('/science?show=sources', origin).href });
      await p.wait(`document.querySelector('a[href="/?topic=engineering"]')`, 'the subjects on the Labs page');
      await p.evaluate(`document.querySelector('a[href="/?topic=engineering"]').closest('details')?.setAttribute('open','')`);
      await p.evaluate(`document.querySelector('a[href="/?topic=engineering"]').focus()`);
      await p.key('Enter', 'Enter', 13);
      await p.wait(`document.querySelector('[aria-label="Layer topic"]')?.value === 'engineering'`, 'real catalogue link');
      await p.unobstructed('[aria-label="Layer topic"]');
      await p.evaluate('history.back()');
      await p.wait(`location.pathname === '/science' && document.querySelector('a[href="/?topic=engineering"]')`, 'back to catalogue');
      await p.evaluate('history.forward()');
      await p.wait(`document.querySelector('[aria-label="Layer topic"]')?.value === 'engineering'`, 'forward restores topic');
      await p.unobstructed('[aria-label="Layer topic"]');
    });
    await t.test('saved history state and popstate close an already-open guide', async () => {
      await p.open('/', null, `history.replaceState({kfmExplorerView:'topic=water'},'');`);
      await p.wait(`document.querySelector('[aria-label="Layer topic"]')?.value === 'water'`, 'saved tab topic');
      await p.unobstructed('[aria-label="Layer topic"]');
      // Two actual entries: Back returns to a saved topic while welcome is open.
      await p.open('/');
      await p.evaluate(`history.replaceState({...history.state,kfmExplorerView:'topic=engineering',kfmExplorerWelcome:false},'','/?topic=engineering');history.pushState({},'','/');`);
      await p.evaluate('history.back()');
      await p.wait(`document.querySelector('[aria-label="Layer topic"]')?.value === 'engineering'`, 'popstate topic');
      await p.unobstructed('[aria-label="Layer topic"]');
      await p.evaluate('history.forward()');
      await p.wait(`location.search === ''`, 'forward to plain map');
      assert.equal(await p.evaluate(`!!document.querySelector('.explorer-guide')`), false, 'history does not automatically reopen welcome');
    });
  });
}

test('The list of everything and missing pages scroll at a short phone viewport', { timeout: 45000 }, async t => {
  const width = 320, height = 320;
  const b = await browser(t, 'default'), p = await pageSession(b, width, height);
  for (const [path, selector] of [['/all-pages', 'main section li a'], ['/missing-page-check', 'main.kfm-not-found nav a']]) {
    await p.call('Page.navigate', { url: new URL(path, origin).href });
    await p.wait(`location.pathname===${JSON.stringify(path)} && document.readyState==='complete' && document.querySelector(${JSON.stringify(selector)})`, 'document route is ready');
    assert.equal(await p.evaluate('document.documentElement.scrollWidth > innerWidth + 1'), false, path);
    await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: width / 2, y: height / 2, deltaX: 0, deltaY: 220 });
    await p.wait('window.scrollY > 0', `wheel scrolls ${path}`);
    await p.key('Home', 'Home', 36);
    await p.wait('window.scrollY === 0', `keyboard returns to the top of ${path}`);
  }
});

// A tall topic panel must not lose its close button behind the mobile header
// or inside its own scroll content. Exercise hit testing, scrolling and focus.
for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
  test(`welcome detail close stays reachable at ${width}x${height}`, { timeout: 60000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/');
    await p.wait(`document.querySelector('.living-welcome .topic-weather')`, 'visual welcome loaded');
    const closeGeometry = () => p.evaluate(`(() => {
      const button = document.querySelector('.welcome-dialog-close');
      const r = button.getBoundingClientRect();
      return {top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:r.width, height:r.height,
        hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2) === button,
        focus:document.activeElement === button};
    })()`);
    for (const selector of ['.topic-preview-weather', '.topic-preview-history', '.welcome-map-notes']) {
      if(selector==='.welcome-map-notes')await openMapNotes(p);
      else {await revealControl(p,selector);await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);await openStageNotes(p);}
      await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`, 'detail close receives focus');
      const before = await closeGeometry();
      assert.ok(before.top >= 0 && before.bottom <= height && before.left >= 0 && before.right <= width, JSON.stringify(before));
      assert.ok(before.width >= 44 && before.height >= 44, 'close is a full touch target');
      assert.equal(before.hit, true, 'close is above the header and all clip layers');
      assert.equal(await p.evaluate(`document.querySelector('header.topbar').inert`), true, 'modal isolates background controls');
      await p.evaluate(`(() => {const body=document.querySelector('.welcome-dialog-body');body.scrollTop=body.scrollHeight;})()`);
      assert.ok(await p.evaluate(`document.querySelector('.welcome-dialog-body').scrollTop`) > 0, 'long detail actually scrolled');
      assert.deepEqual(await closeGeometry(), before, 'content scroll cannot move or cover close');
      await p.key('Tab', 'Tab', 9, 8);
      if (selector === '.welcome-map-notes') {
        assert.equal((await closeGeometry()).focus, true, 'notes-only dialog wraps to its sole close without inventing a body control');
      } else {
        assert.equal(await p.evaluate(`!!document.activeElement?.closest('.welcome-dialog-body')`), true, 'Shift+Tab wraps to an available body control');
        assert.equal(await p.evaluate(`(()=>{for(let node=document.activeElement?.parentElement;node&&!node.matches('.welcome-dialog');node=node.parentElement){if(node.matches('details:not([open])')&&!node.querySelector(':scope>summary')?.contains(document.activeElement))return false;}return true;})()`), true, 'closed disclosure descendants never receive wrapped focus');
      }
      await p.key('Tab', 'Tab', 9);
      assert.equal((await closeGeometry()).focus, true, 'Tab returns to persistent close');
      // Use a real pointer dispatch at the visible button, not DOM click().
      const x=(before.left+before.right)/2, y=(before.top+before.bottom)/2;
      await p.call('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', clickCount:1});
      await p.call('Input.dispatchMouseEvent', {type:'mouseReleased', x, y, button:'left', clickCount:1});
      await p.wait(`!document.querySelector('.welcome-dialog')`, 'visible close dismisses detail');
      if(selector.startsWith('.topic-'))await returnStage(p);
      assert.equal(await p.evaluate(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`), true, 'focus returns to opening control');
      assert.equal(await p.evaluate(`document.querySelector('header.topbar').inert`), true, 'map header stays inert while the chooser remains open');
    }
    assert.equal(await p.evaluate(`document.querySelector('.welcome-preferences').open`),true,'Map notes leaves its owning preferences disclosure open');
    await p.evaluate(`document.querySelector('.topic-preview-weather').focus()`);
    await p.key('Enter', 'Enter', 13);
    await openStageNotes(p);
    await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`, 'detail reopened');
    await p.key('Escape', 'Escape', 27);
    await p.wait(`!document.querySelector('.welcome-dialog') && document.activeElement?.matches('.welcome-layer-demo-actions button:last-child')`, 'Escape restores the source-notes action');
    await p.key('Escape','Escape',27);
    await p.wait(`document.activeElement?.matches('.topic-preview-weather')`, 'Escape returns to the original card');
    await p.key('Escape', 'Escape', 27);
    await p.wait(`!document.querySelector('.welcome-preferences').open && document.activeElement===document.querySelector('.welcome-preferences > summary')`, 'the next Escape closes the now-visible preferences and restores its summary');
    await p.key('Escape', 'Escape', 27);
    await p.wait(`!document.querySelector('.explorer-guide') && document.activeElement?.matches('.guide-trigger')`, 'next Escape closes welcome and returns focus to the guide trigger');
  });
}

// Only initial category setup uses focus(). Every subsequent hop is native
// Tab/Shift+Tab, so the complete journey can detect an intervening rail again.
for (const [width,height] of [[1280,800],[768,1024],[390,844],[320,568],[568,320]]) {
  test(`welcome preview keyboard journey at ${width}x${height}`, {timeout:120000}, async t => {
    const b=await browser(t),p=await pageSession(b,width,height);
    const reduced=height<400;
    if(reduced)await p.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await p.open('/');await readyWelcome(p);
    const opening=welcomeMapCards.at(-1).id;
    await revealControl(p,'.topic-preview-'+opening);
    await p.evaluate(`document.querySelector('.topic-preview-${opening}').focus()`);
    const scroll=await p.evaluate(`(()=>{const mobile=document.querySelector('.living-welcome').dataset.carousel==='true',root=document.querySelector(mobile?'.discovery-field--grouped':'.living-welcome');return mobile?root.scrollLeft:root.scrollTop;})()`);
    const focused=async selector=>{
      await p.wait(`document.activeElement?.matches(${JSON.stringify(selector)})`,'native focus reaches '+selector);
      if(selector==='.welcome-dialog-close'){
        // The portalled dialog owns the viewport, independently of the welcome
        // rectangle below the application header.
        await p.wait(`(()=>{const e=document.activeElement,r=e.getBoundingClientRect();return r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`,'dialog close is visible and hit-testable');
      }else await revealControl(p,selector);
      assert.equal(await p.evaluate(`document.activeElement.matches(':focus-visible')`),true,'keyboard focus remains visible');
    };
    const tab=async(selector,reverse=false)=>{await p.key('Tab','Tab',9,reverse?8:0);await focused(selector);};
    const notes='.welcome-layer-demo-actions button:last-child',toggle='.welcome-layer-demo-actions button[aria-pressed]',map='.welcome-open-category',back='.welcome-preview-expand';
    const enter=()=>p.key('Enter','Enter',13);
    await enter();await focused(back);
    await tab(notes,true);await tab(toggle,true);await tab(map,true);
    await tab(toggle);await tab(notes);await tab(back);
    // Nested notes return to their exact trigger, by Escape and a real click.
    for(const close of ['Escape','pointer']){
      await tab(notes,true);await enter();await focused('.welcome-dialog-close');
      if(close==='Escape')await p.key('Escape','Escape',27);
      else{
        const point=await p.evaluate(`(()=>{const r=document.querySelector('.welcome-dialog-close').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`);
        await p.call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
        await p.call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
      }
      await p.wait(`!document.querySelector('.welcome-dialog')&&document.activeElement?.matches(${JSON.stringify(notes)})`,'notes restore their trigger');
      await tab(back);
    }
    const pauseEnabled=await p.evaluate(`!document.querySelector('.welcome-preview-pause').disabled`);
    const scrollVisible=await p.evaluate(`document.querySelector('.welcome-rail-scroll').getClientRects().length>0`);
    if(pauseEnabled)await tab('.welcome-preview-pause');
    await tab('.welcome-stage-close');
    if(scrollVisible)await tab('[aria-label="Scroll categories left"]');
    await tab('.welcome-rail-card[aria-pressed="true"]');
    assert.equal(await p.evaluate(`document.activeElement.parentElement.getAttribute('role')`),'toolbar');
    assert.match(await p.evaluate(`document.getElementById(document.activeElement.parentElement.getAttribute('aria-describedby')).textContent`),/arrow keys/);
    for(const [key,code,id] of [['End',35,welcomeTopics.at(-1).id],['ArrowRight',39,welcomeTopics[0].id],['ArrowLeft',37,welcomeTopics.at(-1).id],['Home',36,welcomeTopics[0].id]]){
      await p.key(key,key,code);
      await p.wait(`document.activeElement?.dataset.topic==='${id}'&&document.activeElement.getAttribute('aria-pressed')==='true'`,'arrow/Home/End selects and focuses '+id);
      assert.deepEqual(await p.evaluate(`Array.from(document.querySelectorAll('.welcome-rail-card')).filter(e=>e.tabIndex===0).map(e=>e.dataset.topic)`),[id]);
      await focused('.welcome-rail-card[aria-pressed="true"]');
    }
    if(scrollVisible){
      await tab('[aria-label="Scroll categories right"]');
      await tab('.welcome-rail-card[aria-pressed="true"]',true);
      await tab('[aria-label="Scroll categories left"]',true);
    }
    await tab('.welcome-stage-close',true);
    if(pauseEnabled)await tab('.welcome-preview-pause',true);
    await tab(back,true);await enter();
    await p.wait(`document.querySelector('.living-welcome')?.dataset.cinematic==='false'&&document.activeElement?.matches('.topic-preview-${opening}')`,'Return restores the original category after rail switching');
    const returned = await p.evaluate(`(()=>{const root=innerWidth<=700||innerHeight<=500?document.querySelector('.discovery-field--grouped'):document.querySelector('.living-welcome'),card=document.querySelector('.topic-preview-${opening}'),r=root.getBoundingClientRect(),c=card.getBoundingClientRect();return {scroll:document.querySelector('.living-welcome').dataset.carousel==='true'?root.scrollLeft:root.scrollTop,max:Math.max(0,document.querySelector('.living-welcome').dataset.carousel==='true'?root.scrollWidth-root.clientWidth:root.scrollHeight-root.clientHeight),cardVisible:c.width>0&&c.height>=44&&c.top>=r.top-.5&&c.bottom<=r.bottom+.5&&c.left>=r.left-.5&&c.right<=r.right+.5};})()`);
    // Reflow can shorten the chooser while previewing. Native scroll restoration
    // clamps at its current maximum; retain exact restoration within that range.
    assert.ok(Math.abs(returned.scroll-Math.min(scroll,returned.max))<=1,'Return restores chooser scroll within the current native scroll range');
    assert.equal(returned.cardVisible,true,'Return keeps the original category action visible');
    // Escape from a stage control restores that same card before the next key.
    await enter();await focused(back);
    if(pauseEnabled)await tab('.welcome-preview-pause');
    await p.key('Escape','Escape',27);
    await p.wait(`document.activeElement?.matches('.topic-preview-${opening}')&&document.querySelector('.living-welcome')?.dataset.cinematic==='false'`,'Escape restores the original category');
    await enter();await focused(back);await tab(notes,true);await tab(toggle,true);await tab(map,true);await enter();
    await p.wait(`!document.querySelector('.living-welcome')&&document.querySelector('[aria-label="Layer topic"]')?.value==='${opening}'&&document.activeElement?.matches('.map-topic-edit, .map-topics-button')`,'native map action opens the selected primary map');
  });
}

// Hover acceptance uses an unpressed native mouse move. Every shared domain
// remains reachable by scrolling; a longer taxonomy need not fit one viewport.
for (const [width, height] of [[1440, 960], [1920, 1080], [375, 844]]) {
  test(`welcome topic geometry and real input at ${width}x${height}`, { timeout: 120000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/');await readyWelcome(p);
    const bounds = await p.evaluate(`Array.from(document.querySelectorAll('.living-welcome .topic-callout,.living-welcome .topic-workspace'), button => {
      const r=button.getBoundingClientRect();
      return {id:button.className,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
    })`);
    assert.equal(bounds.length,welcomeMapCards.length+1,'all 21 map actions and the Research workspace have measured geometry');
    if(await p.evaluate(`document.querySelector('.living-welcome').dataset.layout==='atlas'`)){
      const actions=await p.evaluate(`[...document.querySelectorAll('.topic-card-actions button')].map(button=>{const r=button.getBoundingClientRect();return{label:button.getAttribute('aria-label'),width:r.width,height:r.height};})`);
      assert.equal(actions.length,welcomeMapCards.length*3,'each desktop map retains Preview, Sources and Add');
      for(const action of actions)assert.ok(action.width>=44&&action.height>=44,'desktop action keeps a44px target: '+JSON.stringify(action));
      assert.equal(await p.evaluate(`!!document.querySelector('.welcome-record-search')&&!!document.querySelector('.welcome-focus-record')`),true,'the owner’s record search and chosen-map collection context remain present');
      assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('.welcome-record-rail a')].map(link=>({href:link.getAttribute('href'),label:link.querySelector('strong')?.textContent.trim()}))`),[
        {href:'/data-library?q=tornado&source=newspapers#archive-text-search',label:'Newspaper & text archive'},
      ],'the public-record rail retains its direct newspaper and text archive entry');
      assert.deepEqual(await p.evaluate(`(()=>{const link=document.querySelector('.welcome-research-card .workspace-actions a[href="/data-library"]');return link?{href:link.getAttribute('href'),label:link.textContent.trim()}:null;})()`),
        {href:'/data-library',label:'Source data'},'source collections remain directly available in the consolidated Research workspace');
    }
    for (let index=0;index<bounds.length;index++) {
      const a=bounds[index];
      assert.ok(a.width>0&&a.height>=44&&a.width<=width,`usable card: ${JSON.stringify(a)}`);
      for(const other of bounds.slice(index+1)) {
        const x=Math.min(a.right,other.right)-Math.max(a.left,other.left),y=Math.min(a.bottom,other.bottom)-Math.max(a.top,other.top);
        assert.ok(x<=.5||y<=.5,`topic hit areas must not overlap: ${JSON.stringify({a,other,x,y})}`);
      }
    }
    await revealControl(p,'.topic-workspace');await p.evaluate(`document.querySelector('.topic-workspace').focus()`);assert.equal(await p.evaluate(`document.activeElement?.matches('.topic-workspace')`),true,'the Research workspace is fully revealed, hit-tested and focusable');
    for(const topic of welcomeMapCards){await revealControl(p,'.topic-'+topic.id);await p.evaluate(`document.querySelector('.topic-${topic.id}').focus()`);assert.equal(await p.evaluate(`document.activeElement?.matches('.topic-${topic.id}')`),true,'each scrollable map is fully revealed, hit-tested and focusable');}
    const center = selector => revealControl(p,selector);
    const move = point => p.call('Input.dispatchMouseEvent',{type:'mouseMoved',...point,button:'none',buttons:0});
    const stage=id=>`document.querySelector('.living-welcome')?.dataset.cinematic==='true'&&document.querySelector('.domain-stage')?.dataset.topic==='${id}'`;
    // Hover keeps the chooser stable even after the former takeover delay.
    // Preview is explicit for both pointer and touch users.
    if(width>600){
      await move(await center('.topic-weather'));
      await pause(850);
      assert.equal(await p.evaluate(`document.querySelector('.living-welcome').dataset.cinematic`),'false','hover never captures navigation');
      const point=await center('.topic-preview-weather');
      await p.call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
      await p.call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
      await p.wait(stage('weather'),'explicit Preview opens the map stage');
      await move({x:width*.65,y:height*.45});
      await p.wait(stage('weather'),'leaving the former card retains the stage');
    }else{
      await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
      const point=await center('.topic-preview-weather');
      await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1,radiusX:2,radiusY:2,force:1}]});
      await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await p.wait(stage('weather'),'a single Preview tap opens the map stage');
    }
    assert.equal(await p.evaluate(`document.querySelectorAll('.welcome-rail-card').length`),welcomeTopics.length,'every other category retains a place');
    assert.equal(await p.evaluate(`document.querySelector('.discovery-field').checkVisibility()`),false,'large cards and their ancestor clear the map');
    const geometry=await p.evaluate(`(()=>{const root=document.querySelector('.living-welcome').getBoundingClientRect(),rail=document.querySelector('.welcome-category-rail').getBoundingClientRect(),panel=document.querySelector('.welcome-layer-demo').getBoundingClientRect(),deck=document.querySelector('.welcome-scene-deck').getBoundingClientRect();return {root:{top:root.top,bottom:root.bottom},rail:{top:rail.top,bottom:rail.bottom},panel:{top:panel.top,bottom:panel.bottom},deck:{top:deck.top,bottom:deck.bottom},overflow:document.querySelector('.living-welcome').scrollWidth>innerWidth};})()`);
    assert.equal(geometry.overflow,false,'stage does not overflow horizontally');
    assert.ok(geometry.deck.bottom<=geometry.panel.top,'top controls do not cover the active category');
    assert.ok(geometry.panel.bottom<geometry.rail.top,'active category leaves space above category rail');
    assert.ok(geometry.rail.bottom<=geometry.root.bottom-24,'rail leaves provider credits clear');
    for(const id of ['water','geology','aviation','evidence']){
      const selector=`.welcome-rail-card[data-topic="${id}"]`;
      await revealControl(p,selector);await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);
      await p.wait(stage(id),'rail selects '+id+' without reopening the grid');
      assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage').length`),1,'one shared stage');
    }
    await p.key('Home','Home',36);await p.wait(stage(welcomeTopics[0].id),'Home selects the first story');
    await p.key('End','End',35);await p.wait(stage(welcomeTopics.at(-1).id),'End selects the last story');
    await p.key('ArrowRight','ArrowRight',39);await p.wait(stage(welcomeTopics[0].id),'Right wraps the rail');
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const capture=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-cinematic-${width}x${height}.png`),Buffer.from(capture.data,'base64'));}
    await returnStage(p);
    assert.equal(await p.evaluate(`document.activeElement.matches('.topic-preview-weather')`),true,'Return restores the original card');
    assert.equal(await p.evaluate(`document.querySelector('.discovery-field').checkVisibility()`),true,'Return restores the working card chooser');
    assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('.discovery-field')).display`),width<=700?'flex':'grid','compact rail and wide grid keep their actual layouts');

  });
}

// Placement follows measured content and the shared taxonomy. Check all rows
// by scrolling, then exercise the current detail/expanded-view equivalents of
// the retired footage timeline and footer. Fixtures establish no accepted data.
for (const [width,height,label] of [[1440,960,'desktop'],[1280,800,'compact desktop atlas'],[1024,1366,'tall tablet'],[901,1200,'narrow desktop'],[768,1024,'tablet'],[1280,720,'short desktop atlas'],[1280,600,'short laptop atlas'],[1101,500,'short width-boundary atlas'],[1024,600,'landscape'],[320,568,'narrow phone'],[640,360,'200 percent layout equivalent']]) {
  test(`welcome content stays composed at ${width}x${height} (${label})`,{timeout:150000},async t=>{
    const b=await browser(t),p=await pageSession(b,width,height,welcomeAttributionBrowserFixtures(origin,'Isolated browser layout fixture attribution — empty geometry; no observations, rights claims or accepted data. <a href="https://openmaptiles.org/">Fixture OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">Fixture OpenStreetMap</a>'));
    if(label==='200 percent layout equivalent')await p.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:2,mobile:false});
    await p.open('/');await readyWelcome(p);
    const creditsReady=`(()=>{const owned=window.__welcomeCreditFixture,strip=document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib'),r=strip?.getBoundingClientRect();return !!owned&&owned.control?._map===owned.map&&owned.node===strip&&strip.isConnected&&owned.map.getContainer().matches('.domain-stage-map')&&owned.map.isStyleLoaded()&&owned.map.getSource('test-attribution')&&document.querySelector('.domain-stage')?.dataset.state==='ready'&&r.width>0&&r.height>0&&[...strip.querySelectorAll('.maplibregl-ctrl-attrib-inner a')].filter(a=>a.textContent.startsWith('Fixture ')).length===2;})()`;
    await p.wait(creditsReady,'the live preview owns the visible credit strip and its attributed fixture source has settled');
    const checkLayout=async state=>{
      const result=await p.evaluate(`(()=>{
        const root=document.querySelector('.explorer-guide.living-welcome');
        const selectors=['.welcome-hero','.welcome-toolbar','.discovery-hint','.welcome-research-card','.topic-callout','.welcome-preview-expand','.welcome-focus'];
        const boxes=selectors.flatMap(selector=>[...root.querySelectorAll(selector)].flatMap((node,index)=>{const r=node.getBoundingClientRect(),style=getComputedStyle(node);if(!node.checkVisibility()||style.clipPath==='inset(50%)')return [];return[{name:selector+':'+index,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}];}));
        const r=root.getBoundingClientRect(),header=document.querySelector('header.topbar').getBoundingClientRect(),a=document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib')?.getBoundingClientRect();
        return {boxes,atlas:root.dataset.layout==='atlas',carousel:root.dataset.carousel==='true',heading:!!root.querySelector('#living-welcome-title')?.textContent.trim(),cardCount:root.querySelectorAll('.topic-callout').length,root:{left:r.left,right:r.right,top:r.top,bottom:r.bottom,scrollWidth:root.scrollWidth,clientWidth:root.clientWidth},headerBottom:header.bottom,attribution:a?{left:a.left,right:a.right,top:a.top,bottom:a.bottom,width:a.width,height:a.height}:null};
      })()`);
      assert.equal(result.root.top,0,`${state}: the builder owns the viewport and hides the map header`);
      assert.ok(result.root.scrollWidth<=result.root.clientWidth,`${state}: no horizontal overflow`);
      assert.ok(result.attribution?.width>0&&result.attribution?.height>0,`${state}: real attribution has measured geometry`);
      assert.ok(result.attribution.top>=result.root.bottom-.5&&result.attribution.bottom<=height+.5,`${state}: attribution owns a separate viewport strip ${JSON.stringify(result.attribution)}`);
      assert.ok(result.attribution.left>=-.5&&result.attribution.right<=width+.5,`${state}: attribution outer width stays in the viewport`);
      assert.equal(result.cardCount,welcomeMapCards.length);
      assert.equal(result.atlas,width>=1101,'wide desktops retain the atlas regardless of height; narrower layouts keep their existing presentation');
      assert.equal(result.boxes.filter(box=>box.name.startsWith('.welcome-focus:')).length,result.atlas?1:0,'desktop retains one visible chosen-map panel');
      assert.equal(result.heading,true,'compact visual presentation retains the accessible welcome heading');
      assert.equal(result.boxes.filter(box=>box.name.startsWith('.welcome-toolbar:')).length,1,'one painted welcome toolbar remains');
      assert.equal(result.boxes.filter(box=>box.name.startsWith('.topic-callout:')).length,welcomeMapCards.length,'every distinct map retains painted card geometry even when the rail clips offscreen cards');
      assert.equal(result.boxes.filter(box=>box.name.startsWith('.welcome-research-card:')).length,1,'the single research entry keeps its own painted geometry');
      for(let i=0;i<result.boxes.length;i++){
        const box=result.boxes[i];
        assert.ok(box.width>0&&box.height>0,`${state}: real content box ${JSON.stringify(box)}`);
        if(box.name.startsWith('.welcome-focus:'))assert.ok(box.top>=result.root.top&&box.bottom<=result.root.bottom,'chosen-map content stays above provider credits: '+JSON.stringify(box));
        if(!(result.carousel&&(box.name.startsWith('.topic-callout:')||box.name.startsWith('.welcome-research-card:'))))assert.ok(box.left>=result.root.left-.5&&box.right<=result.root.right+.5,`${state}: visible content stays inside scroll width ${JSON.stringify(box)}`);
        for(const other of result.boxes.slice(i+1)){
          const x=Math.min(box.right,other.right)-Math.max(box.left,other.left),y=Math.min(box.bottom,other.bottom)-Math.max(box.top,other.top);
          assert.ok(x<=.5||y<=.5,`${state}: distinct content areas do not overlap ${JSON.stringify({box,other,x,y})}`);
        }
      }
    };
    const checkCredits=async state=>{
      await p.wait(creditsReady,`${state}: owned preview source and both native fixture credits are ready`);
      const count=await p.evaluate(`[...document.querySelectorAll('.welcome-map-attribution .maplibregl-ctrl-attrib-inner a')].filter(a=>a.textContent.startsWith('Fixture ')).length`);
      assert.equal(count,2,'both explicit fixture credits remain in the real attribution control');
      for(let index=0;index<count;index++){
        await p.wait(creditsReady,`${state}: native credits remain current after category style changes`);
        await p.evaluate(`[...document.querySelectorAll('.welcome-map-attribution .maplibregl-ctrl-attrib-inner a')].filter(a=>a.textContent.startsWith('Fixture '))[${index}].scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})`);
        const credit=await p.evaluate(`(()=>{const a=[...document.querySelectorAll('.welcome-map-attribution .maplibregl-ctrl-attrib-inner a')].filter(a=>a.textContent.startsWith('Fixture '))[${index}],r=a.getBoundingClientRect(),strip=document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib').getBoundingClientRect(),root=document.querySelector('.explorer-guide.living-welcome').getBoundingClientRect(),style=getComputedStyle(a);return{text:a.textContent,width:r.width,height:r.height,top:r.top,bottom:r.bottom,left:r.left,right:r.right,strip:{top:strip.top,bottom:strip.bottom,left:strip.left,right:strip.right},welcomeBottom:root.bottom,font:parseFloat(style.fontSize),lines:new Set([...a.getClientRects()].map(box=>Math.round(box.top))).size,display:style.display,visibility:style.visibility,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('a')===a,hitBy:(e=>e?e.tagName+'.'+String(e.className||'')+'#'+e.id+' in '+String(e.parentElement?.className||''):'none')(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};})()`);
        assert.ok(credit.width>0&&credit.height>0&&credit.font>0&&credit.display!=='none'&&credit.visibility==='visible',`${state}: credit text has actual visible geometry ${JSON.stringify(credit)}`);
        assert.equal(credit.lines,1,`${state}: a credit never wraps inside a provider's name ${JSON.stringify(credit)}`);
        assert.ok(credit.top>=credit.welcomeBottom-.5&&credit.top>=credit.strip.top-.5&&credit.bottom<=credit.strip.bottom+.5&&credit.bottom<=height+.5&&credit.left>=credit.strip.left-.5&&credit.right<=credit.strip.right+.5,`${state}: credit fits its reserved viewport strip ${JSON.stringify(credit)}`);
        assert.equal(credit.hit,true,`${state}: the credit is reachable above clip and background layers ${JSON.stringify(credit)}`);
        await p.evaluate(`[...document.querySelectorAll('.welcome-map-attribution .maplibregl-ctrl-attrib-inner a')].filter(a=>a.textContent.startsWith('Fixture '))[${index}].focus()`);
        assert.equal(await p.evaluate(`!!document.activeElement?.closest('.welcome-map-attribution') && !document.activeElement.closest('[inert],[aria-hidden="true"]')`),true,'real credits stay keyboard accessible while the background map is inert');
      }
    };
    await checkLayout('initial');
    // The compact chooser must reclaim space without clipping titles, source
    // counts, research links or the Preview / Sources / Add touch targets.
    const density=await p.evaluate(`(()=>{
      const root=document.querySelector('.living-welcome'),carousel=root.dataset.carousel==='true',atlas=root.dataset.layout==='atlas';
      const bounds=element=>{const r=element.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const cards=[...root.querySelectorAll('.discovery-field .topic-choice')].map(card=>{
        const r=bounds(card),items=[...card.querySelectorAll('button,a,.topic-copy strong,.topic-data,.topic-summary,.welcome-research-card>small')].filter(el=>el.getClientRects().length>0);
        return {id:card.dataset.carouselTopic,height:r.height,overflow:card.scrollHeight-card.clientHeight,
          elements:items.map(el=>({text:el.textContent.trim(),control:el.matches('button,a'),...bounds(el),
            contained:(()=>{const b=bounds(el);return b.left>=r.left-1&&b.right<=r.right+1&&b.top>=r.top-1&&b.bottom<=r.bottom+1;})()}))};
      });
      const rail=root.querySelector('.discovery-field'),stage=root.querySelector('.welcome-capability-stage');
      return {carousel,atlas,cards,railHeight:bounds(rail).height,stageHeight:bounds(stage).height};
    })()`);
    assert.equal(density.cards.length,welcomeMapCards.length+1,'all map choices and the research workspace remain');
    for(const card of density.cards){
      const budget=density.carousel?205:card.id==='workspace'?252:density.atlas?140:158;
      assert.ok(card.height<=budget,`compact height budget ${budget}px: ${JSON.stringify(card)}`);
      assert.ok(card.overflow<=1,'compact card keeps its contents inside: '+JSON.stringify(card));
      for(const element of card.elements){
        assert.ok(element.contained,'card content remains inside the card: '+JSON.stringify({id:card.id,element}));
        if(element.control)assert.ok(element.height>=43.5&&element.width>=43.5,'native action retains its 44px target: '+JSON.stringify({id:card.id,element}));
      }
      assert.equal(card.elements.filter(element=>element.control).length,card.id==='workspace'?5:4,'all existing native actions remain visible');
    }
    if(density.carousel){
      assert.ok(density.railHeight<=205,'compact phone rail leaves more room for the map');
      if(height>600)assert.ok(density.stageHeight>=height-360,'tall phone retains more live-preview height');
    }
    t.diagnostic('compact welcome card geometry: '+JSON.stringify({layout:density.carousel?'carousel':density.atlas?'atlas':'grid',railHeight:density.railHeight,stageHeight:density.stageHeight,heights:density.cards.map(({id,height})=>({id,height}))}));
    if(width===1440){
      await p.evaluate(`document.querySelector('.topic-weather').focus({preventScroll:true})`);
      await p.wait(`document.querySelector('.living-welcome').dataset.active==='weather'`,'backdrop follows keyboard interest');
      // Keyboard interest changes the backdrop without moving category targets.
      const rowTop=()=>p.evaluate(`document.querySelector('.discovery-field--grouped').getBoundingClientRect().top`);
      const before=await rowTop();
      await p.evaluate(`document.querySelector('.topic-history').focus({preventScroll:true})`);
      await p.wait(`document.querySelector('.living-welcome').dataset.active==='history'`,'backdrop follows the next category');
      const after=await rowTop();
      assert.ok(Math.abs(after-before)<2,'switching category glimpses never shifts the category rows: '+JSON.stringify({before,after}));
    }

    await p.wait(`!document.querySelector('.welcome-focus')?.getAnimations().some(animation=>animation.pending||animation.playState==='running')`, 'chosen-map entrance finishes before visual capture');
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const capture=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-${width}x${height}.png`),Buffer.from(capture.data,'base64'));}
    await checkCredits('initial license strip');
    assert.equal(await p.evaluate(`window.__welcomeCreditFixture.node===document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib')&&window.__welcomeCreditFixture.control._map===window.__welcomeCreditFixture.map&&!document.querySelector('.domain-stage .maplibregl-ctrl-attrib')`),true,'the native preview-owned control is relocated, not duplicated or borrowed from Explorer');
    await revealControl(p,'.topic-workspace');
    for(const topic of welcomeMapCards)await revealControl(p,'.topic-'+topic.id);
    assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('header.topbar')).visibility`),'hidden','builder owns navigation while the map header is covered');
    assert.equal(await p.evaluate(`[...document.querySelectorAll('.map-stage .maplibregl-ctrl-scale')].every(e=>!e.checkVisibility({visibilityProperty:true}))`),true,'deferred or hidden Explorer scale controls do not peek through welcome');
    assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib')).visibility`),'visible','real attribution remains available');
    await openMapNotes(p);
    await p.key('Escape','Escape',27);
    await p.wait(`!document.querySelector('.welcome-dialog')&&document.activeElement?.matches('.welcome-map-notes')&&document.querySelector('.atlas-studio')?.dataset.welcomeSources==='open'`, 'Map notes reveals full credits and restores opening focus');
    await p.evaluate(`document.querySelector('.welcome-preferences > summary').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`(()=>{const bar=document.querySelector('.welcome-map-attribution'),strip=document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib'),root=document.querySelector('.explorer-guide.living-welcome'),r=strip?.getBoundingClientRect(),port=root?.getBoundingClientRect();return bar&&r&&port&&!bar.getAnimations({subtree:true}).some(animation=>animation.pending||animation.playState==='running')&&r.top>=port.bottom-.5&&r.bottom<=innerHeight+.5;})()`,'source-strip entrance finishes inside its reserved viewport');
    await checkLayout('source strip visible');
    await checkCredits('persistent source strip');
    assert.match(await p.evaluate(`document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib').textContent`),/Isolated browser layout fixture attribution/,'source text remains a labeled empty fixture, not accepted observations');
    assert.ok(await p.evaluate(`parseFloat(getComputedStyle(document.querySelector('.welcome-map-attribution .maplibregl-ctrl-attrib-inner')).fontSize)>0`),'expanded sources expose readable attribution text');
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-sources-${width}x${height}.png`),Buffer.from(shot.data,'base64'));}
    const before=await p.evaluate(`({search:location.search,topic:document.querySelector('[aria-label="Layer topic"]').value})`);
    // All domains get a real native-keyboard detail journey on desktop and the
    // smallest phone. Other viewports retain captured and uncaptured examples.
    const detailTopics=(width===1440||width===320)?welcomeTopics:welcomeTopics.filter(topic=>['history','evidence'].includes(topic.id));
    for(const topic of detailTopics){
      const openingControl=await openCategoryPreview(p,topic.id);
      await openStageNotes(p);
      await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`,'detail takes focus for '+topic.id);
      const detail=await p.evaluate(`(()=>{const d=document.querySelector('.welcome-dialog');return{role:d.getAttribute('role'),modal:d.getAttribute('aria-modal'),title:d.querySelector('h2')?.textContent,facets:[...d.querySelectorAll('.capability-facets li')].map(n=>n.textContent),notes:[...d.querySelectorAll('.welcome-source-note')].map(n=>n.textContent),video:d.querySelectorAll('video').length};})()`);
      assert.deepEqual({role:detail.role,modal:detail.modal,title:detail.title,facets:detail.facets,video:detail.video},{role:'dialog',modal:'true',title:topic.title,facets:topic.facets,video:0});
      assert.ok(detail.notes.includes(topic.limitation),'source limitations stay attached to '+topic.id);
      const glimpse=categoryGlimpse(topic.id);
      const glimpseText=await p.evaluate(`document.querySelector('.welcome-category-glimpse').textContent`);
      for(const value of Object.values(glimpse))assert.ok(glimpseText.includes(value),'category-specific demonstration and limits: '+topic.id);
      const previews=capabilityPreviews(topic.id);
      if(previews.length){
        const capture=await p.evaluate(`(()=>{const f=document.querySelector('.welcome-dialog .capability-preview');return{id:f?.dataset.demo,caption:f?.querySelector('figcaption')?.textContent,source:f?.querySelector('img')?.getAttribute('src')};})()`);
        assert.equal(capture.id,previews[0].id);assert.equal(capture.source,previews[0].poster,'opening details requests only the captured still');
        for(const text of [previews[0].title,previews[0].sourceTime,previews[0].limitation,previews[0].context].filter(Boolean))assert.ok(capture.caption.includes(text),'capture keeps its time, scope and context');
        assert.ok(capture.caption.includes(previews[0].context?'CONTEXT CAPTURE':'EXPLORER CAPTURE'),'context reuse never becomes domain observation coverage');
        if(topic.id==='weather'&&(width===1440||width===320)){
          await p.evaluate(`document.querySelector('.capability-preview-play').focus()`);await p.key('Enter','Enter',13);
          await p.wait(`(()=>{const video=document.querySelector('.capability-preview video');return video&&video.readyState>=2&&!video.paused;})()`,'native requested tour decodes and plays');
          if(process.env.KFM_WORKSPACE_SCREENSHOTS){const capture=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-weather-${width}x${height}.png`),Buffer.from(capture.data,'base64'));}
          await p.key('Enter','Enter',13);
          await p.wait(`document.querySelector('.capability-preview video')?.paused===true`,'native Pause tour stops the decoder');
        }
        if(previews.length>1){await p.evaluate(`document.querySelector('.welcome-dialog .topic-options button:nth-child(2)').focus()`);await p.key('Enter','Enter',13);await p.wait(`document.querySelector('.welcome-dialog .capability-preview')?.dataset.demo===${JSON.stringify(previews[1].id)}`,'native choice changes only the selected capture');}
      }else{
        assert.equal(await p.evaluate(`!!document.querySelector('.welcome-dialog .capability-preview')`),false);
        assert.ok(detail.notes.includes(capabilityNote(topic.id)),'uncaptured domain discloses the missing verified animation');
      }
      assert.deepEqual(await p.evaluate(`({search:location.search,topic:document.querySelector('[aria-label="Layer topic"]').value})`),before,'preview choices do not navigate or activate source workspaces');
      await p.key('Escape','Escape',27);await returnStage(p);await p.wait(`!document.querySelector('.welcome-dialog')&&document.activeElement?.matches(${JSON.stringify(openingControl)})`,'Escape restores the actual opening control after every shared domain');
    }
    await revealControl(p,'.topic-preview-history');await p.evaluate(`document.querySelector('.topic-preview-history').focus()`);await p.key('Enter','Enter',13);
    await openStageNotes(p);
    await p.wait(`document.activeElement?.matches('.welcome-dialog-close')`,'history detail reopened');
    await p.evaluate(`document.querySelector('.welcome-dialog-body>.welcome-preview-action').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`document.querySelector('.living-welcome')?.dataset.fullscreen==='true'&&document.activeElement?.matches('.welcome-preview-expand')`,'explicit preview hands focus to Return');
    assert.equal(await p.evaluate(`document.querySelector('.domain-stage').dataset.topic`),'history');
    const expanded=await p.evaluate(`(()=>{const root=document.querySelector('.explorer-guide.living-welcome'),grid=root.querySelector('.discovery-field--grouped'),stage=root.querySelector('.domain-stage'),r=stage.getBoundingClientRect(),port=root.getBoundingClientRect();return{hidden:!grid.checkVisibility(),cards:[...grid.querySelectorAll('button')].filter(button=>button.getClientRects().length>0).length,top:r.top,bottom:r.bottom,portTop:port.top,portBottom:port.bottom};})()`);
    assert.equal(expanded.hidden,true,'expanded map removes the grouped category overlay');
    assert.equal(expanded.cards,0,'hidden category buttons have no visible or tabbable boxes');
    assert.ok(Math.abs(expanded.top-expanded.portTop)<1&&Math.abs(expanded.bottom-expanded.portBottom)<1,'expanded map fills the welcome viewport after opening from a scrolled category: '+JSON.stringify(expanded));
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){const capture=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`welcome-expanded-${width}x${height}.png`),Buffer.from(capture.data,'base64'));}
    const previewControls=await p.evaluate(`[...document.querySelectorAll('.welcome-preview-expand,.welcome-preview-pause')].map(button=>{const r=button.getBoundingClientRect();return{text:button.textContent,top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height,hit:button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};})`);
    assert.equal(previewControls.length,2);
    for(const box of previewControls)assert.ok(box.width>0&&box.height>=44&&box.top>=0&&box.bottom<=height&&box.left>=0&&box.right<=width&&box.hit,'Return and Pause keep 44px hit areas and stay visible and operable: '+JSON.stringify(box));
    await p.key('Tab','Tab',9);assert.equal(await p.evaluate(`document.activeElement.matches('.welcome-preview-pause')`),true,'native Tab reaches Pause');
    await p.key('Enter','Enter',13);await p.wait(`document.querySelector('.living-welcome').dataset.motion==='paused'`,'Pause stops the live map drift');
    await p.key('Enter','Enter',13);await p.wait(`document.querySelector('.living-welcome').dataset.motion==='playing'`,'Play resumes after explicit input');
    await p.evaluate(`document.querySelector('.welcome-preview-expand').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`document.querySelector('.living-welcome').dataset.fullscreen==='false'&&(document.querySelector('.living-welcome').dataset.carousel==='true'?document.querySelector('.living-welcome').dataset.active===document.querySelector('.living-welcome').dataset.centeredTopic:document.querySelector('.living-welcome').dataset.active===undefined)`,'Return clears the explicit preview pin');
    await checkLayout('returned categories');await openCategoryPreview(p,'evidence');
    await p.wait(`document.querySelector('.living-welcome').dataset.fullscreen==='true'`,'expanded preview reopens');
    await p.key('Escape','Escape',27);await p.wait(`document.querySelector('.living-welcome').dataset.fullscreen==='false'`,'Escape returns to categories without dismissing welcome');
    await p.evaluate(`document.querySelector('.welcome-skip').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.explorer-guide.living-welcome')&&document.activeElement?.matches('.guide-trigger')`,'current toolbar exit dismisses welcome and returns focus');
    await p.wait(`document.querySelector('.map-stage .maplibregl-ctrl-scale')?.checkVisibility({visibilityProperty:true})`,'ordinary map scale is created and visible after deferred Explorer startup');
    assert.equal(await p.evaluate(`window.__welcomeCreditFixture.node.isConnected`),false,'disposing the welcome map removes its relocated native attribution');
  });
}

// Real component geometry with isolated provider responses; no accepted data is
// inferred from this fixture. These checks deliberately do not inspect welcome
// topic counts, flame pixel colours, or CSS declaration text.
for (const [width, height] of [[1366, 900], [1024, 768], [911, 600], [390, 844]]) {
  test(`compact clock and attribution stay separate at ${width}x${height}`, { timeout: 60000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height, { attribution: 'Isolated control geometry fixture: source timing and rights remain unavailable.' });
    await p.open('/?motion=off', '1');
    await p.wait(`document.querySelector('.compact-time-clock-toggle') && document.querySelector('.map-information-home .maplibregl-ctrl-attrib-button')`, 'real time and attribution controls mounted in their final map homes');
    const rects = () => p.evaluate(`(() => {
      const rect = selector => { const r = document.querySelector(selector)?.getBoundingClientRect(); return r ? { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height } : null; };
      return { header:rect('.topbar'), clock:rect('.compact-time-clock-toggle'), info:rect('.maplibregl-ctrl-attrib-button'), row:rect('.compact-time-row'), settings:rect('.compact-time-popover'), sources:rect('.maplibregl-ctrl-attrib-inner'), scroll:document.querySelector('.map-stage').scrollTop, overflow:document.documentElement.scrollWidth > innerWidth };
    })()`);
    const initial = await rects();
    const clockAppearance = () => p.evaluate(`(() => {
      const button = document.querySelector('.compact-time-clock-toggle'), style = getComputedStyle(button), r = button.getBoundingClientRect();
      return { backgroundAlpha:style.backgroundColor.startsWith('rgba(') ? Number(style.backgroundColor.split(',').at(-1).replace(')','')) : 1,
        border:style.borderTopWidth, shadow:style.boxShadow,
        visible:style.visibility === 'visible' && Number(style.opacity) > .9,
        hit:button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),
        expanded:button.getAttribute('aria-expanded') };
    })()`);
    const idleClock = await clockAppearance();
    const clockPoint = { x:initial.clock.left+initial.clock.width/2, y:initial.clock.top+initial.clock.height/2 };
    await p.call('Input.dispatchMouseEvent', { type:'mouseMoved', ...clockPoint });
    const hoveredClock = await clockAppearance();
    assert.ok(hoveredClock.backgroundAlpha >= .9, 'hover retains an opaque clock surface above light basemaps');
    assert.equal(hoveredClock.border, idleClock.border, 'hover retains the clock border');
    assert.notEqual(hoveredClock.border, '0px');
    assert.equal(hoveredClock.shadow, idleClock.shadow, 'hover retains the clock shadow');
    assert.notEqual(hoveredClock.shadow, 'none');
    assert.ok(hoveredClock.visible && hoveredClock.hit, 'the hovered clock stays visible and hit-testable');
    assert.equal(hoveredClock.expanded, 'false', 'hover does not open or dismiss time controls');
    const clickClock = async () => {
      await p.call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...clockPoint });
      await p.call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...clockPoint });
    };
    await clickClock();
    await p.wait(`document.querySelector('.compact-time-clock-toggle')?.getAttribute('aria-expanded') === 'true' && document.querySelector('.compact-time-popover')`, 'ordinary mouse click opens the hovered clock');
    await pause(250);
    for (const selector of ['.compact-time-row', '.compact-time-popover header', '.topbar']) {
      const point = await p.evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await p.call('Input.dispatchMouseEvent', { type:'mouseMoved', ...point });
      assert.equal(await p.evaluate(`document.querySelector('.compact-time-clock-toggle').getAttribute('aria-expanded')`), 'true', 'moving onto and away from '+selector+' keeps time controls open');
    }
    await p.call('Input.dispatchMouseEvent', { type:'mouseMoved', ...clockPoint });
    assert.ok((await clockAppearance()).backgroundAlpha >= .9, 'the expanded clock also retains its hover surface');
    await clickClock();
    await p.wait(`document.querySelector('.compact-time-clock-toggle')?.getAttribute('aria-expanded') === 'false' && !document.querySelector('.compact-time-popover')`, 'the same hovered clock closes settings');
    await p.call('Input.dispatchMouseEvent', { type:'mouseMoved', x:width/2, y:80 });
    await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector('.compact-time-clock-toggle')?.getAttribute('aria-expanded') === 'true' && document.querySelector('.compact-time-popover')`, 'Enter opens settings');
    await pause(250);
    let g = await rects();
    assert.ok(g.settings.top >= g.header.bottom + 4, 'settings header clears the toolbar at short heights');
    assert.ok(g.settings.bottom <= g.row.top - 4, 'settings leave the same clock reachable');
    assert.ok(g.info.bottom <= g.row.top - .5 || g.info.top >= g.row.bottom + .5, 'information button does not occupy the time row');
    assert.ok(g.clock.width >= 44 && g.info.width >= 44, 'touch targets retain their size');
    assert.equal(g.overflow, false);
    await p.evaluate(`document.querySelector('.maplibregl-ctrl-attrib-button').focus()`);
    if (!await p.evaluate(`document.querySelector('.maplibregl-ctrl-attrib').classList.contains('maplibregl-compact-show')`)) await p.key('Enter', 'Enter', 13);
    await pause(100);
    g = await rects();
    assert.ok(g.sources.width > 0 && g.sources.left >= 0 && g.sources.right <= width + 1);
    assert.ok(g.sources.bottom <= g.row.top - 4, 'source information clears the displayed time');
    assert.ok(Math.abs(g.info.left - initial.info.left) < 1 && Math.abs(g.info.top - initial.info.top) < 1, 'source toggle does not move its indicator');
    assert.equal(g.scroll, 0, 'keyboard focus cannot scroll the map and displace controls');
    await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);
    await p.key('Escape', 'Escape', 27);
    await p.wait(`document.querySelector('.compact-time-clock-toggle')?.getAttribute('aria-expanded') === 'false' && !document.querySelector('.compact-time-popover')`, 'Escape closes settings');
    assert.equal(await p.evaluate(`document.activeElement === document.querySelector('.compact-time-clock-toggle')`), true);
    if (width < 600) {
      await p.key('Enter', 'Enter', 13);
      await p.wait(`document.querySelector('.compact-time-clock-toggle')?.getAttribute('aria-expanded') === 'true'`, 'reopen before touch close');
      await pause(250);
      const r = (await rects()).clock;
      await p.call('Emulation.setTouchEmulationEnabled', { enabled:true, maxTouchPoints:1 });
      await p.call('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x:r.left+r.width/2, y:r.top+r.height/2 }] });
      await p.call('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
      await p.wait(`document.querySelector('.compact-time-clock-toggle')?.getAttribute('aria-expanded') === 'false'`, 'touch closes from the same clock');
    }
  });
}


// First-paint acceptance: a pending restore must never reveal a chooser or map.
test('server markup and startup frames keep the map covered until the welcome decision', { timeout:60000 }, async t => {
  const html=await fetch(new URL('/?map=expert',origin)).then(response=>response.text());
  assert.match(html,/data-startup="pending"/);
  assert.match(html,/class="explorer-startup-cover"/);
  assert.doesNotMatch(html,/What would you like to explore\?|All questions &amp; tools/);
  const b=await browser(t),p=await pageSession(b,1280,800);
  await p.open('/',null,`
    window.__kfmStartupFrames=[];
    function sampleStartup(){
      const root=document.querySelector('.atlas-studio');
      if(root){
        const pending=root.dataset.startup==='pending',cover=document.querySelector('.explorer-startup-cover'),shell=document.querySelector('.explorer-shell');
        const welcome=!!document.querySelector('.living-welcome');
        // A frame can be sampled while the document is still parsing: the root and cover
        // exist but the shell does not yet. An unparsed shell shows no map, so it counts as hidden.
        window.__kfmStartupFrames.push({pending,welcome,shell:!!shell,covered:!!cover&&getComputedStyle(cover).visibility!=='hidden',mapHidden:!shell||getComputedStyle(shell).visibility==='hidden',retired:!!document.querySelector('.explorer-guide:not(.living-welcome)')});
        if(!pending&&welcome)return;
      }
      requestAnimationFrame(sampleStartup);
    }
    requestAnimationFrame(sampleStartup);
  `);
  await readyWelcome(p);
  const frames=await p.evaluate('window.__kfmStartupFrames');
  assert.ok(frames.length>0);
  assert.ok(frames.every(frame=>!frame.retired));
  assert.ok(frames.filter(frame=>frame.pending).every(frame=>frame.covered&&frame.mapHidden),JSON.stringify(frames));
  assert.ok(frames.some(frame=>frame.pending&&frame.shell),'at least one pending frame sees the parsed shell held hidden');
  assert.ok(frames.filter(frame=>!frame.pending).every(frame=>frame.welcome),'first resolved frame shows the graphical welcome');
});

for(const [width,height] of [[1280,800],[768,900],[390,844],[320,740],[568,320]]){
 test('responsive map tips and Chat handoff at '+width+'x'+height,{timeout:60000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,height);
  await p.open('/');await readyWelcome(p);
  await revealControl(p,'.welcome-toolbar > .welcome-primary');
  await p.evaluate(`document.querySelector('.welcome-toolbar > .welcome-primary').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`!document.querySelector('.living-welcome')&&!document.querySelector('header.topbar').inert`, 'Explore freely releases the real map header');
  const geometry=await p.evaluate(`(()=>{
    const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height};};
    const header=document.querySelector('.topbar'),tips=header.querySelector(':scope>.map-start'),find=header.querySelector('.welcome-header-find'),chat=header.querySelector('.qwen-header-entry'),map=header.querySelector('.map-chrome-dock');
    return {header:rect(header),tips:rect(tips),chat:rect(chat),map:rect(map),chatClipped:chat.scrollWidth>chat.clientWidth+1,overflow:document.documentElement.scrollWidth>innerWidth,find:rect(find),controls:[...tips.querySelectorAll('button,a')].map(rect),duplicates:document.querySelectorAll('.map-start').length};
  })()`);
  if(width>700){
    if(height>480)assert.ok(geometry.tips.width>=geometry.header.width-34,'tips stretch across the header');
    else assert.ok(geometry.header.height<=54&&geometry.tips.width>200,'short landscape keeps a full reading area without taking map height');
  }else if(height>480){
    assert.ok(geometry.header.height<=158&&geometry.find.width>=width-20&&geometry.find.height>=44,'an empty map on a phone gives the search box its own row above the starting maps');
  }else{assert.equal(geometry.tips.height,0,'a phone on its side keeps its height for the map');assert.ok(geometry.header.height<=54,'compact header preserves map height');}
  assert.equal(geometry.duplicates,1);assert.equal(geometry.overflow,false);assert.equal(geometry.chatClipped,false);
  assert.ok(geometry.chat.right<=geometry.map.left+.5,'Chat and map controls do not overlap');
  if(geometry.tips.height)for(const box of geometry.controls)assert.ok(box.width>=44&&box.height>=44);
  await p.evaluate(`document.querySelector('.qwen-header-entry').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`!document.querySelector('.living-welcome')&&document.querySelector('.qwen-map-launch')===null&&document.querySelector('#qwen-map-panel')?.hidden===false&&document.activeElement?.tagName==='TEXTAREA'`,'Chat replaces welcome and focuses composer');
  // Reopening Chat after discovery must select Ask, retaining the visitor's
  // draft instead of silently reopening Find. Exercise the real keyboard path.
  await p.evaluate(`document.querySelector('#qwen-map-panel [aria-label="Composer mode"] button').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('#qwen-map-panel textarea')?.placeholder==='Find a county, city or layer…'`,'Find mode selected');
  await p.evaluate(`document.querySelector('#qwen-map-panel textarea').focus()`);
  await p.call('Input.insertText',{text:'Ellsworth county'});
  await p.key('Escape','Escape',27);
  await p.wait(`document.querySelector('#qwen-map-panel')?.hidden&&document.activeElement===document.querySelector('.qwen-header-entry')`,'close returns focus to the same Chat button');
  await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('#qwen-map-panel')?.hidden===false&&document.activeElement?.tagName==='TEXTAREA'&&[...document.querySelectorAll('#qwen-map-panel [aria-label="Composer mode"] button')].some(button=>button.textContent==='Ask'&&button.getAttribute('aria-pressed')==='true')`,'Chat reopens Ask after Find');
  assert.equal(await p.evaluate(`document.querySelector('#qwen-map-panel textarea').value`),'Ellsworth county','changing entry mode retains the unsent draft');
  await p.key('Escape','Escape',27);
  await p.wait(`document.querySelector('#qwen-map-panel')?.hidden&&document.activeElement===document.querySelector('.qwen-header-entry')`,'reopened Chat returns focus to its header trigger');
 });
}

// Persistence acceptance uses a disposable browser profile and the real hydrated
// workspace. All provider/AI APIs are isolated by pageSession; no release occurs.
for (const [width, height] of [[1280, 800], [390, 844], [568, 320]]) {
  test(`draft workspaces preserve independent investigations at ${width}x${height}`, { timeout: 120000 }, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    await p.open('/?motion=off', '1');
    await p.wait(`!document.querySelector('.explorer-guide')`, 'saved preference permits map access');
    const button = async (title, scope) => {
      const selector = JSON.stringify(scope), name = JSON.stringify(title);
      await p.evaluate(`(() => {
        const node = [...document.querySelectorAll(${selector} + ' button')].find(node => node.textContent.trim() === ${name});
        if (!node) throw new Error('Missing workspace control: ' + ${name});
        node.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'}); node.focus();
      })()`);
      await p.key('Enter', 'Enter', 13);
      if (title === 'Return to map') await p.wait(`!document.querySelector('.primary-workspace-surface')&&document.querySelector('#map-canvas')?.contains(document.activeElement)`, 'map return focus completes before the next menu action');
    };
    const openMore = async () => {
      if (!await p.evaluate(`document.querySelector('.header-overflow-menu').open`)) {
        await p.evaluate(`document.querySelector('summary[aria-label="More site actions"]').focus()`);
        await p.key('Enter', 'Enter', 13);
      }
      await p.wait(`document.querySelector('.header-overflow-menu').open`, 'More menu open');
    };
    const openFromMap = async mode => {
      await openMore();
      await button(mode, '.header-overflow-workspaces');
      await p.wait(`document.querySelector('.primary-workspace-surface')?.dataset.workspace === ${JSON.stringify(mode.toLowerCase())}`, mode + ' mounted');
      if (mode === 'Reports') await editReport();
    };
    const switchTo = async mode => {
      await button(mode, '[aria-label="Report and story workspaces"]');
      await p.wait(`document.querySelector('.primary-workspace-surface')?.dataset.workspace === ${JSON.stringify(mode.toLowerCase())}`, mode + ' mounted');
      if (mode === 'Reports') await editReport();
    };
    const editReport = async () => {
      await button('Edit report', '.report-view-switch');
      await p.wait(`document.querySelector('.primary-workspace-surface')?.dataset.reportView === 'edit' && !!document.querySelector('.report-title-field input')`, 'the visible Edit report control opens editable fields');
    };
    const fill = async (selector, value) => {
      await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await p.key('a', 'KeyA', 65, 2); await p.key('Backspace', 'Backspace', 8);
      await p.call('Input.insertText', { text: value });
      await p.wait(`document.querySelector(${JSON.stringify(selector)})?.value === ${JSON.stringify(value)}`, 'edited title rendered');
    };
    const stored = mode => p.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify('kfm-' + mode + '-draft-v2')}))`);
    const capture = async name => {
      if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return;
      await p.evaluate(`document.querySelector('#primary-workspace-title')?.scrollIntoView({block:'start',behavior:'instant'})`);
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const shot = await p.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `${width}x${height}-${name}.png`), Buffer.from(shot.data, 'base64'));
    };
    const nav = '[aria-label="Report and story workspaces"]';
    await openFromMap('Reports');
    await fill('.report-title-field input', 'QA report kept separate');
    // Leave through the actual navigation immediately after the edit, without
    // awaiting the 300 ms debounce. The unmount path must preserve the report.
    await switchTo('Stories');
    const report = await stored('report');
    assert.equal(report.title, 'QA report kept separate');
    assert.equal(await p.evaluate(`document.querySelectorAll('.story-scene-list .scene-select').length`), 1, 'new story contains one captured map scene');
    await p.evaluate(`document.querySelector('.story-draft-fields textarea').focus()`);
    await p.key('a', 'KeyA', 65, 2);
    await p.call('Input.insertText', { text: 'q'.repeat(25000) });
    await p.wait(`document.querySelector('.story-draft-fields textarea').value.length === 24000`, 'pasted question stops at the reopen limit');
    await fill('.story-draft-fields input', 'QA story kept separate');
    await switchTo('Reports');
    const story = await stored('story');
    assert.equal(story.title, 'QA story kept separate');
    assert.equal(story.researchQuestion.length, 24000);
    assert.deepEqual(story.scenes[0].snapshot, story.baseSnapshot);
    assert.deepEqual(story.scenes[0].evidenceRefs, story.baseSnapshot.evidenceRefs);
    assert.equal(await p.evaluate(`document.querySelector('.report-title-field input').value`), report.title);
    assert.equal(await p.evaluate(`document.querySelector('.snapshot-context time').dateTime`), report.snapshot.createdAt);
    await fill('.report-title-field input', 'QA latest report before exit');
    await button('Return to map', nav);
    await p.wait(`!document.querySelector('.primary-workspace-surface')`, 'map restored');
    assert.equal((await stored('report')).title, 'QA latest report before exit');
    await openFromMap('Stories');
    assert.equal(await p.evaluate(`document.querySelector('.story-draft-fields input').value`), story.title);
    assert.equal(await p.evaluate(`document.querySelector('.story-draft-fields textarea').value`), story.researchQuestion, 'long question survives reopening');
    assert.equal((await stored('story')).baseSnapshot.id, story.baseSnapshot.id);
    await capture('restored-story');
    await button('Return to map', nav);
    const previousDocument = await p.evaluate('performance.timeOrigin');
    await p.call('Page.reload');
    // The old document and SSR markup both contain the map dock; history.state
    // survives reload. Wait for a new document and the real React startup
    // decision before sending keyboard input to hydrated event handlers.
    await p.wait(`performance.timeOrigin !== ${previousDocument} && document.querySelector('.atlas-studio')?.dataset.startup === 'ready' && history.state?.kfmExplorerView && !document.querySelector('.explorer-guide')`, 'new document finished startup after reload');
    try { await openFromMap('Reports'); }
    catch (error) { await capture('reload-failure'); throw error; }
    assert.equal(await p.evaluate(`document.querySelector('.report-title-field input').value`), 'QA latest report before exit');
    assert.equal((await stored('report')).snapshot.id, report.snapshot.id);
    await switchTo('Stories');
    assert.equal(await p.evaluate(`document.querySelector('.story-draft-fields input').value`), story.title);
    await switchTo('Reports');
    await button('Return to map', nav);
    // Deny only draft writes on this disposable page. Unrelated preferences and
    // existing stored drafts are untouched, and Retry must save the same text.
    await p.evaluate(`(() => {
      const original = Storage.prototype.setItem;
      window.__denyDraftWrites = true;
      Storage.prototype.setItem = function(key, value) {
        if (window.__denyDraftWrites && ['kfm-report-draft-v2','kfm-story-draft-v2'].includes(key)) throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    })()`);
    await openMore();
    await p.evaluate(`document.querySelector('.new-from-map-action').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector('#map-context-card')&&document.activeElement?.matches('[aria-label="Close map context composer"]')`, 'explicit composition opened and its initial focus handoff completed');
    await p.evaluate(`document.querySelector('.map-context-actions button').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector('.primary-workspace-surface')?.dataset.workspace === 'reports'`, 'fresh report mounted');
    await editReport();
    const freshCapture = await p.evaluate(`document.querySelector('.snapshot-context time').dateTime`);
    assert.notEqual(freshCapture, report.snapshot.createdAt, 'explicit composition created a fresh snapshot');
    await fill('.report-title-field input', 'QA recoverable quota edit');
    await p.wait(`document.querySelector('.draft-state').textContent.includes('Browser storage unavailable')`, 'storage denial is visible');
    assert.equal(await p.evaluate(`getComputedStyle(document.querySelector('.draft-state small')).display !== 'none'`), true, 'save failure remains visible on small screens');
    assert.equal((await stored('report')).title, 'QA latest report before exit');
    await openFromMap('Reports');
    assert.equal(await p.evaluate(`document.querySelector('.report-title-field input').value`), 'QA recoverable quota edit');
    assert.equal(await p.evaluate(`document.querySelector('.snapshot-context time').dateTime`), freshCapture, 'same-mode header action keeps the active unsaved snapshot');
    await capture('storage-recovery');
    await p.evaluate(`window.__denyDraftWrites = false`);
    await button('Retry saving', '.draft-state');
    await p.wait(`document.querySelector('.draft-state').textContent.includes('Saved on this device')`, 'retry saved editable draft');
    assert.equal((await stored('report')).title, 'QA recoverable quota edit');
    assert.equal((await stored('story')).title, story.title, 'saving the report never replaces the story');
    assert.match(await p.evaluate(`document.querySelector('.draft-state').textContent`), /DRAFT · NOT PUBLISHED/);
    assert.ok(await p.evaluate(`document.documentElement.scrollWidth <= innerWidth + 1`), 'workspace has no document horizontal overflow');
  });
}


for (const outcome of ['slow', 'failed']) {
  test(`Reports and Stories load on demand with a ${outcome} download`, { timeout: 45000 }, async t => {
    const response = await fetch(new URL('/?map=expert', origin));
    assert.equal(response.status, 200);
    const html = await response.text();
    const modules = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)];
    let path;
    for (const [, name] of modules) {
      const code = await readFile('dist/client' + name, 'utf8');
      const match = /import\(`\.\/(report-story-workspaces-[^`]+\.js)`\)/.exec(code);
      if (match) { path = '/assets/' + match[1]; break; }
    }
    assert.ok(path, 'find the workspace import in Explorer startup');
    assert.ok(!modules.some(([, name]) => name === path), 'the editor is not a startup modulepreload');

    const b = await browser(t, 'default');
    let requests = 0;
    let handlePause;
    const waiting = new Promise(resolve => { handlePause = resolve; });
    const p = await pageSession(b, outcome === 'slow' ? 1440 : 390, outcome === 'slow' ? 900 : 844, {
      setup: call => call('Fetch.enable', { patterns: [{ urlPattern: origin.origin + '/api/*' }, { urlPattern: origin.origin + path }] }),
      intercept: async ({ requestId, request }, call) => {
        if (new URL(request.url).pathname !== path) return false;
        requests++;
        if (outcome === 'failed') await call('Fetch.fulfillRequest', { requestId, responseCode: 503 });
        else handlePause(requestId);
        return true;
      },
    });
    await p.open('/', '1');
    assert.equal(requests, 0, 'opening the map does not fetch either workspace editor');
    const more = '.header-overflow-menu > summary';
    const workspace = '.primary-workspace-surface';
    const heading = '#primary-workspace-title';
    const mapOwnsFocus = "document.activeElement?.closest('#map-canvas')";
    const enter = async expression => {
      await p.evaluate(expression);
      await p.key('Enter', 'Enter', 13);
    };
    const open = async name => {
      await enter(`document.querySelector('${more}').focus()`);
      await enter(`[...document.querySelectorAll('.header-overflow-workspaces button')].find(node => node.textContent === ${JSON.stringify(name)}).focus()`);
    };
    await open('Reports');

    if (outcome === 'failed') {
      await p.wait(`document.querySelector('${workspace} [role=alert]')?.textContent === 'The workspace could not load.'`, 'failed editor download leaves a visible recovery view');
      await p.key('Tab', 'Tab', 9);
      assert.equal(await p.evaluate("document.activeElement?.textContent"), 'Return to map');
      await p.key('Enter', 'Enter', 13);
      await p.wait(`!document.querySelector('${workspace}') && ${mapOwnsFocus}`, 'keyboard recovery returns to the map');
      assert.ok(requests > 0, 'the test intercepted the requested workspace');
      return;
    }
    await p.wait(`document.activeElement?.matches('${heading}') && document.querySelector('${workspace} [role=status]')?.textContent.includes('Loading the report workspace')`, 'the pending workspace has a focused heading');
    const requestId = await waiting;
    await p.key('Escape', 'Escape', 27);
    await p.wait(`!document.querySelector('${workspace}') && ${mapOwnsFocus}`, 'Escape cancels entry during download');
    await open('Stories');
    await p.wait(`document.querySelector('${workspace} [role=status]')?.textContent.includes('Loading the story workspace')`, 'the new entry shares the pending download');
    await p.evaluate(`document.querySelector('${more}').focus()`);
    await p.call('Fetch.continueRequest', { requestId });
    await p.wait(`document.querySelector('${heading}')?.textContent === 'Guided story builder'`, 'only the current workspace opens after download');
    assert.equal(await p.evaluate(`document.activeElement?.matches('${more}')`), true, 'the completed download respects focus moved to the header');
    await enter(`document.querySelector('${workspace} .return-map').focus()`);
    await p.wait(`!document.querySelector('${workspace}')`, 'the loaded workspace returns to the map');
    await open('Reports');
    await p.wait(`document.activeElement?.textContent === 'Evidence report builder'`, 'the cached editor focuses normally on reentry');
    assert.equal(requests, 1, 'both workspaces share the same download');
  });
}

test('knowledge recovery distinguishes real HTTP failures and preserves a report draft', { timeout: 90000 }, async t => {
  const b = await browser(t);
  const route = '/api/governed/v1/knowledge', record = '?id=qa-record';
  const emptyRelease = new Map([[record, 'RECORD_NOT_FOUND']]);
  const requests = new Map(), responses = [];
  b.listeners.add(message => {
    if (message.method !== 'Network.responseReceived') return;
    const { requestId, response } = message.params, url = new URL(response.url);
    if (url.origin === origin.origin && url.pathname === route) responses.push({ requestId, query: url.search, response });
  });
  const p = await pageSession(b, 1280, 800, {
    async intercept({ requestId, request }, call) {
      const url = new URL(request.url);
      if (url.origin !== origin.origin || url.pathname !== route) return false;
      const attempt = (requests.get(url.search) ?? 0) + 1;
      requests.set(url.search, attempt);
      // The first reads go to the production build's actual HTTP handler.
      // On retry, model a restored store whose intentional abstention has no records.
      if (attempt === 2 && emptyRelease.has(url.search)) {
        const body = { envelope: { outcome: 'ABSTAIN', reason_code: emptyRelease.get(url.search) } };
        await call('Fetch.fulfillRequest', {
          requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from(JSON.stringify(body)).toString('base64'),
        });
      } else await call('Fetch.continueRequest', { requestId });
      return true;
    },
  });
  const press = async expression => {
    await p.evaluate(`(${expression}).focus()`);
    await p.key('Enter', 'Enter', 13);
  };
  const expectText = text => p.wait(`document.querySelector('main [aria-live="polite"]')?.textContent.includes(${JSON.stringify(text)})`, text);
  const button = title => `[...document.querySelectorAll('main button')].find(button => button.textContent.trim() === ${JSON.stringify(title)})`;
  const savedReport = `localStorage.getItem('kfm-report-draft-v2')`;
  const navigate = path => p.call('Page.navigate', { url: new URL(path, origin).href });
  const correlations = new Set();
  const expectHttp = async (query, statuses, outcome, reason) => {
    const seen = responses.filter(row => row.query === query);
    assert.deepEqual(seen.map(row => row.response.status), statuses);
    const { requestId, response } = seen[0];
    const correlation = Object.entries(response.headers).find(([name]) => name.toLowerCase() === 'x-kfm-correlation-id')?.[1];
    assert.match(correlation ?? '', /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
    correlations.add(correlation);
    const payload = await p.call('Network.getResponseBody', { requestId });
    const { envelope, data } = JSON.parse(payload.base64Encoded ? Buffer.from(payload.body, 'base64').toString() : payload.body);
    assert.equal(envelope.outcome, outcome);
    assert.equal(envelope.reason_code, reason);
    assert.equal(data, undefined);
  };
  await p.open('/?motion=off', '1');
  await press(`document.querySelector('summary[aria-label="More site actions"]')`);
  await p.wait(`document.querySelector('.header-overflow-menu').open`, 'More menu open');
  await press(`[...document.querySelectorAll('.header-overflow-workspaces button')].find(button => button.textContent.trim() === 'Reports')`);
  await p.wait(`document.querySelector('.primary-workspace-surface')?.dataset.workspace === 'reports'`, 'report workspace opened');
  await press(`[...document.querySelectorAll('.report-view-switch button')].find(button => button.textContent.trim() === 'Edit report')`);
  await p.wait(`!!document.querySelector('.report-title-field input')`, 'report title can be edited');
  await p.evaluate(`document.querySelector('.report-title-field input').focus()`);
  await p.key('a', 'KeyA', 65, 2);
  await p.call('Input.insertText', { text: 'QA draft carried through recovery' });
  await p.wait(`JSON.parse(${savedReport})?.title === 'QA draft carried through recovery'`, 'edited report saved');
  const draft = await p.evaluate(savedReport);

  // The search is drawn on the server, so it works while the reviewed records do not.
  await navigate('/knowledge?term=Sedgwick');
  await p.wait(`document.querySelector('#knowledge-term')?.value === 'Sedgwick' && document.querySelector('main section[aria-label="Best match"] h2')?.textContent === 'Sedgwick County'`, 'the county itself comes first');

  await navigate('/knowledge/record' + record);
  await p.wait(`!!(${button('Retry record')})`, 'real record outage is visible');
  await press(button('Retry record'));
  await expectText('No released record matches this identifier.');
  assert.equal(await p.evaluate(`document.activeElement === document.querySelector('[aria-label="Reviewed record status"]')`), true, 'record retry keeps focus on its updated results');
  await expectHttp(record, [503, 200], 'ERROR', 'STORAGE_UNAVAILABLE');

  await navigate('/knowledge/record?id=');
  await expectText('The record identifier is invalid.');
  assert.equal(await p.evaluate(`!!(${button('Retry record')})`), false);
  await expectHttp('?id=', [400], 'ABSTAIN', 'INVALID_QUERY');
  assert.equal(await p.evaluate(savedReport), draft, 'the complete saved report is identical after recovery');
  assert.equal(correlations.size, 2);
});

for(const area of ['places','chat','tools','time','evidence']){
 test(`responsive work area continuity for ${area}`,{timeout:120000},async t=>{
  const b=await browser(t),p=await pageSession(b,1280,900);
  const enter=async selector=>{await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);};
  await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
  // Keep a real competing surface open on desktop. Narrowing must retain the
  // actively edited surface, not install two competing compact focus owners.
  await enter('.qwen-header-entry');await p.wait(`document.activeElement===document.querySelector('#qwen-map-panel textarea')`,'chat entry focus completes');
  let selector='#qwen-map-panel textarea',owner='chat';
  if(area==='places'){
   await p.evaluate(`[...document.querySelectorAll('.map-dock-actions button')].find(node=>node.querySelector('strong')?.textContent==='Places').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('.layer-panel').contains(document.activeElement)`,'Places entry focus completes');selector='[aria-label="Save a place"] input';owner='left';
  }else if(area==='tools'){
   await p.evaluate(`document.querySelector('#map-canvas').focus()`);await p.key('r','KeyR',82);
   await p.wait(`document.querySelector('#map-utility-panel').contains(document.activeElement)`,'tools entry focus completes');selector='[aria-label="Save a workspace"] input';owner='tools';
  }else if(area==='time'){
   await p.evaluate(`[...document.querySelectorAll('.map-dock-actions button')].find(node=>node.querySelector('strong')?.textContent==='Time').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('#compact-time-settings')`,'time settings open');selector='[aria-label="Exact map date"]';owner='time';
  }else if(area==='evidence'){
   await p.evaluate(`[...document.querySelectorAll('#qwen-map-panel [aria-label="Map inspection views"] button')].find(node=>node.textContent==='Evidence').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('.evidence-drawer').contains(document.activeElement)`,'evidence entry focus completes');selector='.evidence-drawer [aria-label="Map inspection views"] [aria-pressed="true"]';owner='evidence';
  }
  const text=['places','chat','tools'].includes(area),value=`Pending ${area} investigation`;
  await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  if(text){await p.key('a','KeyA',65,2);await p.key('Backspace','Backspace',8);await p.call('Input.insertText',{text:value});await p.wait(`document.querySelector(${JSON.stringify(selector)}).value===${JSON.stringify(value)}`,'draft renders');await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).setSelectionRange(3,8)`);}
  const initial=await p.evaluate(`(() => {window.__retainedResizeControl=document.querySelector(${JSON.stringify(selector)});const el=window.__retainedResizeControl;return {value:el.value??null,scroll:document.documentElement.scrollTop};})()`);
  for(const [width,height] of [[1101,900],[1100,900],[768,1024],[390,844],[320,640],[844,390],[1280,900]]){
   await p.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
   // Let the responsive surface transitions finish before checking geometry or
   // capturing a frame; a closed sheet can still be animating between axes.
   await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
   await p.evaluate(`Promise.all([...document.querySelectorAll('.layer-panel,.evidence-drawer,#map-utility-panel,#qwen-map-panel')].flatMap(node=>node.getAnimations()).map(animation=>animation.finished.catch(()=>{})))`);
   await p.wait(`(() => {const el=window.__retainedResizeControl,r=el?.getBoundingClientRect();return el?.isConnected&&document.activeElement===el&&r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`,`${area} retains visible focus at ${width}x${height}`);
   assert.equal(await p.evaluate('window.__retainedResizeControl.value??null'),initial.value);
   if(text)assert.deepEqual(await p.evaluate('[window.__retainedResizeControl.selectionStart,window.__retainedResizeControl.selectionEnd]'),[3,8]);
   assert.equal(await p.evaluate('document.documentElement.scrollTop'),initial.scroll,'panel reveal never scrolls the page');
   assert.ok(await p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'no horizontal document overflow');
   if(width<=1100){
    const open=await p.evaluate(`({left:document.querySelector('.layer-panel').getAttribute('aria-hidden')==='false',evidence:document.querySelector('.evidence-drawer').getAttribute('aria-hidden')==='false',chat:!document.querySelector('#qwen-map-panel').hidden,tools:document.querySelector('#map-utility-panel').dataset.open==='true',time:!!document.querySelector('#compact-time-settings')})`);
    assert.deepEqual(Object.keys(open).filter(key=>open[key]),[owner],'only the retained work area remains open');
    if(owner!=='left')assert.equal(await p.evaluate(`(() => {const el=document.querySelector('.layer-panel'),r=el.getBoundingClientRect(),style=getComputedStyle(el);return style.display==='none'||style.visibility==='hidden'||r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight;})()`),true,'dismissed Layers cannot paint over the retained work area; inert alone only suppresses hit-testing');
   }
   if(process.env.KFM_WORKSPACE_SCREENSHOTS&&[1100,320,844].includes(width)){
    await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
    const geometry=await p.evaluate(`(() => {const el=window.__retainedResizeControl;return {viewport:[innerWidth,innerHeight],field:el.getBoundingClientRect().toJSON(),active:document.activeElement===el,panels:[...document.querySelectorAll('.layer-panel,.evidence-drawer,#map-utility-panel,#qwen-map-panel')].map(node=>({id:node.id,class:node.className,hidden:node.getAttribute('aria-hidden'),open:node.dataset.open,rect:node.getBoundingClientRect().toJSON(),transform:getComputedStyle(node).transform}))};})()`);
    await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`resize-${area}-${width}x${height}.json`),JSON.stringify(geometry,null,2));
    const shot=await p.call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width,height,scale:1},captureBeyondViewport:false});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`resize-${area}-${width}x${height}.png`),Buffer.from(shot.data,'base64'));
   }
  }
  assert.equal(await p.evaluate(`document.querySelector('.topbar').inert`),false,'expanding releases modal background holds');
  if(area==='evidence'){
   await p.evaluate(`window.__hiddenResizeControl=document.querySelector('.evidence-drawer [aria-label="Close Evidence Drawer"]');window.__hiddenResizeControl.focus()`);
   await p.call('Emulation.setDeviceMetricsOverride',{width:1100,height:900,deviceScaleFactor:1,mobile:false});
   await p.wait(`document.querySelector('.evidence-drawer').getAttribute('aria-hidden')==='false'&&document.querySelector('.evidence-drawer').contains(document.activeElement)&&document.activeElement!==window.__hiddenResizeControl&&document.activeElement.getClientRects().length>0`,'a control hidden by compact styling gets a visible fallback in the same inspector');
  }
 });
}

test('responsive layer sheet retains map focus and a foreground share keeps its link',{timeout:120000},async t=>{
 const b=await browser(t),p=await pageSession(b,1280,900);
 const enter=async selector=>{await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);};
 await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
 await p.evaluate(`[...document.querySelectorAll('.map-dock-actions button')].find(node=>node.querySelector('strong')?.textContent==='Layers').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('.layer-panel').contains(document.activeElement)`,'Layers entry focus completes');
 // The map passes the focus on to its own canvas, which arrives after the page. Before that the focus stays on the page's
 // map element, and handing that element back as the result failed with "Object reference chain is too long".
 await p.wait(`!!document.querySelector('#map-canvas .maplibregl-canvas')`,'the map canvas arrives');
 await p.evaluate(`document.querySelector('#map-canvas').focus();window.__mapResizeFocus=document.activeElement;true`);
 await p.call('Emulation.setDeviceMetricsOverride',{width:768,height:1024,deviceScaleFactor:1,mobile:false});
 await p.wait(`document.querySelector('.layer-panel').getAttribute('aria-modal')==='false'`,'Layers remains nonmodal');
 assert.equal(await p.evaluate(`document.activeElement===window.__mapResizeFocus&&document.querySelector('#map-canvas').contains(document.activeElement)`),true);assert.equal(await p.evaluate(`document.querySelector('.topbar').inert`),false);
 await p.key('Escape','Escape',27);await p.wait(`document.querySelector('.layer-panel').getAttribute('aria-hidden')==='true'`,'Escape still closes Layers');
 // Closing Layers returns focus on a later timer task (about 100 ms on a busy page). A timer queued
 // now runs after it, so the return finishes at this width. Resizing first let it land on the Layers
 // button after More was focused, and Enter then reopened Layers instead of More.
 await p.evaluate(`new Promise(resolve=>setTimeout(resolve,0))`);
 await p.call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 await p.evaluate(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}})`);
 await enter('summary[aria-label="More site actions"]');await p.wait(`document.querySelector('.header-overflow-menu').open`,'More opens');await enter('.share-action');
 await p.wait(`document.querySelector('#map-share-dialog')?.open&&document.activeElement===document.querySelector('#map-share-dialog textarea')`,'share entry focus completes');
 const link=await p.evaluate(`document.querySelector('#map-share-dialog textarea').value`);
 for(const [width,height]of [[768,1024],[390,844],[844,390],[1280,900]]){
  await p.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
  await p.wait(`document.querySelector('#map-share-dialog')?.open&&document.activeElement===document.querySelector('#map-share-dialog textarea')`,'foreground share retains focus');
  assert.equal(await p.evaluate(`document.querySelector('#map-share-dialog textarea').value`),link);
 }
 await p.key('Escape','Escape',27);await p.wait(`!document.querySelector('#map-share-dialog')`,'share closes normally after resizing');
 await enter('summary[aria-label="More site actions"]');await p.wait(`document.querySelector('.header-overflow-menu').open`,'More reopens');
 await p.evaluate(`[...document.querySelectorAll('.header-overflow-workspaces button')].find(node=>node.textContent==='Reports').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('.report-view-switch')`,'report workspace opens');
 await p.wait(`document.activeElement?.id==='primary-workspace-title'`,'report entry focus completes');
 await p.evaluate(`[...document.querySelectorAll('.report-view-switch button')].find(node=>node.textContent==='Edit report').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('.report-title-field input')`,'report editor opens');
 await p.evaluate(`document.querySelector('.report-title-field input').focus()`);await p.key('a','KeyA',65,2);await p.call('Input.insertText',{text:'Report retained during resize'});
 await p.wait(`document.querySelector('.report-title-field input').value==='Report retained during resize'`,'report edit renders');await p.evaluate(`document.querySelector('.report-title-field input').setSelectionRange(3,8)`);
 for(const [width,height]of [[768,1024],[390,844],[844,390],[1280,900]]){
  await p.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
  await p.wait(`!!document.querySelector('[data-workspace="reports"]')&&document.activeElement===document.querySelector('.report-title-field input')`,'report retains foreground editing');
  assert.equal(await p.evaluate(`document.querySelector('.report-title-field input').value`),'Report retained during resize');
  assert.deepEqual(await p.evaluate(`[document.activeElement.selectionStart,document.activeElement.selectionEnd]`),[3,8]);
 }
});

async function pointAtTimeControl(p,selector,touch=false){
 const encoded=JSON.stringify(selector);
 await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
 await p.evaluate(`Promise.all([...document.querySelectorAll('.compact-time,.compact-time-row,.compact-time-popover')].flatMap(node=>node.getAnimations()).map(animation=>animation.finished.catch(()=>{})))`);
 await p.wait(`(() => {const el=document.querySelector(${encoded}),r=el?.getBoundingClientRect();return r&&r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`,'Time action is visible and hit-testable');
 const point=await p.evaluate(`(() => {const r=document.querySelector(${encoded}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 if(touch){await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 else{await p.call('Input.dispatchMouseEvent',{type:'mouseMoved',...point,button:'none',buttons:0});for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,...point,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});}
 // Check the settled click result, not the transient pointer-down dismissal.
 await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
}

for(const menu of ['map','more'])for(const [width,height]of [[390,844],[768,1024],[1280,900]]){
 test(`keyboard header ${menu} menu owns the foreground at ${width}px`,{timeout:120000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,height),panel=menu==='map'?'.map-dock-map-menu':'.header-overflow-menu',summary=panel+' > summary';
  const action=menu==='map'?width<=1100?panel+' [aria-controls="compact-time-settings"]':panel+' [aria-label="Style and basemap"]':panel+' .header-overflow-workspaces button';
  await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
  await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);await p.key('Enter','Enter',13);await p.wait(`!!document.querySelector('#compact-time-settings')`,'Time opens from its clock');
  const state=()=>p.evaluate(`({url:location.href,date:['Sweep year or earlier era','Sweep month','Sweep day'].map(label=>document.querySelector('[aria-label="'+label+'"]').value),scroll:document.documentElement.scrollTop})`),initial=await state();
  const enterMenu=async()=>{
   await p.evaluate(`document.querySelector(${JSON.stringify(summary)}).focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector(${JSON.stringify(panel)}).open&&!document.querySelector('#compact-time-settings')&&document.querySelector('.compact-time').dataset.expanded==='false'`,'the native header opening dismisses Time without pointer input');
   assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(summary)})`),true,'the menu summary keeps keyboard focus');
   await p.wait(`(() => {const el=document.querySelector(${JSON.stringify(action)}),r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`,'header action is visible and not covered by Time');
  };
  await enterMenu();assert.deepEqual(await state(),initial,'menu ownership never seeks, navigates or scrolls the page');
  await p.key('Tab','Tab',9);await p.wait(`document.querySelector(${JSON.stringify(panel)}).contains(document.activeElement)&&document.activeElement!==document.querySelector(${JSON.stringify(summary)})`,'Tab enters the opened menu');
  await p.wait(`(() => {const el=document.activeElement,r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`,'the keyboard destination is visible');
  if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width,height,scale:1},captureBeyondViewport:false});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`header-${menu}-${width}.png`),Buffer.from(shot.data,'base64'));}
  await p.key('Escape','Escape',27);await p.wait(`!document.querySelector(${JSON.stringify(panel)}).open&&document.activeElement===document.querySelector(${JSON.stringify(summary)})`,'Escape closes the menu and returns to its summary');
  assert.equal(await p.evaluate(`!!document.querySelector('#compact-time-settings')`),false,'closing a menu does not resurrect Time');
  await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);await p.key('Enter','Enter',13);await p.wait(`!!document.querySelector('#compact-time-settings')`,'Time can be reopened normally');
  assert.deepEqual(await state(),initial);
  const destination=menu==='map'&&width>1100?'.map-dock-actions [aria-controls="compact-time-settings"]':action;
  await enterMenu();await p.evaluate(`document.querySelector(${JSON.stringify(destination)}).focus()`);await p.key('Enter','Enter',13);
  await p.wait(`!document.querySelector(${JSON.stringify(panel)}).open`,'the chosen menu action closes its native menu');
  if(menu==='map'){
   await p.wait(`!!document.querySelector('#compact-time-settings')`,'the Time action survives the queued closed-menu toggle event');
   assert.deepEqual(await state(),initial);
  }else await p.wait(`!document.querySelector('#compact-time-settings')`,'returning to Map keeps Time dismissed');
 });
}

test('keyboard header opening also dismisses transport-only Time',{timeout:120000},async t=>{
 const b=await browser(t),p=await pageSession(b,390,844);
 await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
 await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);await p.key('Enter','Enter',13);await p.wait(`!!document.querySelector('#compact-time-settings')`,'Time opens');
 await p.evaluate(`document.querySelector('.compact-time-more').focus()`);await p.key('Enter','Enter',13);await p.wait(`!document.querySelector('#compact-time-settings')&&document.querySelector('.compact-time').dataset.expanded==='true'`,'transport-only mode is retained');
 await p.evaluate(`document.querySelector('.map-dock-map-menu > summary').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('.map-dock-map-menu').open&&document.querySelector('.compact-time').dataset.expanded==='false'`,'the header menu owns the whole time surface');
 assert.equal(await p.evaluate(`document.activeElement===document.querySelector('.map-dock-map-menu > summary')`),true);
});

test('local Time details do not trigger header-menu dismissal',{timeout:120000},async t=>{
 const b=await browser(t),p=await pageSession(b,390,844);
 await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
 await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);await p.key('Enter','Enter',13);await p.wait(`!!document.querySelector('#compact-time-settings')`,'Time opens');
 const summary='.compact-time-source-details > summary';
 await p.evaluate(`document.querySelector(${JSON.stringify(summary)}).focus()`);await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('.compact-time-source-details').open&&!!document.querySelector('#compact-time-settings')`,'local source-clock details stay within Time');
 await p.key('Enter','Enter',13);await p.wait(`!document.querySelector('.compact-time-source-details').open&&!!document.querySelector('#compact-time-settings')`,'closing local details also keeps Time open');
});

for(const width of [1280,1101]){
 test(`Time pointer toggle matches keyboard behavior at ${width}px`,{timeout:120000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,900),trigger='.map-dock-actions [aria-controls="compact-time-settings"]';
  await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
  const initialUrl=await p.evaluate('location.href');
  const opened=()=>p.wait(`!!document.querySelector('#compact-time-settings')&&document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-expanded')==='true'`,'Time opens once');
  const closed=()=>p.wait(`!document.querySelector('#compact-time-settings')&&document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-expanded')==='false'&&document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-pressed')==='false'`,'Time closes after the complete activation');
  await pointAtTimeControl(p,trigger+' strong');await opened();
  const date=await p.evaluate(`document.querySelector('[aria-label="Exact map date"]').value`);
  await pointAtTimeControl(p,trigger+' strong');await closed();
  assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(trigger)})`),true,'the clicked header trigger retains focus');
  if(process.env.KFM_WORKSPACE_SCREENSHOTS){await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`time-toggle-closed-${width}.png`),Buffer.from(shot.data,'base64'));}
  await p.key('Enter','Enter',13);await opened();await p.key(' ','Space',32);await closed();
  // Clock entry deliberately keeps the transport available when settings close.
  await pointAtTimeControl(p,'.compact-time-clock-toggle');await opened();await pointAtTimeControl(p,trigger+' strong');await closed();
  assert.equal(await p.evaluate(`document.querySelector('.compact-time').dataset.expanded`),'true');
  assert.equal(await p.evaluate(`document.querySelector('#compact-time-transport').inert`),false);
  await pointAtTimeControl(p,'.compact-time-more');await opened();assert.equal(await p.evaluate(`document.querySelector('[aria-label="Exact map date"]').value`),date);
  await pointAtTimeControl(p,'.compact-time-more');await closed();
  await pointAtTimeControl(p,'.compact-time-clock-toggle');
  await p.wait(`document.querySelector('.compact-time').dataset.expanded==='false'`,'the clock still collapses the whole transport');
  await pointAtTimeControl(p,trigger+' strong');await opened();
  const outside={x:width-160,y:240};for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,...outside,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
  await closed();assert.equal(await p.evaluate(`document.querySelector('.compact-time').dataset.expanded`),'false','an unrelated map pointer still dismisses Time');
  assert.equal(await p.evaluate('location.href'),initialUrl,'toggle routing never seeks or navigates');
 });
}

for(const [width,height]of [[390,844],[768,1024]]){
 test(`Time touch and keyboard actions stay consistent from the Map menu at ${width}px`,{timeout:120000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,height),summary='.map-dock-map-menu > summary',trigger='.map-dock-menu-quick [aria-controls="compact-time-settings"]';
  await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
  await pointAtTimeControl(p,summary,true);await p.wait(`document.querySelector('.map-dock-map-menu').open`,'Map menu opens by touch');
  await pointAtTimeControl(p,trigger,true);await p.wait(`!!document.querySelector('#compact-time-settings')&&!document.querySelector('.map-dock-map-menu').open`,'touch selects Time and closes its menu');
  const date=await p.evaluate(`document.querySelector('[aria-label="Exact map date"]').value`);
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-expanded')`),'true');
  await pointAtTimeControl(p,summary,true);await p.wait(`document.querySelector('.map-dock-map-menu').open&&!document.querySelector('#compact-time-settings')`,'touching Map dismisses Time before opening its menu');
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(trigger)}).getAttribute('aria-expanded')`),'false');
  await pointAtTimeControl(p,trigger,true);await p.wait(`!!document.querySelector('#compact-time-settings')`,'Time reopens once');
  assert.equal(await p.evaluate(`document.querySelector('[aria-label="Exact map date"]').value`),date);
  await pointAtTimeControl(p,'.compact-time-clock-toggle',true);await p.wait(`!document.querySelector('#compact-time-settings')&&document.querySelector('.compact-time').dataset.expanded==='false'`,'the clock closes Time by touch');
  await p.evaluate(`document.querySelector(${JSON.stringify(summary)}).focus()`);await p.key('Enter','Enter',13);await p.wait(`document.querySelector('.map-dock-map-menu').open`,'Map menu opens with the keyboard');
  await p.evaluate(`document.querySelector(${JSON.stringify(trigger)}).focus()`);await p.key('Enter','Enter',13);await p.wait(`!!document.querySelector('#compact-time-settings')&&!document.querySelector('.map-dock-map-menu').open`,'keyboard selects the same Time window');
  assert.equal(await p.evaluate(`document.querySelector('[aria-label="Exact map date"]').value`),date);
  await p.evaluate(`document.querySelector('.compact-time-clock-toggle').focus()`);await p.key('Escape','Escape',27);await p.wait(`!document.querySelector('#compact-time-settings')&&document.activeElement?.getAttribute('aria-label')==='Open time sweep'`,'Escape returns to the visible clock');
 });
}

for(const [control,label,targetWidth] of [
 ['year','Sweep year or earlier era',390],['month','Sweep month',390],['day','Sweep day',390],
 ['previous','Previous sweep frame',760],['compare','Pin or compare dates',760],['scrubber','Scrub time sweep',760],
]){
 test(`responsive time control retains keyboard context for ${control}`,{timeout:120000},async t=>{
  const b=await browser(t),p=await pageSession(b,1280,900);
  await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
  await p.evaluate(`document.querySelector('[aria-label="Open time sweep"]').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('#compact-time-settings')`,'time settings open');
  const selector=`[aria-label=${JSON.stringify(label)}]`,datePart=['year','month','day'].includes(control),fallback=datePart?'.compact-time-date-mobile':'.compact-time-more';
  await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus();window.__originalTimeControl=document.activeElement;void 0`);
  await p.wait(`document.activeElement===document.querySelector(${JSON.stringify(selector)})&&document.activeElement.getClientRects().length>0`,'desktop control is focused');
  const initial=await p.evaluate(`({date:document.querySelector('[aria-label="Exact map date"]').value,url:location.href,scroll:document.documentElement.scrollTop})`);
  let narrowed=false;
  for(const [width,height]of [[1280,900],[targetWidth,targetWidth===760?900:844],[320,640],[844,390],[1280,900]]){
   await p.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
   if(width<=targetWidth)narrowed=true;
   const expected=datePart?width>420?selector:fallback:narrowed?fallback:selector;
   await p.wait(`(() => {const el=document.querySelector(${JSON.stringify(expected)}),r=el?.getBoundingClientRect();return document.activeElement===el&&r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`,`${control} keeps visible keyboard context at ${width}x${height}`);
   assert.deepEqual(await p.evaluate(`({date:document.querySelector('[aria-label="Exact map date"]').value,url:location.href,scroll:document.documentElement.scrollTop})`),initial,'layout changes never seek a date, navigate or scroll the page');
   assert.ok(await p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'no horizontal document overflow');
   if(process.env.KFM_WORKSPACE_SCREENSHOTS&&[1280,390,844].includes(width)){
    await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width,height,scale:1},captureBeyondViewport:false});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`time-${control}-${width}x${height}.png`),Buffer.from(shot.data,'base64'));
   }
  }
  if(datePart)assert.equal(await p.evaluate('document.activeElement===window.__originalTimeControl'),true,'expanding restores the original date part');
  await p.key('Escape','Escape',27);await p.wait(`document.activeElement?.getAttribute('aria-label')==='Open time sweep'&&!document.querySelector('#compact-time-settings')`,'Escape still closes the toolbar and returns to its clock');
 });
}

test('responsive time control respects an intentional move back to the map',{timeout:120000},async t=>{
 const b=await browser(t),p=await pageSession(b,1280,900);
 await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
 await p.evaluate(`document.querySelector('[aria-label="Open time sweep"]').focus()`);await p.key('Enter','Enter',13);await p.wait(`document.querySelector('#compact-time-settings')`,'time settings open');
 await p.evaluate(`document.querySelector('[aria-label="Sweep month"]').focus();document.querySelector('#map-canvas').focus();window.__intentionalTimeExit=document.activeElement;void 0`);
 await p.call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
 assert.equal(await p.evaluate('document.activeElement===window.__intentionalTimeExit'),true,'a former time control cannot reclaim map focus');
});

test('responsive time control follows its container without a window resize',{timeout:120000},async t=>{
 const b=await browser(t),p=await pageSession(b,1280,900);
 await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'map entry completes');
 await p.evaluate(`document.querySelector('[aria-label="Open time sweep"]').focus()`);await p.key('Enter','Enter',13);await p.wait(`document.querySelector('#compact-time-settings')`,'time settings open');
 await p.evaluate(`(() => {document.querySelector('[aria-label="Sweep month"]').focus();window.__timeWindowResizes=0;window.addEventListener('resize',()=>window.__timeWindowResizes++);const panel=document.querySelector('.timeline-panel');panel.style.right='auto';panel.style.width='400px';})()`);
 await p.wait(`document.activeElement===document.querySelector('.compact-time-date-mobile')`,'container query hands off to the compact date control');
 assert.equal(await p.evaluate('innerWidth'),1280);assert.equal(await p.evaluate('window.__timeWindowResizes'),0);
 await p.evaluate(`(() => {const panel=document.querySelector('.timeline-panel');panel.style.removeProperty('width');panel.style.removeProperty('right');})()`);
 await p.wait(`document.activeElement===document.querySelector('[aria-label="Sweep month"]')`,'expanding only the container restores Month');
 assert.equal(await p.evaluate('window.__timeWindowResizes'),0);
});

for(const [width,height] of [[1280,900],[390,844],[568,320]]){
 test(`Places preserve saved stops and recover removals at ${width}x${height}`,{timeout:180000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,height);
  const key='kfm-map-workspaces-v1',form='[aria-label="Save a place"]',list='.places-trail-section';
  const stored=()=>p.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(key)})||'[]')`);
  const enter=async selector=>{await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);};
  const openPlaces=async()=>{
   if(width===1280){await p.evaluate(`[...document.querySelectorAll('.map-dock-actions button')].find(node=>node.querySelector('strong')?.textContent==='Places').focus()`);await p.key('Enter','Enter',13);}
   else{await enter('.map-dock-map-menu > summary');await p.wait(`document.querySelector('.map-dock-map-menu').open`,'Map menu opens');await p.evaluate(`[...document.querySelectorAll('.map-dock-menu-quick button')].find(node=>node.textContent.startsWith('Places')).focus()`);await p.key('Enter','Enter',13);}
   await p.wait(`document.querySelector('.layer-panel')?.dataset.panelMode==='places'&&document.querySelector('.layer-panel').contains(document.activeElement)`,'Places and its entry focus are ready');
  };
  const fillName=async value=>{
   await p.evaluate(`document.querySelector(${JSON.stringify(form+' input')}).focus()`);await p.key('a','KeyA',65,2);await p.key('Backspace','Backspace',8);await p.call('Input.insertText',{text:value});
   await p.wait(`document.querySelector(${JSON.stringify(form+' input')}).value===${JSON.stringify(value)}`,'place name renders');
  };
  const waitCount=async count=>p.wait(`JSON.parse(localStorage.getItem(${JSON.stringify(key)})||'[]').length===${count}`,'saved place count '+count);
  const remove=async name=>enter(`${list} [aria-label=${JSON.stringify('Delete '+name)}]`);
  const undo=async name=>enter(`${form} + div [aria-label=${JSON.stringify('Undo removal of '+name)}]`);
  const capture=async label=>{
   if(!process.env.KFM_WORKSPACE_SCREENSHOTS)return;
   await p.evaluate(`document.querySelector(${JSON.stringify(form)}).scrollIntoView({block:'center',behavior:'instant'})`);
   await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`places-${width}x${height}-${label}.png`),Buffer.from(shot.data,'base64'));
  };
  await p.open('/?topic=all&motion=off','1');await p.wait(`!document.querySelector('.explorer-guide')`,'saved welcome preference permits the map');await openPlaces();
  for(let i=1;i<=12;i++){await fillName('QA '+String(i).padStart(2,'0'));await p.key('Enter','Enter',13);await waitCount(i);}
  const original=await stored();assert.equal(original[0].name,'QA 12');assert.equal(original.at(-1).name,'QA 01');
  await fillName('Pending investigation');await p.key('Enter','Enter',13);
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(form+' button[type="submit"]')}).disabled`),true);
  assert.deepEqual(await stored(),original,'full Places never discards the oldest stop');
  assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(form+' input')}).value`),'Pending investigation');
  assert.match(await p.evaluate(`document.querySelector(${JSON.stringify(form)}).textContent`),/12 of 12 places saved.*Remove a saved place/s);await capture('full');
  await remove('QA 06');await waitCount(11);
  await p.wait(`document.activeElement?.getAttribute('aria-label')==='Undo removal of QA 06'`,'removal moves owned focus to Undo');
  await undo('QA 06');await waitCount(12);
  await p.wait(`document.activeElement===document.querySelector(${JSON.stringify(form+' input')})`,'undo returns focus to the originating name input');
  assert.deepEqual(await stored(),original,'undo restores the exact record and order');
  await p.evaluate(`(() => {const original=Storage.prototype.setItem;window.__denyPlaceWrites=true;Storage.prototype.setItem=function(key,value){if(window.__denyPlaceWrites&&key==='kfm-map-workspaces-v1')throw new DOMException('Synthetic quota','QuotaExceededError');return original.call(this,key,value);};})()`);
  await remove('QA 01');assert.deepEqual(await stored(),original,'failed removal keeps every stored stop');
  await p.wait(`document.querySelector(${JSON.stringify(form)}).parentElement.textContent.includes('Places could not be updated')`,'persistent storage failure is visible');
  await p.evaluate('window.__denyPlaceWrites=false');await remove('QA 01');await waitCount(11);const withoutOldest=await stored();
  await p.evaluate('window.__denyPlaceWrites=true');await undo('QA 01');assert.deepEqual(await stored(),withoutOldest,'failed undo keeps the current list and its retry');await capture('undo-retry');
  await p.evaluate('window.__denyPlaceWrites=false');await undo('QA 01');await waitCount(12);assert.deepEqual(await stored(),original);
  await remove('QA 12');await waitCount(11);await fillName('Pending investigation');await p.key('Enter','Enter',13);await waitCount(12);
  const replacement=await stored();assert.equal(replacement[0].name,'Pending investigation');assert.equal(replacement.at(-1).name,'QA 01');assert.deepEqual(replacement.slice(1),original.slice(1));
  assert.equal(await p.evaluate(`document.querySelectorAll(${JSON.stringify(form+' + div button')}).length`),0,'successful addition ends the preceding undo');
  assert.ok(await p.evaluate(`[...document.querySelectorAll('.places-trail-section .place-stop-actions button')].every(node=>node.getBoundingClientRect().width>=44&&node.getBoundingClientRect().height>=44)`),'place actions have 44 px targets');
  assert.ok(await p.evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),'Places has no horizontal document overflow');
  const previous=await p.evaluate('performance.timeOrigin');await p.call('Page.reload');await p.wait(`performance.timeOrigin!==${previous}&&document.querySelector('.atlas-studio')?.dataset.startup==='ready'&&!document.querySelector('.explorer-guide')`,'new document restores the map');await openPlaces();assert.deepEqual(await stored(),replacement,'reload retains the deliberate replacement');
  if(width===1280){
   await enter('[aria-label="Close Explorer navigation"]');await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true'`,'Places closes before the utility opens');
   // Complete the close handoff and the tool's deferred entry before editing;
   // visible markup alone can precede either focus callback.
   await p.wait(`document.activeElement?.closest('.map-dock-actions')`,'Places close returns to its trigger');
   await p.evaluate(`document.querySelector('#map-canvas').focus()`);await p.key('r','KeyR',82);
   const workspace='[aria-label="Save a workspace"]';await p.wait(`document.querySelector(${JSON.stringify(workspace)})?.getClientRects().length>0`,'saved workspace controls are visible');
   await p.wait(`document.querySelector('#map-utility-panel').contains(document.activeElement)`,'utility entry focus completes before Places edits');
   assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(workspace+' button[type="submit"]')}).disabled`),true);
   await enter('.saved-workspace-list [aria-label="Delete Pending investigation"]');await waitCount(11);await p.wait(`document.activeElement?.getAttribute('aria-label')==='Undo removal of Pending investigation'`,'utility removal owns its undo focus');
   await enter(`${workspace} + div [aria-label="Undo removal of Pending investigation"]`);await waitCount(12);assert.deepEqual(await stored(),replacement);
   await p.wait(`document.activeElement===document.querySelector(${JSON.stringify(workspace+' input')})`,'utility undo returns to its own name field');
  }
 });
}

// Sharing remains usable without clipboard or history permissions. These are
// disposable pages; no link is sent and no real clipboard write is performed.
for (const [width,height] of [[1280,800],[390,844],[568,320]]) {
 test(`map sharing retains a recoverable redacted link at ${width}x${height}`,{timeout:90000},async t=>{
  const b=await browser(t),p=await pageSession(b,width,height);
  await p.open('/?topic=all&motion=off&privacy=location-camera-redacted&c=-97.12345,39.12345&aoi=-98,38,-97,39','1');
  await p.wait(`document.querySelector('.atlas-studio')?.dataset.startup==='ready'&&!document.querySelector('.explorer-guide')`,'map controls are ready');
  if(width===1280){
   await p.evaluate(`[...document.querySelectorAll('.map-dock-actions button')].find(node=>node.querySelector('strong')?.textContent==='Layers').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`,'background Layers is open');
   await p.wait(`document.querySelector('.layer-panel')?.contains(document.activeElement)`,'Layers entry focus settles before the next menu action');
  }
  await p.evaluate(`(() => {
   window.__denyShareCopy=true;window.__shareAttempts=[];
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__shareAttempts.push(value);if(window.__denyShareCopy)throw new DOMException('Synthetic clipboard denial','NotAllowedError');}}});
   history.replaceState=()=>{throw new DOMException('Synthetic history denial','SecurityError');};
  })()`);
  const originalUrl=await p.evaluate('location.href'),entry=await p.evaluate('history.state?.kfmExplorerEntry');
  await p.evaluate(`document.querySelector('summary[aria-label="More site actions"]').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.header-overflow-menu').open`,'More exposes Share current view');
  await p.evaluate(`document.querySelector('.share-action').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('#map-share-dialog')?.open&&document.querySelector('#map-share-status')?.textContent.includes('Automatic copying is unavailable')`,'denied copying leaves a persistent manual fallback');
  const link=await p.evaluate(`document.querySelector('#map-share-dialog textarea').value`),params=new URL(link).searchParams;
  assert.equal(params.get('privacy'),'location-camera-redacted');assert.notEqual(params.get('c'),'-97.12345,39.12345');assert.equal(params.has('aoi'),false);
  assert.match(await p.evaluate(`document.querySelector('#map-share-dialog').textContent`),/Location-derived camera replaced with statewide Kansas/);
  assert.equal(await p.evaluate('location.href'),originalUrl,'history refusal does not prevent the visible link');
  assert.equal(await p.evaluate('history.state?.kfmExplorerEntry'),entry);
  assert.deepEqual(await p.evaluate('window.__shareAttempts'),[link],'automatic copy receives the same redacted link');
  assert.ok(await p.evaluate(`(() => {const field=document.querySelector('#map-share-dialog textarea');return field.readOnly&&document.activeElement===field&&field.selectionStart===0&&field.selectionEnd===field.value.length;})()`),'the complete readonly link is selected');
  for(let i=0;i<7;i++){await p.key('Tab','Tab',9);assert.ok(await p.evaluate(`document.querySelector('#map-share-dialog').contains(document.activeElement)`),'native Tab remains within the modal');}
  await p.evaluate(`document.querySelector('#map-share-dialog [aria-label="Close share dialog"]').focus()`);
  for(const [key,code,keyCode] of [['l','KeyL',76],['r','KeyR',82],['/','Slash',191]])await p.key(key,code,keyCode);
  assert.ok(await p.evaluate(`document.querySelector('#map-share-dialog').contains(document.activeElement)`),'map shortcuts do not redirect focus behind sharing');
  const action=async text=>{
   await p.evaluate(`([...document.querySelectorAll('#map-share-dialog button')].find(node=>node.textContent===${JSON.stringify(text)})).focus()`);await p.key('Enter','Enter',13);
  };
  await action('Select link');assert.ok(await p.evaluate(`document.activeElement===document.querySelector('#map-share-dialog textarea')`));
  assert.ok(await p.evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),'no horizontal document overflow');
  assert.ok(await p.evaluate(`[...document.querySelectorAll('#map-share-dialog button')].every(node=>node.getBoundingClientRect().height>=44)`),'all dialog actions retain 44 px height');
  if(process.env.KFM_WORKSPACE_SCREENSHOTS){
   await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
   const shot=await p.call('Page.captureScreenshot',{format:'png'});await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`share-${width}x${height}-manual.png`),Buffer.from(shot.data,'base64'));
  }
  await p.evaluate('window.__denyShareCopy=false');await action('Copy link');
  await p.wait(`document.querySelector('#map-share-status')?.textContent.trim()==='Link copied.'`,'retry succeeds without rebuilding the link');
  assert.deepEqual(await p.evaluate('window.__shareAttempts'),[link,link]);
  await p.key('Escape','Escape',27);await p.wait(`!document.querySelector('#map-share-dialog')&&document.activeElement?.matches('summary[aria-label="More site actions"]')`,'Escape restores the visible More trigger');
  if(width===1280){
   assert.equal(await p.evaluate(`document.querySelector('.layer-panel').getAttribute('aria-hidden')`),'false','the share Escape leaves background Layers open');
   await p.key('Enter','Enter',13);await p.wait(`document.querySelector('.header-overflow-menu').open`,'More reopens after sharing');
   await p.evaluate(`[...document.querySelectorAll('.header-overflow-workspaces button')].find(node=>node.textContent==='Reports').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('[data-workspace="reports"]')`,'report workspace opens');
   await p.evaluate(`document.querySelector('summary[aria-label="More site actions"]').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('.header-overflow-menu').open`,'Share is available from Reports');
   await p.evaluate(`document.querySelector('.share-action').focus()`);await p.key('Enter','Enter',13);
   await p.wait(`document.querySelector('#map-share-dialog')?.open`,'share dialog opens above Reports');
   await p.key('Escape','Escape',27);
   await p.wait(`!document.querySelector('#map-share-dialog')&&!!document.querySelector('[data-workspace="reports"]')`,'Share Escape does not leave the report workspace');
  }
 });
}

// The welcome reuses the pinned local reference; provider/AI I/O stays isolated.
for(const [width,height] of [[1440,960],[390,844]]) test(`aviation welcome zones and modes at ${width}x${height}`,{timeout:90000},async t=>{
 const b=await browser(t),p=await pageSession(b,width,height);
 await p.open('/?motion=off');await readyWelcome(p);
 await p.evaluate(`document.querySelector('.topic-aviation').focus()`);
 await p.wait(`document.querySelector('.living-welcome').dataset.active==='aviation'`,'startup focus selects the aviation backdrop');
 assert.equal(await p.evaluate(`!!document.querySelector('.welcome-preview-brief')`),false,'aviation controls stay in the explicit preview');
 assert.equal(await p.evaluate(`document.querySelectorAll('.welcome-dialog-backdrop,.welcome-layer-demo').length`),0,'focus alone does not open a demonstration');
 assert.equal(await p.evaluate(`document.querySelector('.living-welcome').dataset.fullscreen`),'false');
 const enter=async selector=>{await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);};
 await enter('.topic-preview-aviation');await openStageNotes(p);await p.wait(`!!document.querySelector('.welcome-aviation-tools')`,'aviation tools have a real destination');
 await enter('.welcome-aviation-tools button');
 await p.wait(`document.querySelector('.welcome-layer-demo .welcome-aviation-status')?.textContent.includes('NASR 2026-10-29')`,'digest-checked pinned snapshot ready');
 assert.equal(await p.evaluate(`document.querySelectorAll('.domain-stage-map canvas').length`),1,'one preview map for all modes');
 if(!await p.evaluate(`document.querySelector('.welcome-aviation-disclosure').open`))await enter('.welcome-aviation-disclosure summary');
 for(const index of [1,2,0]){
  await enter('.welcome-layer-demo .welcome-aviation-modes button:nth-child('+(index+1)+')');
  assert.equal(await p.evaluate(`document.querySelector('.welcome-layer-demo .welcome-aviation-modes button:nth-child(${index+1})').getAttribute('aria-pressed')`),'true');
 }
 await enter('.welcome-layer-demo .welcome-aviation-notes summary');
 assert.match(await p.evaluate(`document.querySelector('.welcome-layer-demo .welcome-aviation-notes').textContent`),/201 airspace volumes; not all are visible.*Only zones are previewed here/);
 await enter('.welcome-layer-demo-actions button[aria-pressed]');
 await p.wait(`document.querySelector('.welcome-layer-demo .welcome-aviation-status')?.textContent.includes('hidden')`,'comparison hides overlay without claiming unavailable');
 await enter('.welcome-layer-demo-actions button[aria-pressed]');
 assert.equal(await p.evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
 await p.key('Escape','Escape',27);await p.wait(`document.querySelector('.living-welcome')?.dataset.fullscreen==='false'`,'Escape returns to categories');
});

test('water animation stays opt-in and does not follow the visitor into unrelated topics',{timeout:90000},async t=>{
 const b=await browser(t),p=await pageSession(b,1280,900);
 const enter=async selector=>{await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);};
 await p.open('/?topic=water','1',`localStorage.setItem('kfm-scene-effects-v1',JSON.stringify({waterFlow:true,sunSync:false}));`);
 await p.wait(`!!document.querySelector('.topic-map-look button')`,'Water guide offers its real map');await enter('.topic-map-look button');
 await openCategoryTool(p,'River flow effect');
 await p.wait(`[...document.querySelectorAll('.category-map-dock-tool')].some(button=>button.textContent==='Show river flow')`,'old saved flow does not auto-start');
 await p.evaluate(`[...document.querySelectorAll('.category-map-dock-tool')].find(button=>button.textContent==='Show river flow').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`!![...document.querySelectorAll('.category-map-dock-tool')].some(button=>button.textContent==='Hide river flow')`,'explicit Water toggle still works');
 await p.evaluate(`[...document.querySelectorAll('.category-map-dock button')].find(button=>button.textContent==='Layers for this map').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`!!document.querySelector('[aria-label="Layer topic"]')`,'layer topic control available');
 await p.evaluate(`(()=>{const select=document.querySelector('[aria-label="Layer topic"]');select.value='aviation';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await p.wait(`JSON.parse(localStorage.getItem('kfm-scene-effects-v1')).waterFlow===false`,'leaving Water shuts off inherited animation');
 await enter('[aria-label="Effects & rendering"]');
 for(const name of ['Cinematic','Natural']){
  // Like every other step: wait for the control before driving it. Reaching for a preset the
  // Effects panel had not rendered yet threw a TypeError instead of a readable failure.
  await p.wait(`[...document.querySelectorAll('.scene-panel-body button')].some(node=>node.textContent.startsWith(${JSON.stringify(name)}))`,`Effects panel offers the ${name} preset`);
  await p.evaluate(`(()=>{const button=[...document.querySelectorAll('.scene-panel-body button')].find(node=>node.textContent.startsWith(${JSON.stringify(name)}));button.focus();})()`);await p.key('Enter','Enter',13);
  assert.equal(await p.evaluate(`JSON.parse(localStorage.getItem('kfm-scene-effects-v1')).waterFlow`),false,'visual preset does not enable flow');
 }
});


for (const [width, height] of [[1440, 960], [390, 844], [320, 568], [568, 320]]) {
 test(`geographic previews render real layers and respect motion controls at ${width}x${height}`, {timeout:150000}, async t => {
  const fixtures=await welcomeScientificBrowserFixtures(origin);
  const b=await browser(t),p=await pageSession(b,width,height,fixtures);
  const specimenRequests=[];
  b.listeners.add(message=>{if(message.method==='Network.requestWillBeSent'&&message.params.request.url.includes('/welcome/scientific/'))specimenRequests.push(message.params.request.url);});
  await p.open('/?motion=off');await readyWelcome(p);
  const before=await p.evaluate(`({url:location.search,topic:document.querySelector('[aria-label="Layer topic"]').value})`);
  if(width<=700){
   await revealControl(p,'.topic-flora');
   await p.wait(`document.querySelector('.domain-stage')?.dataset.topic==='flora'&&window.__welcomeScientificMap?.getSource('tool-nlcd-land-cover')`,'the centered card previews actual mapped vegetation');
   const key=await p.evaluate(`(()=>{const e=document.querySelector('.domain-stage-map-key'),r=e.getBoundingClientRect(),stage=document.querySelector('.welcome-capability-stage').getBoundingClientRect();return{text:e.textContent,width:r.width,height:r.height,top:r.top,bottom:r.bottom,stageBottom:stage.bottom};})()`);
   assert.match(key.text,/Land cover in 2021/);assert.ok(key.width>0&&key.height>0&&key.bottom<=key.stageBottom,'a visible dated source key stays inside the compact map: '+JSON.stringify(key));
  }
  await revealControl(p,'.topic-preview-flora');await p.evaluate(`document.querySelector('.topic-preview-flora').focus()`);await p.key('Enter','Enter',13);
  for(const [topic,layer] of [['flora','tool-nlcd-land-cover-raster'],['fauna','welcome-gbif-animal-records-2025'],['ecology','tool-nlcd-land-cover-raster'],['land','external-blm-plss-sections-raster'],['history','external-kdot-roads-1918-raster'],['evidence','welcome-census-record-focus-line'],['public-safety','external-deflock-alpr-count']]){
   if(topic!=='flora'){await p.evaluate(`document.querySelector('.welcome-rail-card[data-topic="${topic}"]').focus()`);await p.key('Enter','Enter',13);}
   await p.wait(`document.querySelector('.domain-stage')?.dataset.topic==='${topic}'&&window.__welcomeScientificMap?.getLayer('${layer}')`,'the '+topic+' source is installed on the single geographic map');
   const state=await p.evaluate(`(()=>{const m=window.__welcomeScientificMap;return{key:document.querySelector('.domain-stage-map-key').textContent,center:m.getCenter().toArray(),zoom:m.getZoom(),terrain:m.getTerrain(),canvases:document.querySelectorAll('.domain-stage-map canvas').length,art:!!document.querySelector('.topic-illustration'),width:document.documentElement.scrollWidth,moving:m.isMoving()};})()`);
   assert.equal(state.canvases,1);assert.equal(state.art,false);assert.equal(state.moving,false,'motion-off holds the geographic camera');assert.ok(state.width<=width+1);
   if(topic==='flora'){assert.ok(state.zoom>=10&&state.terrain);assert.match(state.key,/30 m/);}
   if(topic==='fauna'){
    const source=await p.evaluate(`window.__welcomeScientificMap.getStyle().sources['welcome-gbif-animal-records-2025']`);
    assert.equal(source.maxzoom,6);assert.match(source.tiles[0],/kind=fauna&date=2025-01-01/);assert.match(state.key,/not animal abundance/);
   }
   if(topic==='land'){assert.ok(state.zoom>=11);assert.match(state.key,/not property lines/);}
   if(topic==='evidence'){
    const source=await p.evaluate(`window.__welcomeScientificMap.getSource('welcome-census-record-focus').getData()`);
    assert.equal(source.features[0].properties.geoid,'20177');assert.equal(source.features[0].properties.population,1234,'labels use the test provider record, not an invented production count');
   }
   if(topic!=='fauna')assert.equal(await p.evaluate(`!!window.__welcomeScientificMap.getSource('welcome-gbif-animal-records-2025')`),false,'animal records leave their subject');
  }
  assert.equal(specimenRequests.length,0,'no generated specimen imagery remains');
  await p.evaluate(`document.querySelector('.welcome-layer-demo-actions button[aria-pressed]').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`window.__welcomeScientificMap.getLayoutProperty('external-deflock-alpr-fill','visibility')==='none'`,'comparison hides the real report cells');
  await p.key('Enter','Enter',13);await p.wait(`window.__welcomeScientificMap.getLayoutProperty('external-deflock-alpr-fill','visibility')!=='none'`,'comparison restores the source cells');
  await p.evaluate(`document.querySelector('.welcome-preview-pause').focus()`);await p.key('Enter','Enter',13);
  if(width>700)await p.wait(`window.__welcomeScientificMap.isMoving()`,'Play moves through the real geographic view');
  await p.key('Enter','Enter',13);await p.wait(`!window.__welcomeScientificMap.isMoving()`,'Pause holds the actual map');
  const held=await p.evaluate(`window.__welcomeScientificMap.getCenter().toArray()`);await pause(180);assert.deepEqual(await p.evaluate(`window.__welcomeScientificMap.getCenter().toArray()`),held);
  await p.call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await p.wait(`document.querySelector('.living-welcome').dataset.reduced==='true'||document.querySelector('.welcome-preview-pause')?.disabled`,'OS motion preference is applied');
  assert.equal(await p.evaluate(`window.__welcomeScientificMap.isMoving()`),false);
  assert.deepEqual(await p.evaluate(`({url:location.search,topic:document.querySelector('[aria-label="Layer topic"]').value})`),before,'preview cameras and layers never mutate the working map');
 });
}

// Matched cold/warm diagnostics. Provider I/O remains explicitly unavailable;
// inline category styles, real MapLibre and custom layers still execute.
for (const [width,height] of [[1440,960],[390,844]]) {
  test(`render transition diagnostics ${width}`,{skip:process.env.KFM_RENDER_PERFORMANCE!=='1',timeout:180000},async t=>{
    const graphics=process.env.KFM_RENDER_GRAPHICS??'swiftshader';
    const b=await browser(t,graphics),p=await pageSession(b,width,height,{...renderPerformanceFixtures(origin),waitTimeoutMs:60000});
    const report={schema:'kfm-render-diagnostics/v1',width,height,graphics,browser:await b.call('Browser.getVersion'),gpu:(await b.call('SystemInfo.getInfo')).gpu,
      build:await (await fetch(new URL('/api/build',origin))).json(),scope:'Loopback; external tiles blocked; URL styles replaced by empty background; inline styles retained; API responses 503. Cold means fresh browser profile; warm means same-browser navigation. No physical-device or production claim.',runs:[],completed:false};
    t.after(async()=>{if(process.env.KFM_RENDER_ARTIFACTS){await mkdir(process.env.KFM_RENDER_ARTIFACTS,{recursive:true});await writeFile(join(process.env.KFM_RENDER_ARTIFACTS,`${width}-${graphics}.json`),JSON.stringify(report,null,2)+'\n');}t.diagnostic(`render report ${width}: completed=${report.completed}`);});
    await p.call('Performance.enable');
    const snapshot=async label=>({label,at:await p.evaluate('performance.now()'),metrics:(await p.call('Performance.getMetrics')).metrics,
      diagnostics:await p.evaluate(`(()=>{const d=window.__kfmRenderDiagnostics;return {calls:d.calls,longTasks:d.longTasks,errors:d.errors,pageErrors:d.pageErrors,consoleErrors:d.consoleErrors,maps:d.maps.map(({map,...m})=>({...m,pitch:map.getPitch()}))};})()`)});
    for(let run=0;run<2;run++){
      const result={cache:run?'warm':'cold',stages:[]};report.runs.push(result);
      await p.call('Profiler.enable');await p.call('Profiler.start');
      await p.open('/?motion=off');await readyWelcome(p);
      await p.wait(`window.__kfmRenderDiagnostics?.maps.some(e=>e.kind==='preview'&&e.renders>0)&&document.querySelector('.domain-stage')?.dataset.state==='ready'`,'preview rendered');
      assert.equal(await p.evaluate(`document.querySelectorAll('.maplibregl-canvas').length`),1,'startup retains PR 5743 deferred Explorer');
      result.stages.push(await snapshot('welcome'));
      for(const topic of ['history','weather']){
        const styles=await p.evaluate(`window.__kfmRenderDiagnostics.maps.find(e=>e.kind==='preview'&&!e.removed).styles`);
        await revealControl(p,`.topic-preview-${topic}`);
        await p.evaluate(`document.querySelector('.topic-preview-${topic}').focus()`);await p.key('Enter','Enter',13);
        await p.wait(`window.__kfmRenderDiagnostics.maps.some(e=>e.kind==='preview'&&!e.removed&&e.styles>${styles})&&document.querySelector('.domain-stage')?.dataset.state==='ready'`,'new topic style actually rendered');
        result.stages.push(await snapshot(topic));
        if(!run||topic!=='weather'){await p.key('Escape','Escape',27);await p.wait(`document.querySelector('.living-welcome')?.dataset.cinematic==='false'`,'preview exits');}
      }
      if(run){
        await openStageNotes(p);await revealControl(p,'.welcome-open-map');
        await p.evaluate(`document.querySelector('.welcome-open-map').focus()`);await p.key('Enter','Enter',13);
      }else await p.key('Escape','Escape',27);
      await p.wait(`!document.querySelector('.living-welcome')`,'welcome dismissed or weather opened');
      if(run)assert.equal(await p.evaluate(`document.querySelector('[aria-label="Layer topic"]').value`),'weather','weather opens its actual Explorer workspace');
      await p.wait(`window.__kfmRenderDiagnostics.maps.some(e=>e.kind==='explorer'&&e.renders>0)&&!!document.querySelector('.maplibregl-ctrl-compass')`,'Explorer drawn with controls');
      result.stages.push(await snapshot('flat-map'));
      const curtainCalls=await p.evaluate(`window.__kfmRenderDiagnostics.calls.filter(c=>c.owner==='curtain'&&c.name==='compileShader').length`);
      assert.equal(curtainCalls,0,'hidden curtain does not compile on flat welcome-to-map handoff');
      // Exercise the actual camera event handlers, then require real shader work.
      await p.evaluate(`window.__kfmRenderDiagnostics.maps.find(e=>e.kind==='explorer').map.jumpTo({pitch:50});undefined`);
      await p.wait(`window.__kfmRenderDiagnostics.calls.some(c=>c.owner==='curtain'&&c.name==='linkProgram')`,'tilt renders the lazy curtain');
      result.stages.push(await snapshot('tilted-map'));
      for(let cycle=0;cycle<3;cycle++) {
        const before=await p.evaluate(`(()=>{const d=window.__kfmRenderDiagnostics,e=d.maps.find(e=>e.kind==='explorer');return {styles:e.styles,lost:e.contexts.filter(c=>c.type==='webglcontextlost').length,links:d.calls.filter(c=>c.owner==='curtain'&&c.name==='linkProgram').length};})()`);
        try {
          await p.evaluate(`(()=>{const map=window.__kfmRenderDiagnostics.maps.find(e=>e.kind==='explorer').map;window.__renderRecovery=map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');if(!window.__renderRecovery)throw Error('Context loss extension unavailable');window.__renderRecovery.loseContext();})()`);
          await p.wait(`window.__kfmRenderDiagnostics.maps.some(e=>e.kind==='explorer'&&e.contexts.filter(c=>c.type==='webglcontextlost').length>${before.lost}&&e.map.getCanvas().getContext('webgl2')?.isContextLost())`,'native context-loss event delivered before restoration');
          // Give the lost-state commit and passive cleanup a real frame boundary.
          // Never restore on an arbitrary timer before the native loss callback.
          await p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
          result.stages.push(await snapshot(`lost-map-${cycle}`));
          assert.equal(await p.evaluate(`!!document.querySelector('.map-chrome-dock')`),true,'the Explorer shell remains available while the context is lost');
          await p.evaluate('window.__renderRecovery.restoreContext()');
          await p.wait(`window.__kfmRenderDiagnostics.maps.some(e=>e.kind==='explorer'&&e.styles>${before.styles}&&!e.map.getCanvas().getContext('webgl2').isContextLost())`,'context restores the map style');
          await p.wait(`window.__kfmRenderDiagnostics.calls.filter(c=>c.owner==='curtain'&&c.name==='linkProgram').length>${before.links}`,'restored visible curtain compiles again in each recovery');
        }
        catch(error){try{result.recoveryFailure=await p.evaluate(`(()=>{const d=window.__kfmRenderDiagnostics,e=d.maps.find(e=>e.kind==='explorer'),m=e.map,style=m.getStyle();return {cycle:${cycle},pitch:m.getPitch(),projection:style?m.getProjection():null,stylePresent:!!style,removed:e.removed,contexts:e.contexts,layers:style?.layers?.filter(l=>l.type==='custom')??[],calls:d.calls,errors:d.errors,pageErrors:d.pageErrors,consoleErrors:d.consoleErrors,contextLost:m.getCanvas().getContext('webgl2').isContextLost()};})()`);}catch(captureError){result.recoveryFailure={captureError:String(captureError)};}throw error;}
        result.stages.push(await snapshot(`restored-map-${cycle}`));
        assert.deepEqual(await p.evaluate('window.__kfmRenderDiagnostics.pageErrors'),[],'graphics recovery emits no uncaught page errors');
        assert.equal(await p.evaluate(`window.__kfmRenderDiagnostics.maps.some(e=>e.kind==='explorer'&&!e.removed&&e.map.getCanvas().isConnected)&&!!document.querySelector('.map-chrome-dock')`),true,'graphics recovery retains the Explorer map and shell');
      }
      const {profile}=await p.call('Profiler.stop');
      const nodes=new Map(profile.nodes.map(node=>[node.id,node.callFrame])),cpu=new Map();
      for(let i=0;i<(profile.samples?.length??0);i++){const frame=nodes.get(profile.samples[i]),key=JSON.stringify(frame);cpu.set(key,(cpu.get(key)??0)+(profile.timeDeltas?.[i]??0));}
      result.cpu={windowMs:(profile.endTime-profile.startTime)/1000,frames:[...cpu].map(([frame,us])=>({frame:JSON.parse(frame),ms:us/1000})).sort((a,b)=>b.ms-a.ms).slice(0,25)};
      assert.ok(await p.evaluate(`(()=>{const button=document.querySelector('.map-stage [aria-label="Zoom in"]'),r=button.getBoundingClientRect();return r.width>0&&r.height>0&&button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`),'visible zoom control remains hit-testable after recovery');
      const zoom=await p.evaluate(`window.__kfmRenderDiagnostics.maps.find(e=>e.kind==='explorer').map.getZoom()`);
      await p.evaluate(`document.querySelector('.map-stage [aria-label="Zoom in"]').focus()`);await p.key('Enter','Enter',13);
      await p.wait(`window.__kfmRenderDiagnostics.maps.find(e=>e.kind==='explorer').map.getZoom()>${zoom}+.5`,'visible zoom control remains functional');
      assert.equal(await p.evaluate(`document.querySelectorAll('.maplibregl-canvas').length`),1,'preview disposed before Explorer remains');
      assert.ok(await p.evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),'no horizontal document overflow');
    }
    report.completed=true;
  });
}


// The owner's live-site reproduction: a category opened from startup must create
// an actual browser step, without trapping exit from the original KFM entry.
for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`startup category supports browser Back and Forward at ${width}x${height}`, {timeout:90000}, async t => {
    const b=await browser(t), p=await pageSession(b,width,height);
    await p.open('/?motion=off'); await readyWelcome(p);
    const initial=(await p.call('Page.getNavigationHistory')).currentIndex;
    await p.evaluate(`document.querySelector('.topic-government').focus()`);
    await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome') && history.state?.kfmExplorerWelcome===false && new URLSearchParams(history.state.kfmExplorerView).get('topics')==='government'`, 'deliberate map navigation saved');
    assert.equal((await p.call('Page.getNavigationHistory')).currentIndex, initial+1, 'one deliberate choice adds one browser step');
    const mapEntry=await p.evaluate('history.state.kfmExplorerEntry');
    assert.equal(typeof mapEntry,'string','the chosen native entry has an owner');
    // Repeat without an added settling delay: passive saves from the previous
    // screen must never overwrite an entry selected by fast Back/Forward.
    for(let cycle=0;cycle<3;cycle++) {
      await p.evaluate('history.back()');
      await p.wait(`!!document.querySelector('.living-welcome') && history.state?.kfmExplorerWelcome===true`, 'Back returns to KFM startup');
      assert.equal(await p.evaluate('location.pathname'), '/');
      assert.equal((await p.call('Page.getNavigationHistory')).currentIndex,initial,'Back revisits the existing startup entry');
      if(cycle===0&&process.env.KFM_WORKSPACE_SCREENSHOTS){
        await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
        const capture=await p.call('Page.captureScreenshot',{format:'png'});
        await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`startup-browser-back-${width}x${height}.png`),Buffer.from(capture.data,'base64'));
      }
      await p.evaluate('history.forward()');
      await p.wait(`!document.querySelector('.living-welcome') && new URLSearchParams(history.state?.kfmExplorerView).get('topics')==='government'`, 'Forward returns to the chosen map');
      assert.equal(await p.evaluate('history.state.kfmExplorerEntry'),mapEntry,'Forward retains the chosen entry across delayed saves');
      assert.equal((await p.call('Page.getNavigationHistory')).currentIndex,initial+1,'Forward never creates another step');
    }
    await p.call('Page.reload');
    await p.wait(`!document.querySelector('.living-welcome') && document.querySelector('.map-topic-edit')?.textContent.includes('Government')`, 'reopen restores the intentional map destination');
    assert.equal(await p.evaluate('location.pathname'), '/');
    await p.evaluate(`document.querySelector('summary[aria-label="More site actions"]').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`document.querySelector('.header-overflow-menu').open`,'the visible More menu exposes sharing');
    await p.evaluate(`document.querySelector('.share-action').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`new URLSearchParams(location.search).get('topics')==='government'&&!document.querySelector('.header-overflow-menu').open`,'Share current view updates the address bar');
    assert.equal(await p.evaluate('history.state?.kfmExplorerEntry'),mapEntry,'sharing preserves native entry ownership');
    await p.wait(`document.querySelector('#map-share-dialog')?.open`, 'the share link remains available');
    await p.evaluate(`document.querySelector('#map-share-dialog [aria-label="Close share dialog"]').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('#map-share-dialog')`, 'sharing closes before returning to the chooser');
    await p.evaluate(`document.querySelector('.guide-trigger').focus()`);await p.key('Enter','Enter',13);await readyWelcome(p);
    await p.evaluate(`document.querySelector('.topic-weather').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome')&&new URLSearchParams(history.state?.kfmExplorerView).get('topics')==='weather'`,'navigation still saves a different map after sharing');
    assert.equal((await p.call('Page.getNavigationHistory')).currentIndex,initial+3,'sharing adds no step and later welcome/map actions each add one');
    await p.evaluate('history.back()');await p.wait(`!!document.querySelector('.living-welcome')&&history.state?.kfmExplorerWelcome===true`,'Back revisits the later chooser');
    await p.evaluate('history.back()');await p.wait(`!document.querySelector('.living-welcome')&&history.state?.kfmExplorerEntry===${JSON.stringify(mapEntry)}`,'Back retains the shared Government destination');
    await p.evaluate('history.forward()');await p.wait(`!!document.querySelector('.living-welcome')&&history.state?.kfmExplorerWelcome===true`,'Forward revisits the later chooser');
    await p.evaluate('history.forward()');await p.wait(`!document.querySelector('.living-welcome')&&new URLSearchParams(history.state?.kfmExplorerView).get('topics')==='weather'`,'Forward restores the map opened after sharing');
    await p.call('Page.reload');
    await p.wait(`!document.querySelector('.living-welcome')&&document.querySelector('.map-topic-edit')?.textContent.includes('Weather')`,'reload retains the later map after sharing');
  });
}

for (const [width,height] of [[1280,800],[390,844]]) {
  test(`a closed welcome stays closed on reload at ${width}x${height}`,{timeout:120000},async t=>{
    const b=await browser(t),p=await pageSession(b,width,height);
    for(const close of ['escape','explore','close']) {
      await p.open('/?motion=off');await readyWelcome(p);
      if(close==='escape')await p.key('Escape','Escape',27);
      else {
        const selector=close==='close'?'.welcome-skip':'.welcome-toolbar .welcome-primary:not(.selection-open)';
        await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await p.key('Enter','Enter',13);
      }
      await p.wait(`!document.querySelector('.living-welcome') && history.state?.kfmExplorerWelcome===false`,'the closed welcome is saved in this entry');
      await p.call('Page.reload');
      await p.wait(`document.querySelector('.map-chrome-dock') && history.state?.kfmExplorerView`,'restored document hydrated');
      await p.wait(`!document.querySelector('.living-welcome') && (()=>{const e=document.querySelector('.guide-trigger');return e && !e.closest('[inert], [aria-hidden=\"true\"]') && e.getBoundingClientRect().width>0;})()`,'the map is left with a working guide button');
      assert.equal(await p.evaluate(`!!document.querySelector('.living-welcome')`),false,`${close}: reload keeps it closed`);
      await p.evaluate(`document.querySelector('.guide-trigger').focus()`);await p.key('Enter','Enter',13);
      await p.wait(`document.querySelector('.living-welcome')?.contains(document.activeElement)`,'the guide button still opens it');
    }
  });
  test(`source status releases the previous map entry on browser Back at ${width}x${height}`,{timeout:90000},async t=>{
    const b=await browser(t),p=await pageSession(b,width,height);
    await p.open('/?motion=off');await readyWelcome(p);
    await p.evaluate(`document.querySelector('.topic-government').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome') && document.activeElement?.matches('.map-topic-edit, .map-topics-button')`,'category map and committed focus handoff ready');
    const layersTrigger=width<600?'.map-mobile-actions > button:first-child':'.map-topic-actions > button:nth-of-type(2)';
    // The welcome has closed. Its reveal helper intentionally requires a
    // welcome viewport, so check this Explorer control against the viewport.
    await p.wait(`(()=>{const node=document.querySelector(${JSON.stringify(layersTrigger)}),r=node?.getBoundingClientRect();return r && r.width>=44 && r.height>=${width<600?44:36} && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && !node.closest('[inert], [aria-hidden="true"]') && node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`,'visible Explorer Layers control is reachable');
    await p.evaluate(`document.querySelector(${JSON.stringify(layersTrigger)}).focus()`);
    assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(layersTrigger)})`),true,'the visible Layers control owns keyboard focus');
    await p.key('Enter','Enter',13);
    await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`,'Layers opened');
    await p.evaluate(`document.querySelector('.layer-source-switch>button:last-child').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`new URLSearchParams(history.state?.kfmExplorerView).get('layers')==='sources'`,'status destination committed');
    await p.evaluate('history.back()');
    await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true' && document.querySelector('.layer-source-switch>button:last-child')?.getAttribute('aria-pressed')==='false' && !new URLSearchParams(history.state?.kfmExplorerView).has('layers')`,'Back closes status and preserves the map entry');
    await p.evaluate('history.forward()');
    await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false' && document.querySelector('.layer-source-switch>button:last-child')?.getAttribute('aria-pressed')==='true'`,'Forward restores status');
    await p.evaluate('history.back()');
    await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true' && !new URLSearchParams(history.state?.kfmExplorerView).has('layers')`,'the preceding map was not overwritten by status serialization');
    assert.equal(await p.evaluate(`new URLSearchParams(history.state?.kfmExplorerView).get('topics')`),'government');
  });
}


test('hosted terrain automatic retry restores the same loaded DEM source', {
  timeout: 120000, skip: process.env.KFM_TERRAIN_RETRY !== '1',
}, t => hostedTerrainRetry(t, { browser, pageSession, origin }));

test('actual Evidence Drawer continuity through camera source refresh failure and recovery', {
  timeout: 120000, skip: process.env.KFM_DRAWER_CONTINUITY !== '1',
}, t => evidenceDrawerContinuity(t, { browser, pageSession, leaveCompactLayers, origin }));

test('actual Reviewed water controls preserve release identity and cancel stale exports', {
  timeout: 180000, skip: process.env.KFM_REVIEWED_WATER_BROWSER !== '1',
}, t => reviewedWaterBrowser(t, { browser, pageSession, origin }));

test('unconfigured Reviewed water controls settle unavailable and allow native retry', {
  timeout: 120000, skip: process.env.KFM_UNCONFIGURED_WATER_BROWSER !== '1',
}, t => unconfiguredWaterBrowser(t, { browser, pageSession, origin }));

test('trail site markers open complete histories and validated record links in the hydrated drawer', { timeout: 120000 }, async t => {
  // Synthetic public-context records exercise the real map click and React
  // drawer. Provider traffic stays blocked by the shared network fixture.
  const history = 'Synthetic historical context. '.repeat(40).slice(0, 895) + ' END.';
  const recordUrl = 'https://www.nps.gov/places/synthetic-trail-regression.htm';
  const retrievedAt = '2026-11-14T12:00:00.000Z';
  const fixtures = [
    { id: 'trail-place-9001', name: 'Synthetic linked trail site', longitude: -98.12, recordUrl },
    { id: 'trail-place-9002', name: 'Synthetic unsafe-link trail site', longitude: -98, recordUrl: 'javascript:window.__trailUnsafeNavigation=true' },
    { id: 'trail-place-9003', name: 'Synthetic unlinked trail site', longitude: -97.88 },
  ];
  const payload = {
    feed: 'nps-trail-places', state: 'ready', retrievedAt, upstreamUpdatedAt: null,
    featureCount: fixtures.length, truncated: false,
    source: 'National Park Service · National Trails points of interest',
    limitation: 'Synthetic browser acceptance only; not provider observations or KFM evidence.',
    data: { type: 'FeatureCollection', features: fixtures.map(site => ({
      type: 'Feature', id: site.id, geometry: { type: 'Point', coordinates: [site.longitude, 38.5] },
      properties: { featureId: site.id, name: site.name, place: 'Synthetic Kansas location',
        trails: 'Santa Fe', history, recordUrl: site.recordUrl ?? null,
        latitude: 38.5, longitude: site.longitude, retrievedAt,
        dataRole: 'NPS National Trails point of interest', evidenceRole: 'EXTERNAL_CONTEXT_ONLY' },
    })) },
  };
  let feedRequests = 0;
  const diagnostics = renderPerformanceFixtures(origin);
  const b = await browser(t), p = await pageSession(b, 1280, 800, {
    ...diagnostics,
    async intercept(request, call) {
      if (await diagnostics.intercept(request, call)) return true;
      const url = new URL(request.request.url);
      if (url.origin !== origin.origin || url.pathname !== '/api/live-context' || url.searchParams.get('feed') !== 'nps-trail-places') return false;
      feedRequests++;
      await call('Fetch.fulfillRequest', { requestId: request.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(payload)).toString('base64') });
      return true;
    },
  });
  await p.open('/?topics=history&ctx=nps-trail-places&l=&c=-98,38.5&z=10&base=civic&motion=off');
  await leaveCompactLayers(p);
  const map = `window.__kfmRenderDiagnostics?.maps.find(entry => entry.kind === 'explorer' && !entry.removed)?.map`;
  const layer = 'external-nps-trail-places-points';
  await p.wait(`(() => { const map = ${map}; return map?.getLayer(${JSON.stringify(layer)}) && map.queryRenderedFeatures({ layers: [${JSON.stringify(layer)}] }).length >= 3; })()`, 'all synthetic trail markers render');
  assert.equal(await p.evaluate(`(${map}).getLayer('external-nps-trail-places-labels').minzoom`), 8, 'site labels retain their zoom-eight threshold');
  for (const site of fixtures) {
    // Project the actual rendered point after any drawer-driven resize, then
    // dispatch a native pointer event instead of invoking application handlers.
    // Closing the drawer widens the map container before MapLibre resizes its
    // canvas; until the two sizes agree, project() still describes the old
    // layout and a click there can land on the previous marker.
    await p.wait(`(() => { const map = ${map}, canvas = map?.getCanvas(), container = map?.getContainer();
      if (!canvas || canvas.clientWidth !== container.clientWidth || canvas.clientHeight !== container.clientHeight || map.isMoving()) return false;
      const point = map.project([${site.longitude}, 38.5]); return map.queryRenderedFeatures(point, { layers: [${JSON.stringify(layer)}] }).some(feature => feature.properties.featureId === ${JSON.stringify(site.id)}); })()`, 'the next trail marker is hit-testable at the current map size');
    const point = await p.evaluate(`(() => { const map = ${map}, point = map.project([${site.longitude}, 38.5]), rect = map.getCanvas().getBoundingClientRect(); return { x: point.x + rect.left, y: point.y + rect.top }; })()`);
    await p.call('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await p.call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    await p.wait(`document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden') === 'false' && document.querySelector('.drawer-heading h2')?.textContent === ${JSON.stringify(site.name)}`, 'native map selection opens the matching trail site');
    const drawer = await p.evaluate(`(() => {
      const root = document.querySelector('.evidence-drawer'), rows = [...root.querySelectorAll('.drawer-attribute-list > div')];
      const field = label => rows.find(row => row.querySelector('dt')?.textContent === label)?.querySelector('dd');
      const link = field('NPS or partner page')?.querySelector('a');
      return { history: field('Why it matters')?.textContent, link: link ? { href: link.getAttribute('href'), target: link.target, rel: link.rel } : null,
        source: root.querySelector('.drawer-live-source')?.textContent, boundary: root.querySelector('.drawer-claim-boundary')?.textContent,
        unsafeVisible: root.textContent.includes('javascript:'), unsafeExecuted: window.__trailUnsafeNavigation === true };
    })()`);
    assert.equal(drawer.history, history, 'all 900 allowed history characters survive selection and rendering');
    assert.match(drawer.source, /National Park Service/);
    assert.match(drawer.boundary, /Not reviewed by KFM/);
    assert.equal(drawer.unsafeVisible, false, 'rejected URLs are omitted from the drawer');
    assert.equal(drawer.unsafeExecuted, false, 'provider text cannot execute navigation code');
    if (site.recordUrl === recordUrl) {
      assert.deepEqual(drawer.link, { href: recordUrl, target: '_blank', rel: 'noreferrer' }, 'the allowed record is a native external anchor');
      await p.evaluate(`document.querySelector('.drawer-attribute-list a').focus()`);
      assert.equal(await p.evaluate(`document.activeElement?.getAttribute('href')`), recordUrl, 'the record page is keyboard-focusable');
    } else {
      assert.equal(drawer.link, null, 'missing and unsafe records create no navigation target');
      assert.equal((await p.evaluate('location.origin')), origin.origin, 'inspection stays on the local Explorer');
    }
    await p.key('Escape', 'Escape', 27);
    await p.wait(`document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden') === 'true'`, 'close returns to the map before another marker');
  }
  assert.ok(feedRequests >= 1, 'the built application requested its actual trail feed');
  t.diagnostic('Synthetic trail records; actual MapLibre clicks and hydrated drawer; no live-provider or real-device acceptance claimed.');
});

for(const [width,height] of [[1280,800],[390,844]]) {
 test(`civic inspection survives browser Back Forward and reload at ${width}x${height}`,{timeout:120000},async t=>{
  // Contract-valid synthetic district boxes isolate navigation from provider availability.
  const parsed={};new Function('exports',ts.transpileModule(await readFile('app/civic-districts.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(parsed);
  const payload=parsed.parseCivicDistricts({type:'FeatureCollection',features:[1,2,3,4].map(n=>({type:'Feature',properties:{GEOID:`200${n}`,STATE:'20',CDSESSN:'119'},geometry:{type:'Polygon',coordinates:[[[-99,38],[-98,38],[-98,39],[-99,39],[-99,38]]]}}))});
  const b=await browser(t),p=await pageSession(b,width,height,{intercept:async({requestId,request},call)=>{
   const url=new URL(request.url);
   if(url.origin!==origin.origin||url.pathname!=='/api/live-context'||url.searchParams.get('feed')!=='census-congress-119')return false;
   await call('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(payload)).toString('base64')});return true;
  }});
  await p.open('/?topic=government&base=civic&ctx=census-congress-119&motion=off');
  await p.evaluate(`document.querySelector('.layer-topic-details summary').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.topic-map-look button')`,'category controls destination available');
  await p.evaluate(`document.querySelector('.topic-map-look button').focus()`);await p.key('Enter','Enter',13);
  await leaveCompactLayers(p);
  const list='.category-map-dock [aria-label="Inspect a Kansas U.S. House district"]';
  await p.wait(`document.querySelector(${JSON.stringify(list)})?.querySelectorAll('button').length===4`,'checked synthetic districts available');
  const before=(await p.call('Page.getNavigationHistory')).currentIndex;
  await p.evaluate(`document.querySelector(${JSON.stringify(list)}).querySelector('button').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`history.state?.kfmExplorerView && new URLSearchParams(history.state.kfmExplorerView).get('f')?.startsWith('official-context:') && document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='false'`,'district inspection committed');
  const feature=await p.evaluate(`new URLSearchParams(history.state.kfmExplorerView).get('f')`);
  assert.equal((await p.call('Page.getNavigationHistory')).currentIndex,before+1,'native district selection adds one step');
  await p.evaluate('history.back()');
  await p.wait(`!new URLSearchParams(history.state?.kfmExplorerView).has('f') && document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='true'`,'Back returns to the map without a selection');
  await p.evaluate('history.forward()');
  await p.wait(`new URLSearchParams(history.state?.kfmExplorerView).get('f')===${JSON.stringify(feature)} && document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='false' && document.querySelector('.evidence-drawer')?.textContent.includes('Kansas U.S. House District 1')`,'Forward restores the selected district and drawer');
  await p.call('Page.reload');
  await p.wait(`new URLSearchParams(history.state?.kfmExplorerView).get('f')===${JSON.stringify(feature)} && document.querySelector('.evidence-drawer')?.getAttribute('aria-hidden')==='false' && document.querySelector('.evidence-drawer')?.textContent.includes('Kansas U.S. House District 1')`,'reload reconstructs inspection after its source loads');
 });
}

for (const [width, height] of [[1280,800],[390,844],[568,320]]) {
  for (const route of ['section','advanced']) {
    test(`Map tool ${route} navigation preserves its keyboard control at ${width}x${height}`, {timeout:90000}, async t => {
      const b=await browser(t),p=await pageSession(b,width,height);
      await p.open('/?maptab=scene&mapui=open&motion=off');
      await p.wait(`document.querySelector('#map-utility-panel').contains(document.activeElement)`, 'initial tool entry receives focus');
      await p.wait(`!document.querySelector('.runtime-overlay.loading')`, 'map initialization settles');
      const target=route==='section'?'measure':'inspect';
      const owner=route==='section'?'.map-utility-tabs button:nth-child(2)':'.explorer-advanced-navigation > summary';
      await p.evaluate(`document.querySelector(${JSON.stringify(owner)}).focus()`);
      await p.key('Enter','Enter',13);
      if(route==='advanced'){
        await p.wait(`document.querySelector('.explorer-advanced-navigation').open`, 'Advanced tools opens');
        await p.key('Tab','Tab',9);
        assert.equal(await p.evaluate(`document.activeElement?.matches('.explorer-advanced-navigation button:first-child')`),true,'the first real advanced tool owns keyboard input');
        await p.key('Enter','Enter',13);
      }
      await p.wait(`document.querySelector('#map-utility-panel').dataset.view===${JSON.stringify(target)}`, 'the requested tool commits');
      // Include both deferred entry frames; a synchronous check misses the jump.
      await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))`);
      if(process.env.KFM_WORKSPACE_SCREENSHOTS){
        await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
        const shot=await p.call('Page.captureScreenshot',{format:'png'});
        await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`tool-${route}-${width}x${height}.png`),Buffer.from(shot.data,'base64'));
      }
      assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(owner)})`),true,'switching tools retains the navigation control instead of jumping to Close');
      assert.equal(await p.evaluate(`(()=>{const node=document.activeElement,r=node.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`),true,'the retained control remains visible and unobstructed');
      if(route==='advanced'){
        assert.equal(await p.evaluate(`['static','relative'].includes(getComputedStyle(document.querySelector('#map-utility-view-inspect .map-context-card')).position)`),true,'the context receipt remains in the Inspect content flow');
      }
      await p.key('Tab','Tab',9);
      if(route==='section'){
        assert.equal(await p.evaluate(`document.activeElement?.matches('.explorer-advanced-navigation > summary')`),true,'Tab follows the selected section in DOM order');
        await p.key('Tab','Tab',9);
      }
      assert.equal(await p.evaluate(`document.querySelector('.map-utility-scroll').contains(document.activeElement)&&!document.activeElement.closest('[inert]')`),true,'Tab enters the selected tool contents');
      // Explicit entry requests still re-enter even when that tool is already
      // open and a persistent navigation control currently owns focus.
      for(let request=0;request<2;request++){
        await p.evaluate(`document.querySelector('.explorer-advanced-navigation > summary').focus()`);
        await p.key('r','KeyR',82);
        await p.wait(`document.querySelector('#map-utility-panel').dataset.view==='report'&&document.activeElement?.matches('#map-utility-panel .icon-close')`, 'an explicit report request receives entry focus, including a repeated request');
      }
      await p.key('Escape','Escape',27);
      await p.wait(`document.querySelector('#map-utility-panel').dataset.open==='false'&&document.querySelector('#map-canvas').contains(document.activeElement)`, 'Escape still closes the panel and returns to the map');
    });
  }
}

for (const [width, height] of [[1280,800],[390,844],[568,320]]) {
  test(`Advanced tools Escape closes its menu before Map controls at ${width}x${height}`, {timeout:60000}, async t => {
    const b = await browser(t), p = await pageSession(b, width, height);
    const capture = async (step, label) => {
      if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return;
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, {recursive:true});
      const shot = await p.call('Page.captureScreenshot', {format:'png'});
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `controls-${width}x${height}-${step}-${label}.png`), Buffer.from(shot.data, 'base64'));
    };
    await p.open('/?maptab=scene&mapui=open&motion=off');
    await p.wait(`document.querySelector('#map-utility-panel[data-open="true"]').contains(document.activeElement)`, 'Map controls receives entry focus');
    await p.wait(`!document.querySelector('.runtime-overlay.loading')`, 'map initialization settles before capturing controls');
    const original = await p.evaluate(`({view:document.querySelector('#map-utility-panel').dataset.view, camera:new URLSearchParams(location.search).get('c')})`);
    await capture('01', 'appearance');
    await p.evaluate(`document.querySelector('.explorer-advanced-navigation > summary').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector('.explorer-advanced-navigation').open`, 'Advanced tools opens');
    await p.key('Tab', 'Tab', 9);
    assert.equal(await p.evaluate(`document.activeElement?.matches('.explorer-advanced-navigation button')`), true, 'keyboard enters a real tool option');
    await capture('02', 'advanced');
    const menuGeometry = await p.evaluate(`(()=>{const nav=document.querySelector('.explorer-advanced-navigation nav'),r=nav.getBoundingClientRect(),p=document.querySelector('#map-utility-panel').getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:nav.clientHeight,panelTop:p.top,panelBottom:p.bottom};})()`);
    assert.ok(menuGeometry.top >= menuGeometry.panelTop + 4 && menuGeometry.bottom <= menuGeometry.panelBottom - 4 && menuGeometry.height >= 44, 'the menu fits inside the visible panel: '+JSON.stringify(menuGeometry));
    for (let option = 0; option < 8; option++) {
      if (option) await p.key('Tab', 'Tab', 9);
      assert.equal(await p.evaluate(`(()=>{const node=document.activeElement,nav=document.querySelector('.explorer-advanced-navigation nav'),r=node.getBoundingClientRect(),n=nav.getBoundingClientRect();return node===nav.querySelectorAll('button')[${option}]&&r.top>=n.top&&r.bottom<=n.bottom&&r.height>=44&&node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`), true, 'every tool remains visible and hit-testable when reached by Tab, including option '+option);
    }
    if (width === 1280) {
      for (const [w, h] of [[568,320],[1280,800]]) {
        await p.call('Emulation.setDeviceMetricsOverride', {width:w,height:h,deviceScaleFactor:1,mobile:false});
        await p.wait(`innerWidth===${w}&&innerHeight===${h}`, 'the viewport resize commits');
        await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
        assert.equal(await p.evaluate(`(()=>{const nav=document.querySelector('.explorer-advanced-navigation nav'),node=document.activeElement,r=node.getBoundingClientRect(),n=nav.getBoundingClientRect(),p=document.querySelector('#map-utility-panel').getBoundingClientRect();return node===nav.querySelectorAll('button')[7]&&r.top>=n.top&&r.bottom<=n.bottom&&n.top>=p.top&&n.bottom<=p.bottom;})()`), true, 'resizing an open menu keeps the focused final option visible at '+w+'x'+h);
      }
    }
    await p.key('Escape', 'Escape', 27);
    await p.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    await capture('03', 'escape');
    assert.equal(await p.evaluate(`document.querySelector('#map-utility-panel').dataset.open`), 'true', 'Escape dismisses the nested menu without losing Map controls');
    assert.equal(await p.evaluate(`document.querySelector('.explorer-advanced-navigation').open`), false);
    assert.equal(await p.evaluate(`document.activeElement?.matches('.explorer-advanced-navigation > summary')`), true, 'the summary regains focus');
    assert.deepEqual(await p.evaluate(`({view:document.querySelector('#map-utility-panel').dataset.view, camera:new URLSearchParams(location.search).get('c')})`), original, 'dismissing a menu keeps the selected controls and map position');
    await p.key('Tab', 'Tab', 9);
    assert.equal(await p.evaluate(`document.querySelector('#map-utility-panel').contains(document.activeElement) && !document.activeElement.closest('.explorer-advanced-navigation')`), true, 'Tab resumes in the retained panel, outside the closed menu');
    await p.evaluate(`document.querySelector('.explorer-advanced-navigation > summary').focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.querySelector('.explorer-advanced-navigation').open`, 'the retained menu can reopen');
    await p.key('Escape', 'Escape', 27);
    assert.equal(await p.evaluate(`document.querySelector('#map-utility-panel').dataset.open`), 'true', 'Escape on the open summary also dismisses only the menu');
    await p.key('Escape', 'Escape', 27);
    await p.wait(`document.querySelector('#map-utility-panel').dataset.open==='false'`, 'a later Escape closes Map controls normally');
    await p.wait(`document.querySelector('#map-canvas').contains(document.activeElement)`, 'panel close restores map focus');
  });
}

// The map-first Field view must identify its own colors and clicks while its
// instrument dock is closed. The existing Map menu still offers the shared key.
for (const [width, height] of [[320,568],[390,844],[568,320],[1280,800]]) {
  test(`map menu exposes crop key without instruments at ${width}x${height}`, {timeout:90000}, async t => {
    const fixtures=await welcomeScientificBrowserFixtures(origin), pointReads=[], historyReads=[], conditionReads=[], tileYears=new Set();
    const corn={value:1,category:'Corn',color:'#ffd300'}, wheat={value:24,category:'Winter Wheat',color:'#a87000'};
    const b=await browser(t),p=await pageSession(b,width,height,{
      ...fixtures,
      intercept:async (args,call)=>{
        const url=new URL(args.request.url);
        if(url.origin===origin.origin && url.pathname==='/api/cropland/tile')tileYears.add(url.searchParams.get('year'));
        if(url.origin===origin.origin && (url.pathname==='/api/cropland/soil'||url.pathname.startsWith('/api/farming/'))){
          conditionReads.push(url.pathname);
          await call('Fetch.fulfillRequest',{requestId:args.requestId,responseCode:503});
          return true;
        }
        if(url.origin!==origin.origin || !['/api/cropland/point','/api/cropland/history'].includes(url.pathname))return fixtures.intercept(args,call);
        const lon=Number(url.searchParams.get('lon')),lat=Number(url.searchParams.get('lat'));
        const year=Number(url.searchParams.get('year'));
        const isPoint=url.pathname.endsWith('/point');
        (isPoint ? pointReads : historyReads).push({year,lon,lat});
        const body=isPoint ? {year,lon,lat,crop:year===2023 ? wheat : corn} : {
          lon,lat,retrievedAt:'2026-11-28T12:00:00.000Z',years:Array.from({length:17},(_,index)=>{
            const year=2008+index;
            if(year===2012)return {year,state:'none',crop:null};
            if(year===2013&&width===390)return {year,state:'failed',crop:null};
            return {year,state:'ready',crop:year===2023 ? wheat : corn};
          }),
        };
        await call('Fetch.fulfillRequest',{requestId:args.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(body)).toString('base64')});
        return true;
      },
    });
    await p.open('/?motion=off');await readyWelcome(p);
    await p.evaluate(`document.querySelector('.topic-agriculture').focus()`);await p.key('Enter','Enter',13);
    await p.wait(`!document.querySelector('.living-welcome')&&document.querySelector('.map-topic-edit')?.textContent.includes('Agriculture')`,'agriculture opened');
    assert.equal(await p.evaluate(`!!document.querySelector('.category-map-dock')`),false,'the map opens with instruments hidden');
    // The deferred Explorer applies the category camera after the chooser exits.
    // Take the unchanged-map baseline only once that intended handoff is saved.
    await p.wait(`(()=>{const view=new URLSearchParams(history.state?.kfmExplorerView);return view.get('c')==='-100.90000,37.98000'&&view.get('z')==='10.50';})()`,'the initial agriculture camera is serialized before opening its key');
    const before=await p.evaluate(`({entry:history.state.kfmExplorerEntry,view:history.state.kfmExplorerView})`);
    const tapAt=async point=>{
      if(width<600){
        await p.call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
        await p.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1,radiusX:2,radiusY:2,force:1}]});
        await p.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      }else for(const type of ['mousePressed','mouseReleased'])await p.call('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
    };
    const hitTarget=(selector,minHeight=1)=>`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>=${minHeight}&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`;
    const activate=async selector=>{
      const quoted=JSON.stringify(selector);
      await p.evaluate(`document.querySelector(${quoted})?.scrollIntoView({block:'nearest',inline:'nearest'})`);
      await p.wait(hitTarget(selector),'map control is visible and hit-testable in the viewport');
      await tapAt(await p.evaluate(`(()=>{const r=document.querySelector(${quoted}).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()`));
    };
    const inspector='[data-crop-map-inspector]';
    const directKey=`${inspector} details:first-of-type > summary`;
    const pointStatus=`${inspector} [data-crop-point-state]`;
    const historyPanel=`${inspector} [data-crop-history-state]`;
    await p.wait(hitTarget(directKey,44),'Crop key is directly visible without opening a menu or moving the map');
    assert.equal(await p.evaluate(`document.querySelector('${inspector} select').value`),'2024','crop harvest year is separately labeled');
    await activate(directKey);
    await p.wait(`document.querySelector('${directKey}').parentElement.open && document.querySelector('${inspector}').textContent.includes('Winter wheat')`,'direct legend shows crop names');
    await p.evaluate(`document.querySelector('${directKey}').focus()`);
    await p.key('Escape','Escape',27);
    await p.wait(`!document.querySelector('${directKey}').parentElement.open && document.activeElement===document.querySelector('${directKey}')`,'crop legend closes without losing focus');
    assert.deepEqual(await p.evaluate(`({entry:history.state.kfmExplorerEntry,view:history.state.kfmExplorerView})`),before,'the direct key preserves map history');
    assert.equal(pointReads.length,0,'legend and startup never inspect a point');
    const fieldPoint=await p.evaluate(`(()=>{
      const canvas=document.querySelector('#map-canvas canvas.maplibregl-canvas'),r=canvas?.getBoundingClientRect();
      if(!r)return null;
      const coordinates=${width===568 ? '[[.5,.5]]' : '[[.67,.53],[.8,.7],[.48,.36]]'};
      for(const [x,y] of coordinates){
        const px=r.left+r.width*x,py=r.top+r.height*y;
        if(document.elementFromPoint(px,py)===canvas)return {x:px,y:py};
      }
      return null;
    })()`);
    assert.ok(fieldPoint,'an uncovered point of the field map remains tappable');
    await tapAt(fieldPoint);
    await p.wait(`document.querySelector('${pointStatus}')?.dataset.cropPointState==='ready' && document.querySelector('${pointStatus}').textContent.includes('Corn (1)')`,'map tap identifies the selected crop without instruments');
    assert.deepEqual(historyReads,[],'reading a crop class leaves the annual requests idle');
    assert.deepEqual(conditionReads,[],'reading a crop class leaves soil and season idle');
    const loadHistory=`${inspector} [data-crop-load-history]`;
    await activate(loadHistory);
    await p.wait(`document.querySelector('${historyPanel}')?.dataset.cropHistoryState==='${width===390 ? 'partial' : 'ready'}'`,'requested annual history reaches the inspector');
    await activate(`${historyPanel} > summary`);
    await p.wait(`document.querySelector('${historyPanel}').open && document.querySelector('${historyPanel}').textContent.includes('Winter Wheat (24)') && document.querySelector('${historyPanel}').textContent.includes('${width===390 ? 'Some years are unavailable' : 'Corn-dominant'}')`,'history shows exact classes and only supported pattern summaries');
    const scrubber=`${historyPanel} input[type="range"]`;
    const preview=`${historyPanel} [data-crop-preview-state]`;
    const mapYear=`${inspector} select`;
    await p.wait(`document.querySelector(${JSON.stringify(scrubber)})?.value==='2024'`,'the timeline starts on the active map year');
    await p.wait(`document.querySelector(${JSON.stringify(preview)})?.textContent.includes('Corn (1)')`,'timeline starts with the exact source class');
    // The first raster request may arrive after the inspector is ready. Bind
    // the unchanged-year baseline to that request before using the timeline.
    for(let attempt=0;attempt<100&&!tileYears.has('2024');attempt++)await pause(50);
    assert.deepEqual([...tileYears],['2024'],'the active crop raster is requested before previewing another year');
    const prePreviewTiles=[...tileYears];
    await p.evaluate(`document.querySelector(${JSON.stringify(scrubber)}).focus()`);
    await p.key('ArrowLeft','ArrowLeft',37);
    await p.wait(`document.querySelector(${JSON.stringify(scrubber)}).getAttribute('aria-valuetext').includes('2023: Winter Wheat (24). Changed from Corn (1) in 2022.')`,'keyboard previews the exact class and previous-year change');
    assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(mapYear)}).value`),'2024','preview does not change the displayed map year');
    assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(pointStatus)}).textContent.includes('2024: Corn (1)')`),true,'preview does not change the live point reading');
    assert.deepEqual([...tileYears],prePreviewTiles,'preview does not select another crop tile year');
    if(width===390){
      await p.key('Home','Home',36);
      for(let step=0;step<4;step++)await p.key('ArrowRight','ArrowRight',39);
      await p.wait(`document.querySelector(${JSON.stringify(scrubber)}).getAttribute('aria-valuetext')==='2012: No mapped class'`,'background is a named gap');
      await p.key('ArrowRight','ArrowRight',39);
      await p.wait(`document.querySelector(${JSON.stringify(scrubber)}).getAttribute('aria-valuetext')==='2013: Year unavailable'`,'unanswered years stay distinct from background');
      await p.key('ArrowRight','ArrowRight',39);
      await p.wait(`document.querySelector(${JSON.stringify(scrubber)}).getAttribute('aria-valuetext')==='2014: Corn (1)'`,'no comparison spans an unanswered year');
    }
    if(width===1280){
      if(process.env.KFM_WORKSPACE_SCREENSHOTS){
        await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
        const capture=await p.call('Page.captureScreenshot',{format:'png'});
        await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,'harvest-timeline-desktop.png'),Buffer.from(capture.data,'base64'));
      }
      const showYear=`${historyPanel} button`;
      await activate(showYear);
      await p.wait(`document.querySelector(${JSON.stringify(mapYear)}).value==='2023' && document.querySelector(${JSON.stringify(pointStatus)}).textContent.includes('2023: Winter Wheat (24)')`,'showing the preview year updates the raster and point together');
      for(let attempt=0;attempt<100&&!tileYears.has('2023');attempt++)await pause(50);
      assert.ok(tileYears.has('2023'),'showing a preview uses the corresponding crop raster year');
      await p.evaluate(`document.querySelector(${JSON.stringify(scrubber)}).focus()`);
      await p.key('End','End',35);
      await activate(showYear);
      await p.wait(`document.querySelector(${JSON.stringify(mapYear)}).value==='2024'`,'the timeline can return to the original map year');
    }
    await activate(`${historyPanel} > summary`);
    assert.equal(await p.evaluate(`!!document.querySelector('.category-map-dock')`),false,'field inspection keeps the instrument dock closed');
    assert.equal(pointReads.length,1);
    assert.equal(historyReads.length,1);
    assert.deepEqual([historyReads[0].lon,historyReads[0].lat],[pointReads[0].lon,pointReads[0].lat],'point and annual classifications read the same location');
    const comparePanel=`${inspector} [data-crop-year-comparison]`;
    const compareStatus=`${comparePanel} [data-crop-comparison-state]`;
    await activate(`${comparePanel} > summary`);
    await p.wait(`document.querySelector('${compareStatus}')?.dataset.cropComparisonState==='changed' && document.querySelector('${comparePanel}').textContent.includes('Winter Wheat (24)') && document.querySelector('${comparePanel}').textContent.includes('Corn (1)')`,'comparison shows both annual classes from the selected point');
    if(width===1280){
      const setYearA=year=>p.evaluate(`(()=>{const select=document.querySelector('${comparePanel} select');select.value='${year}';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await setYearA(2012);
      await p.wait(`document.querySelector('${compareStatus}')?.dataset.cropComparisonState==='unavailable' && document.querySelector('${comparePanel}').textContent.includes('No mapped class')`,'an unclassified year cannot be called a change');
      await setYearA(2023);
      await activate(`${comparePanel} button[aria-label^="Show on map · Year A"]`);
      await p.wait(`document.querySelector('${pointStatus}').textContent.includes('2023: Winter Wheat (24)') && document.querySelector('${comparePanel}').textContent.includes('Crop layer year · 2023')`,'showing year A updates the crop layer and point');
      assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('${comparePanel} select')].map(select=>select.value)`),['2023','2024'],'showing year A keeps the comparison pair');
      assert.equal(pointReads.length,1,'the verified annual class is reused for the same point');
      assert.equal(historyReads.length,1,'comparison does not refetch the whole history');
      for(let attempt=0;attempt<100&&!tileYears.has('2023');attempt++)await pause(50);
      assert.ok(tileYears.has('2023'),'switching the comparison uses the corresponding crop raster year');
      const downloads=await mkdtemp(join(tmpdir(),'kfm-field-history-'));
      t.after(()=>rm(downloads,{recursive:true,force:true}));
      const nativeDownloads=await createCompletedDownloadReader(b,downloads);t.after(()=>nativeDownloads.dispose());
      await p.evaluate(`Array.from(document.querySelectorAll('${comparePanel} button')).find(button=>button.textContent==='Download crop history CSV').focus()`);
      await p.key('Enter','Enter',13);
      const csv=await nativeDownloads.read('kfm-crop-history-2023-2024.csv');
      assert.ok(csv,'native CSV download completed');
      assert.match(csv,/2023,"A","classified",24,"Winter Wheat \(24\)"/);
      assert.match(csv,/2024,"B","classified",1,"Corn \(1\)"/);
      assert.match(csv,/2012,"","no class",/);
      assert.equal(csv.includes(String(pointReads[0].lon)),false,'CSV omits the selected point coordinates');
      assert.equal(csv.trimEnd().split('\n').length,18,'CSV has all 17 years and their header');
      await p.evaluate(`Array.from(document.querySelectorAll('${inspector} button')).find(button=>button.textContent==='Inspect map center').focus()`);
      await p.key('Enter','Enter',13);
      await p.wait(`document.querySelector('${pointStatus}').textContent.includes('37.980°N, 100.900°W, 2023')`,'keyboard action inspects the map center');
      assert.equal(historyReads.length,1,'changing points does not refetch history');
      await activate(loadHistory);
      await p.wait(`document.querySelector('${historyPanel}')?.dataset.cropHistoryState==='ready'`,'explicit history loads at the new point');
      if(!await p.evaluate(`document.querySelector('${comparePanel}').open`))await activate(`${comparePanel} > summary`);
      await p.wait(`document.querySelector('${compareStatus}')?.dataset.cropComparisonState==='changed'`,'comparison uses the new point');
      assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('${comparePanel} select')].map(select=>select.value)`),['2023','2024'],'the selected comparison pair follows a new point');
      await p.evaluate(`Array.from(document.querySelectorAll('${inspector} button')).find(button=>button.textContent==='Clear point').focus()`);
      await p.key('Enter','Enter',13);
      await p.wait(`document.querySelector('${pointStatus}').dataset.cropPointState==='idle' && !document.querySelector('${historyPanel}') && document.activeElement?.textContent==='Inspect map center'`,'clearing the point returns focus to point inspection');
    }else{
      await activate(`${comparePanel} > summary`);
      await p.wait(`!document.querySelector('${comparePanel}').open`,'comparison collapses within the phone inspector');
    }
    const beforeMenu=await p.evaluate(`({entry:history.state.kfmExplorerEntry,view:history.state.kfmExplorerView})`);
    await activate('.map-dock-map-menu>summary');
    await p.wait(`document.querySelector('.map-dock-map-menu').open`,'map menu opened');
    await activate('.map-menu-key>summary');
    await p.wait(`document.querySelector('.map-menu-key').open&&document.querySelector('.map-menu-key').textContent.includes('Crops in ${width===1280 ? 2023 : 2024}')`,'dated crop key is readable');
    const layout=await p.evaluate(`(()=>{const key=document.querySelector('.map-menu-key'),panel=document.querySelector('.map-dock-menu-panel'),r=key.getBoundingClientRect(),s=key.querySelector('summary').getBoundingClientRect();return{height:s.height,left:r.left,right:r.right,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,panelOverflow:panel.scrollWidth>panel.clientWidth+1,text:key.textContent};})()`);
    assert.ok(layout.height>=44,'the disclosure has a full touch target');
    assert.ok(layout.left>=0&&layout.right<=layout.width,'the key stays within the viewport');
    assert.equal(layout.overflow,false);assert.equal(layout.panelOverflow,false,'long class names wrap within the menu');
    for(const label of ['Corn','Soybeans','Double crop winter wheat/soybeans','Grassland/pasture'])assert.ok(layout.text.includes(label),label);
    assert.deepEqual(await p.evaluate(`({entry:history.state.kfmExplorerEntry,view:history.state.kfmExplorerView})`),beforeMenu,'opening the key preserves map settings and history ownership');
    if(process.env.KFM_WORKSPACE_SCREENSHOTS){
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
      const capture=await p.call('Page.captureScreenshot',{format:'png'});
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`map-menu-key-${width}x${height}.png`),Buffer.from(capture.data,'base64'));
    }
    await p.key('Escape','Escape',27);await p.wait(`!document.querySelector('.map-dock-map-menu').open`,'Escape closes the menu');
    assert.equal(await p.evaluate(`document.activeElement?.matches('.map-dock-map-menu>summary')`),true,'focus returns to Map');
    if(width===1280){
      const pressTool=async label=>{
        await p.wait(`[...document.querySelectorAll('.category-map-dock button')].some(button=>button.textContent===${JSON.stringify(label)})`,label+' is available');
        await p.evaluate(`[...document.querySelectorAll('.category-map-dock button')].find(button=>button.textContent===${JSON.stringify(label)}).focus()`);
        await p.key('Enter','Enter',13);
      };
      await openCategoryTool(p,'Crops, soils & growing season');
      await pressTool('Inspect crop at map center');
      await p.wait(`[...document.querySelectorAll('.category-map-dock-reading')].some(node=>node.textContent.includes('37.980°N, 100.900°W, 2023'))`,'the dock reads the displayed crop at the center');
      assert.equal(historyReads.length,2,'dock point inspection does not refetch history');
      assert.deepEqual(conditionReads,[],'opening the dock and inspecting a point leaves conditions idle');
      await pressTool('Load soil & season');
      await p.wait(`[...document.querySelectorAll('.category-map-dock button')].some(button=>button.textContent==='Retry soil & season')`,'condition failure can be retried at the same point');
      assert.deepEqual(conditionReads.sort(), ['/api/cropland/soil','/api/farming/degree-days','/api/farming/frost-dates','/api/farming/rain-normal']);
      assert.equal(historyReads.length,2,'requesting conditions does not read annual crop history');
    }
  });
}


// Keep this regression in the existing focused source-status CI group.
for (const [width,height] of [[1280,800],[390,844],[681,468]]) {
  for (const [id,title] of [
    ['kdot-roads','KDOT Kansas roads and highways'],
    ['nasa-gibs-fire-points','NASA GIBS selectable NOAA-20 thermal detections'],
  ]) {
    test(`source status releases the previous map entry: source-details return for ${id} at ${width}x${height}`,{timeout:120000},async t=>{
      const b=await browser(t),p=await pageSession(b,width,height);
      const row=`.official-context-row:has(.visibility-switch input[aria-label$=${JSON.stringify(title)}])`;
      const action=`${row} .official-context-actions > button:first-child`;
      const details=`${row} .official-context-options`;
      const statusRow=`.source-quality-row[data-source-id="${id}"]`;
      const summary=`${statusRow} details > summary`;
      const providerLink=`${statusRow} details > a`;
      const back='[aria-label="Back to layers"]';
      const status='.layer-source-switch > button:last-child';
      const layersOpen=`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`;
      const statusOpen=`!!document.querySelector('#map-source-status')`;
      const selection=`[...document.querySelectorAll('.official-context-row .visibility-switch input')].map(e=>[e.getAttribute('aria-label'),e.checked])`;
      // The viewport alone is insufficient: compact layouts can scroll the
      // outer Layers panel while desktop layouts scroll an inner container.
      const geometry=selector=>`(() => {
        const e=document.querySelector(${JSON.stringify(selector)});
        if(!e)return {visible:false,focused:false,missing:true};
        const r=e.getBoundingClientRect(),clip={left:0,top:0,right:innerWidth,bottom:innerHeight},ancestors=[];
        for(let n=e.parentElement;n;n=n.parentElement){
          const s=getComputedStyle(n),a=n.getBoundingClientRect();
          if(/^(auto|scroll|hidden|clip)$/.test(s.overflowX)){
            clip.left=Math.max(clip.left,a.left+n.clientLeft);clip.right=Math.min(clip.right,a.left+n.clientLeft+n.clientWidth);
          }
          if(/^(auto|scroll|hidden|clip)$/.test(s.overflowY)){
            clip.top=Math.max(clip.top,a.top+n.clientTop);clip.bottom=Math.min(clip.bottom,a.top+n.clientTop+n.clientHeight);
            ancestors.push({tag:n.tagName,className:n.className,top:a.top,bottom:a.bottom,clientHeight:n.clientHeight,scrollHeight:n.scrollHeight,scrollTop:n.scrollTop});
          }
        }
        const available=!e.closest('[hidden], [inert], [aria-hidden="true"]')&&getComputedStyle(e).visibility==='visible';
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        const visible=available&&r.width>0&&r.height>0&&r.left>=clip.left-1&&r.right<=clip.right+1&&r.top>=clip.top-1&&r.bottom<=clip.bottom+1&&e.contains(hit);
        return {visible,focused:document.activeElement===e,focusVisible:e.matches(':focus-visible'),obscuredBy:e.contains(hit)?null:hit?.outerHTML.slice(0,180),rect:r.toJSON(),clip,ancestors};
      })()`;
      const focusControl=async selector=>{
        await p.wait(`!!document.querySelector(${JSON.stringify(selector)})`,'control exists');
        await p.evaluate(`(() => {const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});e.focus({preventScroll:true});})()`);
        await p.wait(`(${geometry(selector)}).visible && (${geometry(selector)}).focused`,'control is reachable before keyboard activation');
      };
      const evidence=[];
      const capture=async label=>{
        const entry={label,viewport:await p.evaluate(`({width:innerWidth,height:innerHeight,devicePixelRatio,mobile:${width<600}})`),panels:await p.evaluate(`({layersOpen:${layersOpen},statusOpen:${statusOpen}})`),returnControl:await p.evaluate(geometry(action)),sourceSummary:await p.evaluate(geometry(summary)),selection:await p.evaluate(selection)};
        evidence.push(entry);
        if(!process.env.KFM_WORKSPACE_SCREENSHOTS)return;
        await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS,{recursive:true});
        const name=`source-return-${id}-${width}x${height}-${label}`;
        const shot=await p.call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
        await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`${name}.png`),Buffer.from(shot.data,'base64'));
        await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS,`${name}.json`),JSON.stringify({browser:await b.call('Browser.getVersion'),evidence},null,2));
      };
      try {
        await p.open('/?panel=layers&motion=off');
        await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='false'`,'Layers opens from its direct route');
        await focusControl('[data-layer-view="official"]');await p.key('Enter','Enter',13);
        await focusControl('[aria-label="Search map layers"]');
        await p.call('Input.insertText',{text:title});
        await p.wait(`document.querySelector(${JSON.stringify(row)})?.hidden===false`,'disabled source is listed');
        assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(row+' .visibility-switch input')}).checked`),false,'requested source starts disabled');
        const before=await p.evaluate(selection);
        await focusControl(details+' > summary');await p.key('Enter','Enter',13);
        await p.wait(`document.querySelector(${JSON.stringify(details)}).open`,'source controls expanded by keyboard');
        await focusControl(action);
        if(width===681 && id==='kdot-roads'){
          await p.key('Enter','Enter',13);
          await p.wait(`(${geometry(summary)}).focused && (${geometry(summary)}).visible`,'the short viewport shows the focused source summary');
          await p.key('Tab','Tab',9);
          await p.wait(`(${geometry(providerLink)}).focused && (${geometry(providerLink)}).visible`,'Tab reaches the visible provider methodology link');
          await p.key('Tab','Tab',9,8);
          await p.wait(`(${geometry(summary)}).focused`,'Shift+Tab returns to the source summary');
          await p.key('Escape','Escape',27);
          await p.wait(`!(${statusOpen}) && (${layersOpen}) && (${geometry(action)}).focused && (${geometry(action)}).focusVisible && (${geometry(action)}).visible`,'Escape returns visible keyboard focus below the sticky Layers heading');
          assert.deepEqual(await p.evaluate(selection),before,'the provider-link round trip preserves layer selections');
          await capture('returned-provider-link');
        }
        for(const dismissal of ['back','escape']){
          // The second opening uses the focus returned by the application.
          await p.key('Enter','Enter',13);
          await p.wait(`document.querySelector(${JSON.stringify(statusRow+' details')})?.open && (${geometry(summary)}).focused && (${geometry(summary)}).visible`,'requested source details are open, scrolled into view and focused');
          assert.equal(await p.evaluate(`document.querySelector('.source-status-scope > button:last-child')?.getAttribute('aria-pressed')`),'true','source navigation selects All sources');
          assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(statusRow+' input[type="checkbox"]')}).checked`),false,'inspection does not enable the source');
          assert.deepEqual(await p.evaluate(selection),before,'opening leaves all layer selections unchanged');
          await capture(`opened-${dismissal}`);
          const beforeWheel=await p.evaluate(geometry(summary));
          const scrollOffsets=JSON.stringify(beforeWheel.ancestors.map(a=>a.scrollTop));
          await p.call('Input.dispatchMouseEvent',{type:'mouseWheel',x:beforeWheel.rect.x+beforeWheel.rect.width/2,y:beforeWheel.rect.y+beforeWheel.rect.height/2,deltaX:0,deltaY:160});
          await p.wait(`JSON.stringify((${geometry(summary)}).ancestors.map(a=>a.scrollTop))!==${JSON.stringify(scrollOffsets)}`,'wheel input scrolls the actual Status ancestor');
          if(dismissal==='back'){
            await focusControl(back);await p.key('Enter','Enter',13);
          }else{
            assert.equal(await p.evaluate(`document.activeElement===document.querySelector(${JSON.stringify(summary)})`),true,'keyboard focus remains inside Status after scrolling');
            await p.key('Escape','Escape',27);
          }
          await p.wait(`!(${statusOpen}) || !(${layersOpen})`, 'dismissal changes the open panels');
          assert.equal(await p.evaluate(layersOpen),true,`${dismissal} keeps Layers open`);
          assert.equal(await p.evaluate(statusOpen),false,`${dismissal} closes Status`);
          // Do not scroll or focus the return control after dismissal.
          await p.wait(`(${geometry(action)}).focused && (${geometry(action)}).visible`,`${dismissal} returns visible keyboard focus inside the open Layers panel`);
          assert.deepEqual(await p.evaluate(selection),before,'returning leaves all layer selections unchanged');
          await capture(`returned-${dismissal}`);
        }
        await focusControl(status);
        for(const [key,keyCode] of [['Enter',13],['Escape',27]]){
          await p.key('Enter','Enter',13);
          await p.wait(`document.activeElement===document.querySelector(${JSON.stringify(back)})`,'generic Status retains its Back focus destination');
          await focusControl(back);await p.key(key,key,keyCode);
          await p.wait(`!(${statusOpen}) && (${geometry(status)}).focused && (${geometry(status)}).visible`,`${key} from generic Status returns to its visible control`);
          assert.deepEqual(await p.evaluate(selection),before,'generic Status also preserves layer selections');
        }
        await p.key('Escape','Escape',27);
        await p.wait(`document.querySelector('.layer-panel')?.getAttribute('aria-hidden')==='true'`,'a second Escape closes Layers');
      } catch(error) {
        await capture('failure').catch(captureError=>t.diagnostic(`Evidence capture failed: ${captureError}`));
        t.diagnostic(JSON.stringify(evidence.at(-1)));
        throw error;
      }
    });
  }
}


for (const [width, height] of [[1440, 900], [390, 844], [320, 568]]) {
  test(`repository briefing scrolls from its snapshot at ${width}x${height}`, { timeout: 45000 }, async t => {
    const b = await browser(t, 'default');
    const p = await pageSession(b, width, height, { waitTimeoutMs: 8000 });
    await p.open('/', '1');
    const menu = '.header-overflow-menu > summary';
    const status = '.status-header-action';
    const close = '[aria-label="Close repository briefing"]';
    const detail = '#repository-briefing';
    const scroll = '.repository-scroll';

    await p.evaluate(`document.querySelector(${JSON.stringify(menu)}).focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.evaluate(`document.querySelector(${JSON.stringify(status)}).focus()`);
    await p.key('Enter', 'Enter', 13);
    await p.wait(`document.activeElement?.matches(${JSON.stringify(close)})`, 'opening Status focuses the dialog close button');
    assert.match(await p.evaluate(`document.querySelector('.snapshot-identity').textContent`), /main@bb08d3e/);
    assert.match(await p.evaluate(`document.querySelector('#repository-updates-panel').textContent`), /county inventory is useful but snapshot-sensitive/i);
    assert.deepEqual(await p.evaluate(`Array.from(document.querySelectorAll('.repository-tabs [role="tab"] span'), tab => tab.textContent)`),
      ['Updates', 'Functions', 'Scenario review', 'Runtime lab', 'Transition inspector', 'Readiness gates', 'Source observatory']);

    const point = await p.evaluate(`(() => {
      const panel = document.querySelector('${detail}').getBoundingClientRect();
      const snapshot = document.querySelector('.repository-snapshot').getBoundingClientRect();
      return {x: panel.left + panel.width / 2, y: snapshot.top + 24};
    })()`);
    await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point, deltaX: 0, deltaY: height });
    await p.wait(`document.querySelector('${scroll}').scrollTop > 0`, 'scrolling over the snapshot advances the briefing');
    await p.evaluate(`document.querySelector('${scroll}').scrollTo(0, 0)`);
    const tabs = '#repository-tab-updates';
    await p.evaluate(`document.querySelector('${tabs}').focus()`);
    await p.key('End', 'End', 35);
    await p.wait(`document.activeElement?.id === 'repository-tab-sources' && document.querySelector('#repository-sources-panel')`, 'keyboard navigation opens the final tab');
    const geometry = await p.evaluate(`(() => {
      const scroll = document.querySelector('${scroll}');
      const nav = document.querySelector('.repository-tabs');
      const last = document.querySelector('#repository-tab-sources').getBoundingClientRect();
      const rect = scroll.getBoundingClientRect();
      return { panelOverflow: scroll.scrollWidth - scroll.clientWidth, tabOverflow: nav.scrollWidth - nav.clientWidth, tabVisible: last.left >= rect.left && last.right <= rect.right };
    })()`);
    assert.ok(geometry.panelOverflow <= 1 && geometry.tabOverflow <= 1 && geometry.tabVisible, JSON.stringify(geometry));

    await p.key('Escape', 'Escape', 27);
    await p.wait(`!document.querySelector('${detail}') && document.activeElement?.matches(${JSON.stringify(menu)})`, 'Escape unmounts the briefing and restores More focus');
  });
}

for(const [width,height] of [[1440,900],[390,844]])test(`optional chat downloads on demand and keeps its draft at ${width}px`,{timeout:90000},async t=>{
 const {default:manifest}=await import('../dist/server/ssr/__vite_rsc_assets_manifest.js');
 let loader;
 // Shared chunks can own the loader after another workspace becomes lazy.
 // Use the current build's manifest and emitted assets, not a chunk basename.
 const assets=new Set((await readdir('dist/client/assets')).map(name=>'/assets/'+name));
 for(const candidate of new Set(Object.values(manifest.clientReferenceDeps).flatMap(deps=>deps.js))){
  if(!assets.has(candidate))continue;
  const code=await readFile('dist/client'+candidate,'utf8');
  if(code.includes('Opening Chat with KFM')){
   assert.equal(loader,undefined,'the current client references one chat loader');
   loader=code;
  }
 }
 assert.ok(loader,'the production client references the emitted chat loader');
 const path='/assets/'+loader.match(/import\(\x60\.\/(workspace-[^`]+\.js)\x60\)/)?.[1];
 assert.ok(!path.endsWith('undefined'),'locate actual dynamically imported workspace');
 const b=await browser(t),requests=[],held=[];
 b.listeners.add(message=>{if(message.method==='Network.requestWillBeSent')requests.push(new URL(message.params.request.url).pathname);});
 const p=await pageSession(b,width,height,{
  setup:call=>call('Fetch.enable',{patterns:[{urlPattern:origin.origin+'/api/*'},{urlPattern:origin.origin+path}]}),
  intercept:async(params)=>{if(new URL(params.request.url).pathname!==path)return false;held.push(params.requestId);return true;},
 });
 await p.open('/','1');
 assert.equal(requests.filter(url=>url===path).length,0,'initial map must not download chat implementation');
 await p.evaluate(`document.querySelector('.qwen-header-entry').focus()`);await p.key('Enter','Enter',13);
 await p.wait(`document.activeElement?.matches('[data-assistant-loading]')`,'loading chat owns requested composer focus');
 await p.key('Escape','Escape',27);
 await p.wait(`document.querySelector('#qwen-map-panel')?.hidden&&document.activeElement===document.querySelector('.qwen-header-entry')`,'closing pending chat restores header focus');
 const until=Date.now()+10000;while(!held.length&&Date.now()<until)await pause(20);assert.equal(held.length,1);
 await p.call('Fetch.continueRequest',{requestId:held[0]});await pause(250);
 assert.equal(await p.evaluate(`!!document.querySelector('#qwen-map-panel textarea')`),false,'late import does not mount closed workspace');
 await p.key('Enter','Enter',13);
 await p.wait(`document.activeElement===document.querySelector('#qwen-map-panel textarea')`,'reopen focuses loaded composer');
 await p.call('Input.insertText',{text:'Kansas river terrace notes'});
 await p.key('Escape','Escape',27);await p.wait(`document.querySelector('#qwen-map-panel')?.hidden&&document.activeElement===document.querySelector('.qwen-header-entry')`,'draft stays in closed workspace and header focus is restored');
 await p.key('Enter','Enter',13);await p.wait(`document.activeElement===document.querySelector('#qwen-map-panel textarea')`,'composer refocuses on reopen');
 assert.equal(await p.evaluate(`document.querySelector('#qwen-map-panel textarea').value`),'Kansas river terrace notes');
 assert.equal(requests.filter(url=>url===path).length,1,'reopening reuses the same module');
});

for (const moveFocus of [false, true]) {
  test(`deferred farm controls ${moveFocus ? 'preserve a newer focus choice' : 'transfer loading focus to the ready control'}`, { timeout: 60000 }, async t => {
    const b = await browser(t), held = [];
    const p = await pageSession(b, 393, 852, {
      setup: call => call('Fetch.enable', { patterns: [
        { urlPattern: origin.origin + '/api/*' },
        { urlPattern: origin.origin + '/assets/field-decision-tools-*.js' },
      ] }),
      intercept: async params => {
        if (!/\/assets\/field-decision-tools-(?!loader-)[^/]+\.js$/.test(new URL(params.request.url).pathname)) return false;
        held.push(params.requestId);
        return true;
      },
    });
    await p.open('/?motion=off'); await readyWelcome(p);
    await revealControl(p, '.topic-agriculture');
    await p.evaluate("document.querySelector('.topic-agriculture').focus()"); await p.key('Enter', 'Enter', 13);
    await p.wait("!document.querySelector('.living-welcome') && document.querySelector('.map-topic-edit')?.textContent.includes('Agriculture')", 'agriculture map opens');
    await openCategoryTool(p, 'Farm planning & markets');
    await p.wait(`document.activeElement?.matches('[data-category-tool-loading="farm-planning"]')`, 'the held loading control owns focus');
    assert.equal(held.length, 1, 'one implementation request is waiting');
    if (moveFocus) await p.evaluate("document.querySelector('.category-map-dock-close').focus()");
    await p.call('Fetch.continueRequest', { requestId: held[0] });
    await p.wait(`!!document.querySelector('summary[data-category-tool="farm-planning"]')`, 'the actual farm controls load');
    const expected = moveFocus ? '.category-map-dock-close' : 'summary[data-category-tool="farm-planning"]';
    await p.wait(`document.activeElement?.matches(${JSON.stringify(expected)})`, 'readiness respects the current focus choice');
    if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const shot = await p.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `farm-deferred-${moveFocus ? 'moved' : 'requested'}-393.png`), Buffer.from(shot.data, 'base64'));
    }
  });
}

for (const [width,height] of [[1440,900],[393,852]]) {
  test(`farm planning compares harvests and per-acre cash scenarios at ${width}x${height}`,{timeout:120000},async t=>{
    const b=await browser(t), p=await pageSession(b,width,height);
    const farmResources = () => p.evaluate(`performance.getEntriesByType('resource').filter(entry =>
      /\\/assets\\/field-decision-tools-(?!loader-)[^/]+\\.js$/.test(new URL(entry.name).pathname)
    ).length`);
    await p.open('/?motion=off');await readyWelcome(p);
    assert.equal(await farmResources(), 0, 'Explorer startup does not request farm tools');
    await revealControl(p,'.topic-agriculture');
    await p.evaluate("document.querySelector('.topic-agriculture').focus()");await p.key('Enter','Enter',13);
    await p.wait("!document.querySelector('.living-welcome') && document.querySelector('.map-topic-edit')?.textContent.includes('Agriculture')",'actual agriculture entry');
    assert.equal(await farmResources(), 0, 'opening the category keeps hidden instruments deferred');
    await openCategoryTool(p,'Farm planning & markets');
    assert.equal(await p.evaluate(`!!document.querySelector('[data-crop-map-inspector]')`),false,'the open instrument owns its crop controls without an overlapping inspector');
    await p.wait(`document.activeElement?.matches('summary[data-category-tool="farm-planning"]')`, 'the ready farm control owns keyboard focus');
    assert.equal(await farmResources(), 1, 'opening the instrument requests the implementation once');
    await droughtEnter(p,'[data-category-tool="farm-planning"]');
    const fill=async(label,value,scope='.field-tool')=>{
      const selector=JSON.stringify(label);
      await p.evaluate(`(()=>{const l=[...document.querySelectorAll(${JSON.stringify(scope+' label')})].find(n=>n.textContent.startsWith(${selector}));const input=l.querySelector('input,textarea');input.scrollIntoView({block:'center'});input.focus();input.select();})()`);
      await p.call('Input.insertText',{text:value});
    };
    await fill('My cash bid','4.5');
    await droughtEnter(p,'.field-tool details:first-of-type > summary');
    await fill('Past corn harvests','2019,50\n2020,60\n2021,70\n2022,80\n2023,90\n2024,100');
    await p.wait("document.querySelector('.field-decisions')?.textContent.includes('2025 yield baseline · 80.0 bu/ac')",'dated yield baseline');
    await p.evaluate("[...document.querySelectorAll('.field-tool button')].find(n=>n.textContent.includes('Copy baseline')).focus()");await p.key('Enter','Enter',13);
    await fill('Other costs','320');
    await p.wait("document.querySelector('.field-decisions')?.textContent.includes('Break-even $4.00/bu') && document.querySelector('.field-tool table tbody tr:nth-child(2)')?.textContent.includes('$40.00')",'cash bid and copied yield update the budget');
    assert.equal(await p.evaluate("document.querySelector('.field-tool a')?.href"),'https://www.ams.usda.gov/mnreports/ams_2886.pdf');
    await droughtEnter(p,'[data-farm-delivered-bids]');
    await fill('Shared grade','U.S. No. 2 Yellow Corn');
    await fill('Shared delivery window','January delivery');
    const offerA='.field-delivery-offer:nth-of-type(1)', offerB='.field-delivery-offer:nth-of-type(2)';
    await fill('Cash bid','5.25',offerA);
    await fill('Hauling','0.35',offerA);
    await fill('Shrink','2',offerA);
    await fill('Cash bid','5.10',offerB);
    await p.wait("document.querySelector('[data-farm-delivered-bids]').parentElement.textContent.includes('Offer B returns $0.3050 more per loaded bushel')",'lower cash bid wins after hauling and shrink');
    await fill('Shrink','101',offerA);
    assert.equal(await p.evaluate("!!document.querySelector('[data-farm-delivered-bids]').parentElement.querySelector('table')"),false,'invalid shrink clears the estimate');
    await openCategoryTool(p,'Farmers’ Almanac & frost dates');
    await droughtEnter(p,'[data-category-tool="field-almanac"]');
    const almanac = "document.querySelector('[data-category-tool=field-almanac]').parentElement";
    await p.wait(almanac+".querySelectorAll('tbody time').length>=3",'calendar renders local astronomical dates');
    assert.deepEqual(await p.evaluate("Array.from("+almanac+".querySelectorAll('a'),a=>[a.href,a.target,a.rel])"),[
      ['https://www.farmersalmanac.com/average-frost-dates#:~:text=Kansas','_blank','noreferrer'],
      ['https://www.farmersalmanac.com/calendar/gardening','_blank','noreferrer'],
    ]);
    assert.equal(await p.evaluate(almanac+".querySelector('[role=status]').textContent"),'Select a crop point to see the nearby station’s freeze dates.');
  });
}

for (const [width, height] of [[1440, 900], [390, 844], [568, 320]]) {
  test(`research pathways stay usable across subjects and browser history at ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t, 'default');
    const p = await pageSession(b, width, height);
    const pathways = researchPathways.RESEARCH_PATHWAYS;
    const card = id => `#research-pathways details[data-research-pathway="${id}"]`;
    const link = (id, href) => `${card(id)} a[href=${JSON.stringify(href)}]`;
    const noPageOverflow = () => p.evaluate(`document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1`);
    const capture = async (name, selector) => {
      if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return;
      await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start',inline:'nearest',behavior:'instant'})`);
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `${name}-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    };
    const reveal = async selector => {
      // Native fragment focus can retain its scroll position until user input.
      // Reveal pointer targets with actual wheel input at the passive margin,
      // without focusing them or changing the page's geometry or scroll rules.
      const settle = () => p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
      try {
        await settle();
        for (let step = 0; step < 40; step++) {
          const position = await p.evaluate(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),r=node?.getBoundingClientRect();return r?{top:r.top,bottom:r.bottom,height:r.height,viewport:innerHeight,bar:Math.max(0,document.querySelector('[data-site-header]')?.getBoundingClientRect().bottom??0)}:null;})()`);
          if (!position || !position.height || (position.top >= position.bar && position.bottom <= position.viewport + 1)) break;
          const distance = position.top + position.height / 2 - position.viewport / 2;
          const deltaY = Math.sign(distance) * Math.min(Math.max(Math.abs(distance), 40), Math.max(240, Math.min(position.viewport, 800)));
          await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 8, y: height / 2 });
          await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 8, y: height / 2, deltaX: 0, deltaY });
          await settle();
        }
        await p.wait(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),r=node?.getBoundingClientRect();return r&&r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`, 'uncovered Research pathway target: '+selector);
      } catch (error) {
        const geometry = await p.evaluate(`(()=>{const node=document.querySelector(${JSON.stringify(selector)}),r=node?.getBoundingClientRect(),hit=r?document.elementFromPoint(r.left+r.width/2,r.top+r.height/2):null,ancestors=[];for(let parent=node?.parentElement;parent;parent=parent.parentElement){const style=getComputedStyle(parent);ancestors.push({tag:parent.tagName,id:parent.id,className:parent.className,rect:parent.getBoundingClientRect().toJSON(),scrollTop:parent.scrollTop,scrollLeft:parent.scrollLeft,scrollWidth:parent.scrollWidth,scrollHeight:parent.scrollHeight,clientWidth:parent.clientWidth,clientHeight:parent.clientHeight,overflowX:style.overflowX,overflowY:style.overflowY});}return {selector:${JSON.stringify(selector)},url:location.href,viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY},target:r?.toJSON(),hit:hit?.outerHTML.slice(0,500),active:document.activeElement?.outerHTML.slice(0,500),ancestors};})()`);
        t.diagnostic('Research target geometry: '+JSON.stringify(geometry));
        if (process.env.KFM_WORKSPACE_SCREENSHOTS) {
          try {
            await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
            const name = `research-unreachable-${width}x${height}-${selector.replace(/[^a-z0-9-]/gi, '_').slice(0, 120)}`;
            const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, name+'.png'), Buffer.from(shot.data, 'base64'));
            await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, name+'.json'), JSON.stringify(geometry, null, 2));
          } catch (captureError) { t.diagnostic('Research failure capture unavailable: '+String(captureError)); }
        }
        throw new Error(error.message+'; Research target geometry: '+JSON.stringify(geometry), { cause: error });
      }
      return p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    };
    const enter = async selector => {
      // Native focus scrolls a keyboard target into view, as Tab navigation does.
      await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
      await reveal(selector);
      await p.key('Enter', 'Enter', 13);
    };
    const click = async selector => {
      const point = await reveal(selector);
      for (const type of ['mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', {
        type, x: point.x, y: point.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1,
      });
    };
    const assertSelection = async pathway => {
      const selected = pathway.sourceIds.join(',');
      await p.wait(`location.pathname==='/science' && new URLSearchParams(location.search).get('compare')===${JSON.stringify(selected)} && !!document.querySelector('[aria-label="Selected source comparison"]')`, 'the selected pathway restores its exact registered sources');
      const comparison = await p.evaluate(`(() => {const region=document.querySelector('[aria-label="Selected source comparison"]'),rows=[...region.querySelectorAll('tbody tr')],values=label=>rows.find(row=>row.querySelector('th')?.textContent===label)?.querySelectorAll('td');return {columns:region.querySelectorAll('thead th').length-1,limits:[...values('Scientific limits')??[]].map(cell=>cell.textContent),dates:[...values('Time & freshness')??[]].map(cell=>cell.textContent),attribution:[...values('Attribution & reuse')??[]].map(cell=>cell.textContent),map:[...document.querySelectorAll('#comparison a')].find(anchor=>anchor.textContent.includes('Explore selected sources on the map'))?.getAttribute('href')};})()`);
      assert.equal(comparison.columns, pathway.sourceIds.length, 'the comparison contains only this pathway\'s sources');
      assert.equal(comparison.limits.length, pathway.sourceIds.length);
      assert.equal(comparison.dates.length, pathway.sourceIds.length);
      assert.equal(comparison.attribution.length, pathway.sourceIds.length);
      assert.ok(comparison.limits.every(value => value.trim().length >= 40), 'every source retains its scientific limitations');
      assert.ok(comparison.dates.every(value => value.trim().length > 0), 'every source retains its own clock');
      assert.ok(comparison.attribution.every(value => value.trim().length > 0), 'every source retains its reuse credit');
      const map = new URL(comparison.map, origin);
      assert.deepEqual(map.searchParams.get('ctx').split(','), pathway.sourceIds, 'map handoff retains exactly the selected source IDs');
      assert.equal(map.searchParams.get('layerView'), 'selected');
      assert.equal(await noPageOverflow(), true, 'wide source comparisons scroll inside their own region');
    };

    await p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.call('Page.navigate', { url: new URL('/research#research-pathways', origin).href });
    await p.wait(`document.querySelector('#research-pathways-title')?.textContent==='Start from a subject' && document.querySelectorAll('#research-pathways details[data-research-pathway]').length===8`, 'all eight research subjects render');
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('#research-pathways details[data-research-pathway]')].map(article=>article.dataset.researchPathway)`), pathways.map(pathway => pathway.id));
    assert.equal(await noPageOverflow(), true, 'the Research page stays inside the viewport');
    for (const pathway of pathways) {
      await enter(`${card(pathway.id)} > summary`);
      const actual = await p.evaluate(`(() => {const article=document.querySelector(${JSON.stringify(card(pathway.id))}),visible=[...article.querySelectorAll('p')].filter(node=>node.checkVisibility()).map(node=>node.textContent).join(' ');return {title:article.querySelector('h3')?.textContent,open:article.open,visible,tools:[...article.querySelectorAll('ul[aria-label] a')].map(anchor=>anchor.getAttribute('href')),comparison:article.querySelector(':scope details a')?.getAttribute('href')};})()`);
      assert.equal(actual.title, pathway.title);
      assert.equal(actual.open, true, 'the subject opens from the keyboard');
      assert.ok(actual.visible.includes(pathway.scope), `${pathway.id} keeps its geographic and temporal scope visible`);
      assert.ok(actual.visible.includes(pathway.boundary), `${pathway.id} keeps its scientific boundary visible`);
      assert.deepEqual(actual.tools, pathway.tools.map(tool => tool.href));
      assert.equal(actual.comparison, researchPathways.pathwayComparisonHref(pathway));
      for (const tool of pathway.tools) {
        const selector = link(pathway.id, tool.href);
        await reveal(selector);
        assert.equal(await p.evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return r.width>=44&&r.height>=44;})()`), true, `${pathway.id} tool meets the touch target`);
      }
      await reveal(`${card(pathway.id)} details > summary`);
      await enter(`${card(pathway.id)} > summary`);
    }
    await capture('research-pathways', '#research-pathways');

    // A related link opens the subject it names and moves keyboard focus there.
    await enter(`${card('ecology')} > summary`);
    const ecology = pathways.find(pathway => pathway.id === 'ecology');
    const related = ecology.connections[0];
    await enter(link('ecology', '#research-' + related));
    await p.wait(`location.hash===${JSON.stringify('#research-' + related)} && document.activeElement===document.querySelector(${JSON.stringify(card(related) + '[open] > summary')})`, 'a cross-discipline connection focuses its real destination');

    for (const id of ['water', 'infrastructure']) {
      const pathway = pathways.find(item => item.id === id);
      if (!await p.evaluate(`document.querySelector(${JSON.stringify(card(id))}).open`)) await enter(`${card(id)} > summary`);
      const summary = `${card(id)} details > summary`;
      await enter(summary);
      await p.wait(`document.querySelector(${JSON.stringify(card(id) + ' details')}).open`, 'native source context opens');
      await click(link(id, researchPathways.pathwayComparisonHref(pathway)));
      await assertSelection(pathway);
    }

    const selected = pathways.find(pathway => pathway.id === 'infrastructure');
    const search = '#source-catalog input[type="search"]';
    await reveal(search);
    await p.evaluate(`document.querySelector(${JSON.stringify(search)}).focus()`);
    await p.call('Input.insertText', { text: 'water' });
    await p.wait(`new URLSearchParams(location.search).get('q')==='water'`, 'native search updates the shareable Research URL');
    const shared = await p.evaluate('location.href');
    await p.call('Page.reload');
    await p.wait(`document.querySelector(${JSON.stringify(search)})?.value==='water'`, 'a shared reload restores the search field');
    await assertSelection(selected);
    await capture('research-comparison', '#comparison');

    // Follow a real local tool, then reuse the prior Research history entry.
    const tool = selected.tools[0];
    const destination = new URL(tool.href, origin);
    const storyId = destination.searchParams.get('story');
    const destinationReady = `location.pathname===${JSON.stringify(destination.pathname)} && location.search===${JSON.stringify(destination.search)} && ${storyId ? `!!document.querySelector(${JSON.stringify('.story-lab[data-story="' + storyId + '"] #story-lab-title')})` : "!!document.querySelector('main')"}`;
    const selector = link(selected.id, tool.href);
    if (!await p.evaluate(`document.querySelector(${JSON.stringify(card(selected.id))}).open`)) await enter(`${card(selected.id)} > summary`);
    await p.key('Tab', 'Tab', 9);
    await reveal(selector);
    await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus({preventScroll:true})`);
    assert.equal(await p.evaluate(`document.activeElement?.matches(${JSON.stringify(selector + ':focus-visible')})`), true, 'the named tool has visible keyboard focus');
    await p.key('Enter', 'Enter', 13);
    await p.wait(destinationReady, 'the named local tool opens through its real link');
    await p.evaluate('history.back()');
    await p.wait(`location.href===${JSON.stringify(shared)} && document.querySelector(${JSON.stringify(search)})?.value==='water'`, 'Back restores the existing shared Research state');
    await assertSelection(selected);
    await p.evaluate('history.forward()');
    await p.wait(destinationReady, 'Forward returns to the same local tool');
    await p.evaluate('history.back()');
    await p.wait(`location.href===${JSON.stringify(shared)} && document.querySelector(${JSON.stringify(search)})?.value==='water'`, 'a second Back preserves the search and selection');
    await assertSelection(selected);

    // Follow Geology into the real, hash-verified public earthquake snapshot.
    // Expected readings come from the shipping records, not invented fixtures.
    const quakeTool = pathways.find(pathway => pathway.id === 'geology').tools.find(entry => entry.href === '/labs/earthquakes');
    assert.ok(quakeTool, 'Geology exposes the working Earthquake Catalog Lab');
    const snapshot = PUBLIC_LAB_SNAPSHOTS['shaking-ground'];
    const bytes = await readFile(new URL(`../public${snapshot.path}`, import.meta.url));
    assert.equal(bytes.byteLength, snapshot.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), snapshot.sha256);
    const quakeBundle = JSON.parse(bytes);
    assert.equal(quakeBundle.data.records.length, snapshot.records);
    const periods = [{ start: 2014, end: 2017, label: '2014–2017' }, { start: 2022, end: 2025, label: '2022–2025' }];
    const expectedQuakes = minimum => periods.map(period => {
      const records = quakeBundle.data.records.filter(record => record.year >= period.start && record.year <= period.end && Number.isFinite(record.magnitude) && record.magnitude >= minimum && Number.isFinite(record.latitude) && Number.isFinite(record.longitude));
      return { period: period.label, count: records.length, rate: records.length / 4, years: Array.from({ length: 4 }, (_, index) => records.filter(record => record.year === period.start + index).length) };
    });
    const assertQuakes = async minimum => {
      const actual = await p.evaluate(`(() => {const number=text=>Number(text.replaceAll(',',''));return [...document.querySelectorAll('article[data-period]')].map(article=>({period:article.querySelector('h3').textContent,count:Number(article.querySelector('p:nth-of-type(2)').textContent.split(' ')[0].replaceAll(',','')),rate:number(article.querySelector('p strong').textContent),years:[...article.querySelectorAll('dl dd')].map(cell=>number(cell.textContent))}));})()`);
      assert.deepEqual(actual, expectedQuakes(minimum), 'period summaries retain the exact selected counts, rates and years from the shipping snapshot');
      assert.equal(await noPageOverflow(), true, 'the earthquake tool and its tables stay inside the viewport');
    };
    await enter(`${card('geology')} > summary`);
    await click(link('geology', quakeTool.href));
    await p.wait(`location.pathname==='/labs/earthquakes' && document.querySelectorAll('article[data-period]').length===2 && document.querySelector('canvas[aria-label^="Historical earthquake epicenters"]') && document.querySelector('#quake-threshold')?.value==='2.5'`, 'the Geology tool loads two complete historical periods and their actual source map');

    // The comparison waits in closed parts below the picture.
    await p.evaluate(`document.querySelectorAll('main details').forEach(part=>{part.open=true;})`);
    // Verify visitor scrolling before any programmatic reveal on this route.
    const scrollPosition = `Math.max(scrollY,document.documentElement.scrollTop,document.body.scrollTop,document.querySelector('main').scrollTop)`;
    const beforeWheel = await p.evaluate(scrollPosition);
    await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 8, y: height / 2 });
    await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 8, y: height / 2, deltaX: 0, deltaY: 240 });
    await p.wait(`${scrollPosition}>${beforeWheel}+10`, 'a native wheel scroll advances the earthquake page at its passive margin');
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('[aria-labelledby="compare-title"] select')].map(select=>select.value)`), ['2014', '2022']);
    assert.equal(await p.evaluate(`document.querySelector('#quake-threshold').getAttribute('aria-valuetext')`), 'Magnitude 2.5 or greater');
    assert.equal(await p.evaluate(`[...document.querySelectorAll('[aria-labelledby="catalog-method"] a')].some(anchor=>anchor.href===${JSON.stringify(quakeBundle.data.sourceSnapshot.url)})`), true, 'the visible method links to the original USGS source query');
    await assertQuakes(2.5);
    const map = '[aria-labelledby="catalog-map"] canvas[role="img"]';
    await p.evaluate(`document.querySelector(${JSON.stringify(map)}).scrollIntoView({block:'center',behavior:'instant'})`);
    await p.wait(`(()=>{const canvas=document.querySelector(${JSON.stringify(map)}),context=canvas?.getContext('2d');if(!context||!canvas.width||!canvas.height)return false;const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;for(let index=0;index<pixels.length;index+=4)if(pixels[index+3]>0&&pixels[index]>pixels[index+1]&&pixels[index+1]>pixels[index+2])return true;return false;})()`, 'the real historical map paints warm first-period epicenter symbols');
    await capture('research-earthquake-map', '[aria-labelledby="catalog-map"]');
    await capture('research-earthquake', '[aria-labelledby="compare-title"]');
    await reveal('#quake-threshold');
    await p.evaluate(`document.querySelector('#quake-threshold').focus({preventScroll:true})`);
    await p.key('End', 'End', 35);
    await p.wait(`document.querySelector('#quake-threshold')?.value==='5' && document.querySelector('#quake-threshold').getAttribute('aria-valuetext')==='Magnitude 5.0 or greater' && new URLSearchParams(location.search).get('mag')==='5'`, 'native range End raises the inclusive magnitude threshold to five');
    await assertQuakes(5);
    await p.key('ArrowLeft', 'ArrowLeft', 37);
    await p.wait(`document.querySelector('#quake-threshold')?.value==='4.9' && new URLSearchParams(location.search).get('mag')==='4.9'`, 'the native range also lowers the threshold by its declared step');
    await assertQuakes(4.9);
  });
}

for (const [width, height] of [[1440, 900], [320, 720]]) {
  test(`science navigation is direct from welcome and Explorer on ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t, 'default');
    const p = await pageSession(b, width, height);
    const verifyScience = () => p.wait(`location.pathname==='/science' && document.querySelector('main h1')?.textContent.trim()==='Labs'`, 'Labs opened');
    const openScience = async selector => {
      await visibleTargetPoint(p, selector);
      await p.key('Tab', 'Tab', 9);
      await p.evaluate(`document.querySelector('${selector}').focus({preventScroll:true})`);
      assert.equal(await p.evaluate(`document.activeElement?.matches('${selector}:focus-visible')`), true, 'the direct entry has visible keyboard focus');
      await p.key('Enter', 'Enter', 13);
      const labs = '[data-site-panel] a[href="/science"]';
      await p.wait(`document.querySelector('${labs}')`, 'the shared menu opens over the map');
      await p.evaluate(`document.querySelector('${labs}').focus()`); await p.key('Enter', 'Enter', 13);
      await verifyScience();
    };
    await p.open('/?motion=off');
    await readyWelcome(p);
    await revealControl(p, '.topic-workspace');
    await p.key('Tab','Tab',9);
    await p.evaluate(`document.querySelector('.topic-workspace').focus({preventScroll:true})`);
    assert.equal(await p.evaluate(`document.activeElement?.matches('.topic-workspace:focus-visible')`),true,'the primary research action has visible keyboard focus');
    await p.key('Enter','Enter',13);
    await p.wait(`location.pathname==='/compare'&&document.querySelector('main h1')?.textContent==='Compare'&&!!document.querySelector('select[aria-label="First county"]')`,'the homepage research action opens the working county comparison directly');

    await p.open('/?motion=off', '1');
    const entry = '.atlas-scope-strip [data-site-menu]';
    await p.wait(`!document.querySelector('.living-welcome') && document.querySelector('${entry}')?.getBoundingClientRect().width>=44`, 'an undismissed Explorer entry meets the touch target');
    if (width < 761) {
      const actions = await p.evaluate(`[...document.querySelector('.map-mobile-actions').children].map(action=>action.getBoundingClientRect().width)`);
      assert.ok(actions.every(size => size >= 44), 'compact navigation keeps every action at least 44px wide');
    }
    await openScience(entry);
    // Arriving from the map puts the new page back at its top a moment after it is drawn, so bring the link into view until it stays there.
    const everyLab = `document.querySelector('main a[href="/science?show=all"]')`;
    await p.wait(`(()=>{const link=${everyLab};if(!link)return false;const box=link.getBoundingClientRect();if(box.top>=0&&box.bottom<=innerHeight&&link.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)))return true;link.scrollIntoView({block:'center',behavior:'instant'});return false;})()`, 'the link to every lab is in view');
    await p.evaluate(`${everyLab}.focus()`); await p.key('Enter', 'Enter', 13);

    const search = `[...document.querySelectorAll('input[type="search"]')].find(input=>input.getAttribute('aria-label')==='Search labs'||[...input.labels].some(label=>label.textContent.trim()==='Search labs'))`;
    await p.wait(search, 'the Labs search field has its visible label');
    await p.evaluate(`(() => {const field=${search};field.scrollIntoView({block:'center'});field.focus();})()`);
    await p.call('Input.insertText', { text: 'river flow' });
    await p.wait(`[...document.querySelectorAll('main a')].some(link=>link.checkVisibility()&&/river flow/i.test(link.textContent))`, 'search exposes a visible River Flow tool link');
    assert.equal(await p.evaluate(`document.documentElement.scrollWidth > innerWidth + 1`), false, 'the directory stays inside the viewport');
  });
}

for (const [width, height] of [[1440, 900], [393, 852]]) {
  test(`science comparison loads verified data and exports on ${width}x${height}`, { timeout: 90000 }, async t => {
    const b = await browser(t, 'default');
    const p = await pageSession(b, width, height);
    const requests = [];
    b.listeners.add(message => {
      if (message.method === 'Network.requestWillBeSent') {
        const url = new URL(message.params.request.url);
        if (url.origin === origin.origin && url.pathname.startsWith('/science-data/')) requests.push(url.pathname);
      }
    });
    await p.call('Page.navigate', { url: new URL('/science', origin).href });
    await p.wait(`document.querySelector('main a[href="/compare"]')`, 'Labs leads on to the comparison');
    await p.call('Page.navigate', { url: new URL('/science/compare?year=2023&compare=2022', origin).href });
    const referenceYear = 'document.querySelector(\'section[aria-label="Comparison settings"] select\')';
    await p.wait(`document.querySelector('#comparison-results') && ${referenceYear}.value==='2023'`, 'an address sent before the tools were joined still opens its two years');
    assert.equal(await p.evaluate(`location.pathname + location.search`), '/compare?what=years&year=2023&compare=2022');
    await droughtEnter(p, '#comparison-days > summary');
    await p.wait(`document.querySelector('#comparison-days [data-coverage]')`, 'the missing days open below the answer');
    assert.equal(await p.evaluate(`document.querySelectorAll('main article').length`), 4);
    assert.equal(await p.evaluate(`document.querySelector('main article').textContent.includes('695.1')`), true);
    assert.equal(await p.evaluate(`document.querySelectorAll('section[aria-labelledby="comparison-coverage"] [data-coverage]').length`), 48);
    assert.ok(await p.evaluate(`document.querySelectorAll('[data-coverage="partial"]').length > 0`), 'coverage highlights incomplete months');
    await p.evaluate(`document.querySelector('a[href="#comparison-air"]').click()`);
    await p.wait(`location.hash==='#comparison-air' && Math.max(scrollY, document.body.scrollTop) > 0`, 'the coverage link scrolls to the air quality card');
    assert.equal(new Set(requests).size, 4, 'four distinct bundled snapshots');
    const reads = requests.length;

    const airTable = 'article[aria-labelledby="comparison-air"] details:first-of-type > summary';
    await droughtEnter(p, airTable);
    assert.equal(await p.evaluate(`document.querySelector('article[aria-labelledby="comparison-air"] tbody tr:nth-child(8)').textContent.includes('16 of 31 days')`), true);
    assert.equal(await p.evaluate('document.documentElement.scrollWidth > innerWidth + 1'), false);

    await p.evaluate(`(() => {const field=${referenceYear};field.value='2025';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await p.wait(`location.search==='?what=years&year=2025&compare=2022' && document.querySelector('main article').textContent.includes('795.7')`, 'comparison recomputes with a new year');
    assert.equal(requests.length, reads, 'changing years reuses verified content');
    assert.equal(await p.evaluate(`document.querySelector('article[aria-labelledby="comparison-air"] footer a').getAttribute('href')`), '/labs/daily-air-quality?county=20177&year=2025');

    const comparisonYear = 'section[aria-label="Comparison settings"] > label:nth-of-type(2) select';
    await visibleTargetPoint(p, comparisonYear);
    await p.evaluate(`document.querySelector(${JSON.stringify(comparisonYear)}).focus()`);
    await p.key('ArrowUp', 'ArrowUp', 38);
    await p.key('ArrowUp', 'ArrowUp', 38);
    await p.wait(`location.search==='?what=years&year=2025&compare=2024' && document.querySelector(${JSON.stringify(comparisonYear)}).value==='2024'`, 'native keys choose the comparison year');
    const download = async format => {
      const [selector, words] = format === 'JSON' ? ['#comparison-interpretation button', 'Download every figure and step'] : ['[aria-label="Take it with you"] button:nth-child(2)', 'Download the figures'];
      if (format === 'JSON' && !await p.evaluate(`document.querySelector('#comparison-interpretation').open`)) await droughtEnter(p, '#comparison-interpretation > summary');
      await p.wait(`document.querySelector(${JSON.stringify(selector)})`, 'the download is on the page');
      assert.equal(await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`), words);
      await droughtEnter(p, selector);
    };
    const downloads = await mkdtemp(join(tmpdir(), 'kfm-comparison-download-'));
    t.after(() => rm(downloads, { recursive: true, force: true }));
    const nativeDownloads=await createCompletedDownloadReader(b,downloads);t.after(()=>nativeDownloads.dispose());
    await download('JSON');
    const report=JSON.parse(await nativeDownloads.read('kfm-science-comparison-2025-vs-2024.json'));
    assert.deepEqual(report?.selection, { year: 2025, compareYear: 2024 });
    assert.deepEqual(report.changeDirection, { fromYear: 2024, toYear: 2025, method: 'selected-minus-comparison' });
    assert.equal(report.series.length, 4);
    assert.ok(report.series.every(metric => /^[a-f0-9]{64}$/.test(metric.display.sha256)));
    assert.deepEqual(report.series.find(metric => metric.id === 'climate').annual.change,
      { value: null, unit: 'mm', coverage: 'partial' });
    const drought = report.series.find(metric => metric.id === 'drought');
    assert.deepEqual(drought.annual.change, { value: -99.88, unit: 'percentage points', coverage: 'complete' });
    assert.deepEqual(drought.monthly.find(pair => pair.month === 2).change,
      { value: 0, unit: 'percentage points', coverage: 'complete' });
    assert.deepEqual([drought.annual.selected.expected, drought.annual.comparison.expected], [52, 53]);

    await download('CSV');
    const csv = scienceFollowupCsv(await nativeDownloads.read('kfm-science-comparison-2025-vs-2024.csv'));
    assert.equal(csv.length, 104, 'four indicators retain both year roles for thirteen periods');
    for (const row of csv) {
      const metric = report.series.find(metric => metric.id === row.metric_id);
      const pair = row.period === 'annual' ? metric.annual : metric.monthly.find(pair => pair.month === Number(row.calendar_month));
      assert.equal(row.change_from_year, '2024');
      assert.equal(row.change_to_year, '2025');
      assert.equal(row.change_method, 'selected-minus-comparison');
      assert.equal(row.change_value, pair.change.value === null ? '' : String(pair.change.value));
      assert.equal(row.change_unit, pair.change.unit);
      assert.equal(row.change_coverage, pair.change.coverage);
      assert.equal(row.snapshot_sha256, metric.display.sha256);
      assert.deepEqual(JSON.parse(row.change_provider_sources_json), metric.sources);
    }

    const referenceSelector = 'section[aria-label="Comparison settings"] > label:first-of-type select';
    await visibleTargetPoint(p, referenceSelector);
    await p.evaluate(`document.querySelector(${JSON.stringify(referenceSelector)}).focus()`);
    await p.key('ArrowDown', 'ArrowDown', 40);
    await p.wait(`location.search==='?what=years&year=2024&compare=2025'`, 'choosing the other active year reverses the comparison');
    await download('JSON');
    const reversed = JSON.parse(await nativeDownloads.read('kfm-science-comparison-2024-vs-2025.json'));
    assert.deepEqual(reversed.changeDirection, { fromYear: 2025, toYear: 2024, method: 'selected-minus-comparison' });
    assert.deepEqual(reversed.series.find(metric => metric.id === 'drought').annual.change,
      { value: 99.88, unit: 'percentage points', coverage: 'complete' });
    await download('CSV');
    const reversedCsv = scienceFollowupCsv(await nativeDownloads.read('kfm-science-comparison-2024-vs-2025.csv'));
    assert.equal(reversedCsv.length, 104);
    const reversedAnnualDrought = reversedCsv.filter(row => row.metric_id === 'drought' && row.period === 'annual');
    assert.equal(reversedAnnualDrought.length, 2, 'both year roles carry the same reversed change');
    for (const row of reversedAnnualDrought) {
      assert.equal(row.change_from_year, '2025');
      assert.equal(row.change_to_year, '2024');
      assert.equal(row.change_value, '99.88');
      assert.equal(row.change_unit, 'percentage points');
    }
    await visibleTargetPoint(p, referenceSelector);
    await p.evaluate(`document.querySelector(${JSON.stringify(referenceSelector)}).focus()`);
    await p.key('ArrowUp', 'ArrowUp', 38);
    await p.wait(`location.search==='?what=years&year=2025&compare=2024'`, 'native keys restore the forward pair');
    assert.equal(requests.length, reads, 'downloads and year reversal reuse the four verified snapshots');
    await p.evaluate(`document.querySelector('#comparison-results').scrollIntoView({block:'start',behavior:'instant'})`);
    await labsScrollEvidence(p, `science-comparison-downloads-${width}`, {
      boundary: 'Local Chromium and checked-in provider-context snapshots; not provider, physical-device or deployed acceptance.',
      width, height, selection: report.selection, changeDirection: report.changeDirection,
      csvDataRows: csv.length, reversedCsvDataRows: reversedCsv.length,
      displayIdentities: report.series.map(metric => ({ id: metric.id, ...metric.display })),
    });

    const place = `[...document.querySelectorAll('section[aria-label="Comparison settings"] select')].find(select=>select.labels[0]?.textContent.startsWith('Where'))`;
    await p.evaluate(`(() => {const field=${place};field.value='wichita';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await p.wait(`location.search.includes('place=wichita') && document.querySelector('#comparison-results') && document.querySelector('article[aria-labelledby="comparison-air"] footer a')?.getAttribute('href')==='/labs/daily-air-quality?county=20173&year=2025'`, 'the Wichita report links to Sedgwick County observations');
    assert.equal(requests.length - reads, 2, 'a new area only reads its two location-specific snapshots');
    await p.evaluate(`history.back()`);
    await p.wait(`!location.search.includes('place=') && (${place}).value==='topeka' && document.querySelector('article[aria-labelledby="comparison-air"] footer a')?.getAttribute('href')==='/labs/daily-air-quality?county=20177&year=2025'`, 'Back restores the previously verified area');
    assert.equal(requests.length - reads, 2, 'Back reuses the previous location snapshots');
  });
}

// These follow-ups use the same isolated production browser as the other
// journeys. Scientific expectations come from the exact public source bytes.
async function scienceFollowup(t, width, height, networkOptions) {
  const b = await browser(t, 'default'), p = await pageSession(b, width, height, networkOptions);
  const focus = async expression => {
    await p.wait(`!!(${expression})`, 'the labelled native control exists');
    await p.key('Tab', 'Tab', 9);
    await p.evaluate(`(()=>{const e=${expression};e.focus({preventScroll:true});e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})()`);
    await p.wait(`(()=>{const e=${expression},r=e.getBoundingClientRect();return document.activeElement===e&&r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`, 'the native control is focused, visible and uncovered');
  };
  const enter = async expression => { await focus(expression); await p.key('Enter', 'Enter', 13); };
  const fill = async (expression, value) => {
    await focus(expression); await p.key('a', 'KeyA', 65, 2);
    await p.call('Input.insertText', { text: value }); await p.key('Tab', 'Tab', 9);
  };
  const select = async (expression, value) => {
    await focus(expression);
    const options = await p.evaluate(`[...(${expression}).options].map(option=>option.value)`);
    const index = options.indexOf(String(value)); assert.ok(index >= 0, 'the selection is a real offered option');
    await p.key('Home', 'Home', 36);
    for (let at = 0; at < index; at++) await p.key('ArrowDown', 'ArrowDown', 40);
    await p.wait(`(${expression}).value===${JSON.stringify(String(value))}`, 'native select keys choose the requested source setting');
  };
  const capture = async (label, selector) => {
    if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return;
    if (selector) await p.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'start',behavior:'instant'})`);
    await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
    const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `${label}-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
  };
  const downloads = await mkdtemp(join(tmpdir(), 'kfm-science-followup-'));
  t.after(() => rm(downloads, { recursive: true, force: true }));
  const nativeDownloads=await createCompletedDownloadReader(b,downloads);t.after(()=>nativeDownloads.dispose());
  const downloaded=filename=>nativeDownloads.read(filename);
  return { p, focus, enter, fill, select, capture, downloaded, downloadPath: downloads };
}

for (const [width,height] of [[1440,900],[390,844]]) {
  test(`native science notebook: six tools, notes, source-bound reopen and portable import at ${width}x${height}`, {timeout:180000}, t =>
    nativeScienceNotebookBrowser(t,{scienceFollowup,origin,width,height}));
}

function scienceFollowupCsv(text) {
  const rows = [], row = []; let value = '', quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') { if (quoted && text[index + 1] === '"') { value += '"'; index++; } else quoted = !quoted; }
    else if (!quoted && (char === ',' || char === '\n')) { row.push(value); value = ''; if (char === '\n') { rows.push([...row]); row.length = 0; } }
    else if (char !== '\r' || quoted) value += char;
  }
  assert.equal(quoted, false, 'the actual CSV has complete quoted cells');
  if (row.length || value) rows.push([...row, value]);
  const [headers, ...records] = rows;
  return records.map(cells => { assert.equal(cells.length, headers.length); return Object.fromEntries(headers.map((key, index) => [key, cells[index]])); });
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`earthquake investigation: a real event, native map controls, sharing and history replay at ${width}x${height}`, { timeout: 90000 }, async t => {
    const manifest = PUBLIC_LAB_SNAPSHOTS['shaking-ground'], bytes = await readFile('public' + manifest.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
    const source = JSON.parse(bytes).data.records.find(row => row.id === 'us7000la9a');
    assert.equal(source.name, '4 km NW of Bennington, Kansas'); assert.equal(source.magnitude, 4);
    const { p, focus, enter, select, capture, downloaded } = await scienceFollowup(t, width, height);
    const field = label => `[...document.querySelectorAll('main select')].find(node=>node.labels?.[0]?.textContent.trim().startsWith(${JSON.stringify(label)}))`;
    const button = label => `[...document.querySelectorAll('main button')].find(node=>node.textContent.trim()===${JSON.stringify(label)})`;
    const focused = `document.querySelector('#catalog-map')?.closest('section').querySelector('[role="status"] a')`;
    await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('Test clipboard denial')}}});` });
    try {
      const shared = new URL('/labs/earthquakes?first=2014&second=2022&mag=3&layer=1&event=us7000la9a#catalog-map', origin).href;
      await p.call('Page.navigate', { url: shared });
      await p.wait(`document.querySelector('[aria-label="Map legend"]')?.checkVisibility()`, 'a link to one earthquake opens the part with its map');
      await p.evaluate(`document.querySelectorAll('main details').forEach(part=>{part.open=true;})`);
      assert.equal(await p.evaluate(`(${field('Map layer')}).value`), '1', 'the shared layer is restored instead of resetting to both periods');
      await p.wait(`(${focused})?.getAttribute('href')===${JSON.stringify(source.url)}`, 'the linked event resolves to the real filtered source record');
      assert.ok(await p.evaluate(`(${focused}).parentElement.textContent.includes('2023-11-11 UTC · M 4')`));

      await select(field('Map layer'), '0');
      await p.wait(`!new URLSearchParams(location.search).has('event')&&!(${focused})`, 'changing the displayed period clears the old highlight');
      await select(field('Records from period'), '1');
      await enter(`document.querySelector('[aria-label="Earthquake catalog records"] a[href="${source.url}"]').closest('tr').querySelector('button')`);
      await p.wait(`(${field('Map layer')}).value==='1'&&new URLSearchParams(location.search).get('event')==='us7000la9a'&&(${focused})?.getAttribute('href')===${JSON.stringify(source.url)}`, 'Locate reveals and saves the selected event’s actual period');
      await enter(button('Copy view link'));
      await p.wait(`!!document.querySelector('[aria-label="Earthquake view link"]')`, 'clipboard refusal exposes a selectable link');
      const copied = await p.evaluate(`document.querySelector('[aria-label="Earthquake view link"]').value`);
      assert.equal(copied, shared);
      assert.equal(await p.evaluate(`document.querySelector('[aria-label="Earthquake view link"]').readOnly`), true);
      await capture('earthquake-share-fallback', '[aria-labelledby="compare-title"]');

      await p.call('Page.reload');
      await p.wait(`(${focused})?.getAttribute('href')===${JSON.stringify(source.url)}&&(${field('Map layer')}).value==='1'`, 'reload restores the layer and source event');
      await capture('earthquake-highlighted-event', '[aria-labelledby="catalog-map"]');
      await select(field('Map layer'), 'both');
      await p.wait(`!(${focused})&&(${field('Map layer')}).value==='both'`, 'both periods can be inspected without the former highlight');
      await p.evaluate('history.back()');
      await p.wait(`(${focused})?.getAttribute('href')===${JSON.stringify(source.url)}&&(${field('Map layer')}).value==='1'`, 'Back restores the focused comparison');
      await p.evaluate('history.forward()');
      await p.wait(`!(${focused})&&(${field('Map layer')}).value==='both'`, 'Forward restores the cleared comparison');
      await enter(button('Download selected records'));
      const rows = scienceFollowupCsv(await downloaded('kansas-earthquake-catalog-2014-2022-M3.0.csv'));
      const expected = JSON.parse(bytes).data.records.filter(row => ((row.year >= 2014 && row.year <= 2017) || (row.year >= 2022 && row.year <= 2025)) && row.magnitude >= 3);
      assert.equal(rows.length, expected.length);
      assert.deepEqual(rows.map(row => row.event_id).sort(), expected.map(row => row.id).sort(), 'view restoration preserves the actual export population');

      await enter(`[...document.querySelectorAll('[aria-labelledby="threshold-chart"] button')].find(node=>node.textContent.trim()==='M 4.0')`);
      await focus(field('First period')); await p.key('ArrowDown', 'ArrowDown', 40);
      await p.wait(`new URLSearchParams(location.search).get('first')==='2018'&&document.querySelector('#quake-threshold').value==='4'`, 'native period and magnitude changes save the new comparison');
      await p.evaluate('history.back()');
      await p.wait(`(${field('First period')}).value==='2014'&&document.querySelector('#quake-threshold').value==='4'`, 'Back restores the previous period without losing its threshold');
      await p.evaluate('history.back()');
      await p.wait(`document.querySelector('#quake-threshold').value==='3'`, 'Back also restores the previous magnitude threshold');

      await p.call('Page.navigate', { url: shared.replace('mag=3', 'mag=4.1') });
      await p.wait(`document.querySelector('#catalog-map')?.closest('section').textContent.includes('The linked event is outside this view')`, 'an event below the threshold is explained rather than highlighted');
      // The page opens the linked part and brings it into view a frame after its records arrive. Let that finish before moving to a button.
      await p.wait(`(()=>{const top=document.querySelector('#catalog-map').getBoundingClientRect().top;return top>=-1&&top<innerHeight;})()`, 'the linked map is brought into view');
      assert.equal(await p.evaluate(`!!(${focused})`), false);
      await enter(button('Copy view link'));
      await p.wait(`!!document.querySelector('[aria-label="Earthquake view link"]')`, 'the resolved view remains shareable');
      assert.equal(await p.evaluate(`new URL(document.querySelector('[aria-label="Earthquake view link"]').value).searchParams.has('event')`), false, 'an unresolved event is not propagated as a valid highlight');
      assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), false);
      await capture('earthquake-outside-view', '[aria-labelledby="catalog-map"]');
    } catch (error) { await capture('earthquake-investigation-failure').catch(() => {}); throw error; }
  });
}

test('science follow-up: Heat & Rain reopens the inspected day, chart and corn window on 390x844', { timeout: 90000 }, async t => {
  const manifest = JSON.parse(await readFile('app/labs/heat-and-rain/snapshot-manifest.json', 'utf8'));
  const descriptor = manifest.stations.find(station => /WICHITA/.test(station.name));
  const bytes = await readFile('public' + descriptor.url);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), descriptor.sha256);
  const snapshot = JSON.parse(bytes), from = '2024-02-28', to = '2024-03-02';
  const cornDays = snapshot.records.filter(day => day.date >= from && day.date <= to);
  assert.equal(cornDays.length, 4);
  for (const day of cornDays) for (const key of ['tmax', 'tmin']) assert.deepEqual(day[key].slice(1), ['', '', 'W'], 'this independent GDD expectation uses qualified NOAA readings');
  const gdd = cornDays.reduce((sum, day) => sum + (Math.min(30, Math.max(10, day.tmax[0] / 10)) + Math.min(30, Math.max(10, day.tmin[0] / 10))) / 2 - 10, 0);
  const { p, enter, select, capture, downloaded } = await scienceFollowup(t, 390, 844);
  const button = label => `[...document.querySelectorAll('main button')].find(button=>button.textContent.trim()===${JSON.stringify(label)})`;
  const corn = '[aria-labelledby="corn-heat-heading"]';
  const path = `/labs/heat-and-rain?station=${descriptor.id}&year=2024&month=2&units=metric&heat=32.2&wet=1&date=${from}&view=frost&cornFrom=${from}&cornTo=${to}`;
  const assertView = async (date, view) => {
    await p.evaluate(`document.querySelectorAll('main details').forEach(part=>{part.open=true;})`); // The detail waits in closed parts.
    await p.wait(`document.querySelector('#climate-day')?.value===${JSON.stringify(date)}&&!document.querySelector('main [aria-busy=true]')&&[...document.querySelectorAll('[aria-label="Observation view"] button')].some(button=>button.getAttribute('aria-pressed')==='true'&&button.textContent.startsWith(${JSON.stringify(view === 'rain' ? 'Rain' : 'Freezing')}))`, 'the exact NOAA day and observation view are restored');
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('${corn} input[type="date"]')].map(input=>input.value)`), [from, to]);
    assert.ok((await p.evaluate(`document.querySelector('${corn} [role="status"]').textContent`)).includes(`${new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(gdd)} °C·days`));
    assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), false);
  };
  try {
    await p.call('Page.navigate', { url: new URL(path, origin).href });
    await assertView(from, 'frost');
    await enter('document.querySelector(\'button[aria-label="Next observation day"]\')');
    await enter(button('Rain'));
    await assertView('2024-02-29', 'rain');
    await p.wait(`new URLSearchParams(location.search).get('date')==='2024-02-29'&&new URLSearchParams(location.search).get('view')==='rain'`, 'native day and chart controls update the reproducible URL');
    const reading = snapshot.records.find(day => day.date === '2024-02-29');
    assert.deepEqual(reading.prcp, [0, 'T', '', 'W'], 'the real leap day exercises trace precipitation, not a synthetic zero');
    const inspector = await p.evaluate(`document.querySelector('#climate-day').parentElement.parentElement.parentElement.textContent`);
    assert.match(inspector, /trace|too little/i); assert.doesNotMatch(inspector, /Raw /, 'file codes stay in Sources and method');
    await enter(button('Copy analysis link ↗'));
    await p.wait(`[...document.querySelectorAll('main [role="status"]')].some(node=>/Analysis link copied|Select and copy the analysis link/.test(node.textContent))`, 'the real sharing action reports its result');
    const shared = await p.evaluate('location.href');
    const fallback = await p.evaluate(`document.querySelector('input[readonly]')?.value??null`);
    if (fallback !== null) assert.equal(fallback, shared);
    await enter(button('Download the details (JSON)'));
    const receipt = JSON.parse(await downloaded(`kfm-${descriptor.id}-2024-02-receipt.json`));
    assert.deepEqual(receipt.uiContext, { inspectedDate: '2024-02-29', view: 'rain', cornWindow: { from, to } });
    assert.equal(receipt.snapshot.sha256, descriptor.sha256); assert.equal(receipt.source.sha256, descriptor.source.sha256);
    assert.equal(receipt.support.expectedDays, 29, 'the receipt retains the full selected leap month');
    await capture('science-followup-weather', '[aria-label="Observation view"]');
    await p.call('Page.navigate', { url: new URL('/science', origin).href });
    await p.wait(`document.querySelector('main h1')?.textContent==='Labs'`, 'a different real route opens before replay');
    await p.evaluate('history.back()');
    await assertView('2024-02-29', 'rain');
    assert.equal(await p.evaluate('location.href'), shared, 'Back reopens the latest replaceState selection');
    await p.call('Page.reload'); await assertView('2024-02-29', 'rain');
    await select(`[...document.querySelectorAll('main select')].find(select=>select.labels?.[0]?.textContent.startsWith('Year'))`, '2025');
    await p.wait(`/^2025-02-(?!29)\\d\\d$/.test(document.querySelector('#climate-day')?.value)`, 'changing to a non-leap year selects a valid in-window date');
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('${corn} input[type="date"]')].map(input=>input.value)`), ['2025-04-01', '2025-10-31'], 'old-year GDD dates return to the stated default season');
    await p.call('Page.navigate', { url: shared }); await assertView('2024-02-29', 'rain');
    await capture('science-followup-weather-reopened', '#climate-day');
  } catch (error) { await capture('science-followup-weather-failure').catch(() => {}); throw error; }
});

test('science follow-up: Energy Shift keeps independent cohorts and exports source clocks on 1440x900', { timeout: 90000 }, async t => {
  const descriptor = PUBLIC_LAB_SNAPSHOTS['energy-shift'], bytes = await readFile('public' + descriptor.path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), descriptor.sha256);
  const bundle = JSON.parse(bytes), data = bundle.data, main = data.records.filter(row => row[data.categoryField] === data.defaultCategory);
  const categories = [...new Set(data.records.map(row => row[data.categoryField]))].sort((a, b) => a.localeCompare(b));
  const cohorts = categories.slice(0, 2).map(category => data.records.filter(row => row[data.categoryField] === category));
  assert.equal(main.length, 65); assert.deepEqual(cohorts.map(rows => rows.length), [65, 65]);
  const snapshots = data.sourceSnapshots || [data.sourceSnapshot], clocks = [...new Set(snapshots.map(source => source.retrievedAt).filter(Boolean))].join(' | ');
  const { p, enter, select, capture, downloaded } = await scienceFollowup(t, 1440, 900);
  const category = slot => `[...document.querySelectorAll('.record-cohort select')].find(select=>select.labels[0]?.textContent.startsWith('Category ${slot}'))`;
  try {
    await p.call('Page.navigate', { url: new URL('/labs?story=energy-shift', origin).href });
    await p.wait(`document.querySelector('.story-lab[data-story="energy-shift"] .record-selection-count strong')?.textContent==='65'&&document.querySelectorAll('.record-cohort').length===2`, 'the real EIA instrument is hydrated');
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('.record-cohort > strong')].map(node=>Number(node.firstChild.textContent.replaceAll(',','')))`), cohorts.map(rows => rows.length));
    assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('.record-cohort select')].map(select=>select.value)`), categories.slice(0, 2));
    const alternative = 'Coal production', other = data.records.filter(row => row[data.categoryField] === alternative);
    await select(category('A'), alternative);
    assert.equal(await p.evaluate(`document.querySelector('.record-selection-count strong').textContent`), String(main.length), 'cohort edits leave the main Total consumption selection intact');
    const mean = other.reduce((sum, row) => sum + row[data.valueField], 0) / other.length;
    assert.equal(await p.evaluate(`[...document.querySelector('.record-cohort').querySelectorAll('dl div')].find(node=>node.querySelector('dt').textContent.startsWith('Mean')).querySelector('dd').textContent`), new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(mean), 'cohort A describes its actual source rows');
    await capture('science-followup-energy', '.record-compare');
    await enter('document.querySelector(\'.record-summary-actions button\')');
    const summary = scienceFollowupCsv(await downloaded('kfm-energy-shift-group-summary.csv'));
    assert.equal(summary.length, 1); assert.equal(summary[0].group, data.defaultCategory); assert.equal(Number(summary[0].records), main.length);
    const expectedMean = main.reduce((sum, row) => sum + row[data.valueField], 0) / main.length, exportedMean = Number(summary[0].mean);
    assert.ok(Number.isFinite(expectedMean) && Number.isFinite(exportedMean), 'both independently derived and exported means are finite');
    assert.ok(Math.abs(exportedMean - expectedMean) <= 2 * Number.EPSILON * Math.max(1, Math.abs(expectedMean)), 'the exported mean matches the independent source sum to floating-point precision');
    assert.equal(summary[0].snapshot_sha256, descriptor.sha256); assert.equal(summary[0].snapshot_hash_scope, 'public_bundle');
    assert.equal(summary[0].snapshot_prepared_at, bundle.built_at); assert.equal(summary[0].snapshot_retrieved_at, clocks);
    assert.equal(Object.hasOwn(summary[0], 'source_sha256'), false, 'a public bundle hash is not relabelled as a raw-source hash');
    await enter(`[...document.querySelectorAll('.story-lab-bar button')].find(button=>button.textContent.trim()==='Download CSV')`);
    const rows = scienceFollowupCsv(await downloaded('kfm-energy-shift-selection.csv'));
    assert.deepEqual(rows.map(row => row.id), main.map(row => row.id));
    assert.ok(rows.every(row => row.snapshot_sha256 === descriptor.sha256 && row.snapshot_prepared_at === bundle.built_at && row.snapshot_retrieved_at === clocks));
    assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), false);
  } catch (error) { await capture('science-followup-energy-failure').catch(() => {}); throw error; }
});

test('science follow-up: farm questions open the assumption-based planner on 390x844', { timeout: 90000 }, async t => {
  let holdScripts = true;
  const scripts = [];
  const { p, enter, fill, select, capture } = await scienceFollowup(t, 390, 844, {
    setup: call => call('Fetch.enable', { patterns: [{ urlPattern: origin.origin + '/assets/*.js' }] }),
    intercept: async ({ requestId }) => {
      if (!holdScripts) return false;
      scripts.push(requestId);
      return true;
    },
  });
  const labelled = (selector, label) => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(input=>input.labels?.[0]?.textContent.trim().startsWith(${JSON.stringify(label)}))`;
  try {
    await p.call('Page.navigate', { url: new URL('/science?year=2023&retained=1', origin).href });
    const search = labelled('main input[type="search"]', 'Search labs');
    await fill(search, 'pumping forage');
    assert.ok(scripts.length > 0, 'browser scripts are still held');
    assert.equal(await p.evaluate(`(${search}).value`), 'pumping forage', 'typing reaches the server-rendered field');
    holdScripts = false;
    await Promise.all(scripts.map(requestId => p.call('Fetch.continueRequest', { requestId })));
    await p.wait(`document.querySelectorAll('#find-a-lab li').length===1&&!!document.querySelector('#find-a-lab a[href="/farm-season"]')`, 'both farm questions find the real planner');
    const params = new URLSearchParams(await p.evaluate('location.search'));
    assert.equal(params.get('q'), 'pumping forage', 'the early query becomes the shareable search');
    assert.equal(params.get('year'), '2023', 'the incoming year survives the first edit');
    assert.equal(params.get('retained'), '1', 'unrelated URL context survives the first edit');
    await select(labelled('#find-a-lab select', 'Starting year'), '2024');
    assert.equal(await p.evaluate(`document.querySelector('#find-a-lab a[href="/farm-season"]').getAttribute('href')`), '/farm-season', 'a catalogue year never fabricates a data year for the scenario planner');
    const card = await p.evaluate(`document.querySelector('#find-a-lab a[href="/farm-season"]').closest('article').textContent`);
    assert.match(card, /Farm season planner/); assert.match(card, /assumptions|scenario/i);
    await enter('document.querySelector(\'#find-a-lab a[href="/farm-season"]\')');
    await p.wait(`location.pathname==='/farm-season'&&document.querySelector('main h1')?.textContent==='How far down is the water?'`, 'the directory link opens the real planning route');
    assert.equal(await p.evaluate(`document.querySelectorAll('#pumping input').length`), 5);
    assert.equal(await p.evaluate(`document.querySelectorAll('#forage input').length`), 6);
    await enter(`document.querySelector('#pumping').closest('details').querySelector('summary')`);
    assert.match(await p.evaluate(`document.querySelector('#pumping').textContent`), /This is an example.*5,266\.85/s, 'the boxes start with a labeled example and its answer');
    const values = [['Irrigated acres', '100'], ['Pumped depth', '6'], ['Total dynamic head', '100'], ['Combined pump and motor efficiency', '70'], ['Energy rate', '0.12']];
    for (const [label, value] of values) await fill(labelled('#pumping input', label), value);
    const cost = 50 * 100 * (43560 * 62.4 / 1980000) * .746 / .7 * .12;
    await p.wait(`document.querySelector('#pumping').textContent.includes('reloading clears them')&&!!document.querySelector('#pumping [role="status"] dl')`, 'native entries calculate a user-owned scenario');
    assert.equal(await p.evaluate(`[...document.querySelectorAll('#pumping dt')].find(node=>node.textContent==='Energy cost').nextElementSibling.textContent`), new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cost));
    assert.match(await p.evaluate(`document.querySelector('#pumping').textContent`), /Energy charges only.*Demand fees, fixed charges and equipment costs are separate/s);
    assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), false);
    await capture('science-followup-farm', '#pumping');
  } catch (error) { await capture('science-followup-farm-failure').catch(() => {}); throw error; }
});

for (const [width, height] of [[1440, 900], [390, 844], [568, 320]]) {
  test(`county investigation accounts for population components at ${width}x${height}`, { timeout: 90000 }, async t => {
    // Expected arithmetic comes directly from the hash-pinned public rows,
    // independently of the population-components implementation under test.
    const manifest = PUBLIC_LAB_SNAPSHOTS['census-mosaic'];
    const raw = await readFile('public' + manifest.path);
    assert.equal(raw.length, manifest.bytes);
    assert.equal(createHash('sha256').update(raw).digest('hex'), manifest.sha256);
    const bundle = JSON.parse(raw), sourceRows = bundle.data.records;
    const expected = (fips, year) => {
      const before = sourceRows.filter(row => row.fips === fips && row.year === year - 1);
      const after = sourceRows.filter(row => row.fips === fips && row.year === year);
      assert.equal(before.length, 1); assert.equal(after.length, 1);
      const a = before[0], z = after[0], mean = (a.population + z.population) / 2;
      const change = z.population - a.population, naturalChange = z.births - z.deaths;
      const people = { births: z.births, deaths: -z.deaths, netMigration: z.netMigration,
        remainder: change - naturalChange - z.netMigration, naturalChange, change };
      const intervals = {}, contributions = ['births', 'deaths', 'netMigration', 'remainder'];
      let cumulative = 0;
      for (const key of contributions) { intervals[key] = [cumulative, cumulative + people[key]]; cumulative += people[key]; }
      intervals.change = [0, change];
      assert.equal(cumulative, change);
      return { fips, year, name: z.name, begin: a.population, end: z.population, mean, people, intervals,
        rates: Object.fromEntries(Object.entries(people).map(([key, value]) => [key, value * 1000 / mean])) };
    };
    const b = await browser(t, 'default'), requests = [];
    const p = await pageSession(b, width, height);
    b.listeners.add(message => {
      if (message.method !== 'Network.requestWillBeSent') return;
      const url = new URL(message.params.request.url);
      if (url.origin === origin.origin && /^\/labs-data(?:-|\/)/.test(url.pathname)) requests.push(url.pathname);
    });
    const node = selector => `document.querySelector(${JSON.stringify(selector)})`;
    const button = label => `[...document.querySelectorAll('main button')].find(button=>button.textContent.trim()===${JSON.stringify(label)})`;
    const focus = async expression => {
      await p.wait(`!!(${expression})`, 'the named native control exists');
      await p.key('Tab', 'Tab', 9);
      await p.evaluate(`(()=>{const e=${expression};e.tagName!=='SUMMARY'&&e.closest('details:not([open])')?.setAttribute('open','');e.focus({preventScroll:true});e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));})()`);
      await p.wait(`(()=>{const e=${expression},r=e.getBoundingClientRect();return document.activeElement===e&&e.matches(':focus-visible')&&r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})()`, 'the native control has visible keyboard focus, a full touch target and an unobscured hit point');
    };
    const enter = async expression => { await focus(expression); await p.key('Enter', 'Enter', 13); };
    const select = async (label, value) => {
      const expression = node(`select[aria-label="${label}"]`);
      await focus(expression);
      const options = await p.evaluate(`(()=>{const e=${expression};return {values:[...e.options].map(option=>option.value),index:e.selectedIndex};})()`);
      const target = options.values.indexOf(String(value));
      assert.ok(target >= 0, `${label} offers the real source selection ${value}`);
      const paths = [
        { distance: Math.abs(target - options.index), start: null, offset: target - options.index },
        { distance: target + 1, start: ['Home', 36], offset: target },
        { distance: options.values.length - target, start: ['End', 35], offset: target - options.values.length + 1 },
      ].sort((a, z) => a.distance - z.distance);
      const path = paths[0];
      if (path.start) await p.key(path.start[0], path.start[0], path.start[1]);
      for (let index = 0; index < Math.abs(path.offset); index++) await p.key(path.offset > 0 ? 'ArrowDown' : 'ArrowUp', path.offset > 0 ? 'ArrowDown' : 'ArrowUp', path.offset > 0 ? 40 : 38);
      await p.wait(`(${expression}).value===${JSON.stringify(String(value))}`, `${label} changes through native select keys`);
    };
    const capture = async (label, selector = '#population-balance') => {
      if (!process.env.KFM_WORKSPACE_SCREENSHOTS) return;
      await mkdir(process.env.KFM_WORKSPACE_SCREENSHOTS, { recursive: true });
      if (selector) await p.evaluate(`${node(selector)}.scrollIntoView({block:'start',behavior:'instant'})`);
      const shot = await p.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(join(process.env.KFM_WORKSPACE_SCREENSHOTS, `${label}-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
    };
    const displayedNumber = text => Number(text.replaceAll('−', '-').replace(/[^\d.\-]/g, ''));
    const assertBalance = async (fipsA, fipsB, year) => {
      await p.wait(`document.querySelector('#population-balance')?.dataset.year===${JSON.stringify(String(year))}&&JSON.stringify([...document.querySelectorAll('#population-balance article[data-population-county]')].map(article=>[article.dataset.populationCounty,article.dataset.status]))===${JSON.stringify(JSON.stringify([[fipsA, 'ready'], [fipsB, 'ready']]))}`, 'both selected public county balances settle');
      const actual = await p.evaluate(`(()=>{const section=document.querySelector('#population-balance');return {overflow:document.documentElement.scrollWidth>innerWidth+1||section.scrollWidth>section.clientWidth+1,articles:[...section.querySelectorAll('article[data-population-county]')].map(article=>({fips:article.dataset.populationCounty,text:article.textContent,begin:article.querySelector('[data-population="begin"]')?.dataset.people,end:article.querySelector('[data-population="end"]')?.dataset.people,rows:[...article.querySelectorAll('tr[data-component]')].map(row=>({key:row.dataset.component,people:row.dataset.people,rate:row.dataset.per1000,cells:[...row.querySelectorAll('td')].map(cell=>cell.textContent)})),chart:(()=>{const svg=article.querySelector('svg'),zero=svg?.querySelector('[data-waterfall-zero]');return svg?{min:svg.dataset.min,max:svg.dataset.max,zero:Number(zero?.getAttribute('y1')),bars:[...svg.querySelectorAll('rect[data-waterfall-component]')].map(rect=>({key:rect.dataset.waterfallComponent,people:Number(rect.dataset.people),from:Number(rect.dataset.from),to:Number(rect.dataset.to),y:Number(rect.getAttribute('y')),height:Number(rect.getAttribute('height')),width:Number(rect.getAttribute('width')),painted:getComputedStyle(rect).fill!=='none'&&getComputedStyle(rect).visibility==='visible'&&Number(getComputedStyle(rect).opacity)>0,rendered:rect.getBoundingClientRect().height}))}:null;})()}))};})()`);
      assert.equal(actual.overflow, false, 'the county analysis remains inside the page width; only dedicated tables can scroll');
      const scales = [];
      for (const [index, fips] of [fipsA, fipsB].entries()) {
        const a = actual.articles[index], e = expected(fips, year);
        assert.equal(a.fips, fips); assert.ok(a.text.includes(e.name), 'the selected county is named in the result');
        assert.equal(Number(a.begin), e.begin); assert.equal(Number(a.end), e.end);
        assert.deepEqual(a.rows.map(row => row.key).sort(), Object.keys(e.people).sort(), 'natural change is a textual subtotal, not a fifth plotted contribution');
        for (const row of a.rows) {
          assert.equal(Number(row.people), e.people[row.key], `${fips} ${row.key} retains the exact signed count`);
          assert.ok(Math.abs(Number(row.rate) - e.rates[row.key]) < 1e-9, `${fips} ${row.key} uses the mean of endpoint populations`);
          assert.equal(displayedNumber(row.cells[0]), e.people[row.key], 'the signed people value is actually rendered');
          assert.ok(Math.abs(displayedNumber(row.cells[1]) - e.rates[row.key]) <= .000501, 'the calculated per-1,000 value is actually rendered to its stated three decimal places');
        }
        assert.ok(a.chart && Number.isFinite(a.chart.zero), 'an actual quantitative SVG is rendered');
        assert.deepEqual(a.chart.bars.map(bar => bar.key).sort(), Object.keys(e.intervals).sort());
        const scale = a.chart.bars.find(bar => bar.key === 'births').height / e.people.births;
        assert.ok(scale > 0, 'the source birth count has nonempty plotted length'); scales.push(scale);
        for (const bar of a.chart.bars) {
          assert.equal(bar.people, e.people[bar.key]); assert.deepEqual([bar.from, bar.to], e.intervals[bar.key]);
          assert.ok(bar.width > 0 && bar.painted, 'real source bars are painted');
          assert.ok(Math.abs(bar.height - Math.abs(bar.people) * scale) < 1e-6, 'bar length is quantitatively proportional, including negative and zero contributions');
          assert.ok(Math.abs(bar.y - Math.min(a.chart.zero - bar.from * scale, a.chart.zero - bar.to * scale)) < 1e-6, 'each cumulative bar has its actual signed position relative to zero');
          if (bar.people !== 0) assert.ok(bar.rendered > 0, 'nonzero source contributions are visibly drawn');
        }
      }
      assert.ok(Math.abs(scales[0] - scales[1]) < 1e-9, 'A and B use the same people scale');
    };
    const downloads = await mkdtemp(join(tmpdir(), 'kfm-population-download-'));
    t.after(() => rm(downloads, { recursive: true, force: true }));
    const nativeDownloads=await createCompletedDownloadReader(b,downloads);t.after(()=>nativeDownloads.dispose());
    const downloaded=filename=>nativeDownloads.read(filename);
    const parseCsv = text => {
      const rows = [], row = []; let value = '', quoted = false;
      for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (char === '"') { if (quoted && text[index + 1] === '"') { value += '"'; index++; } else quoted = !quoted; }
        else if (!quoted && (char === ',' || char === '\n')) { row.push(value); value = ''; if (char === '\n') { rows.push([...row]); row.length = 0; } }
        else if (char !== '\r' || quoted) value += char;
      }
      assert.equal(quoted, false, 'downloaded CSV has complete quoted fields');
      const [headers, ...records] = rows;
      return records.map(cells => { assert.equal(cells.length, headers.length); return Object.fromEntries(headers.map((key, index) => [key, cells[index]])); });
    };
    try {
      await p.call('Page.navigate', { url: new URL('/labs/observatory#population-balance', origin).href });
      await p.wait(`document.querySelector('#population-balance article[data-status="ready"]')`, 'the older address opens the same analysis on the Compare page');
      assert.equal(await p.evaluate(`location.pathname + location.search`), '/compare?what=places');
      const openYears = async () => { const summary = `[...document.querySelectorAll('main details > summary')].find(item=>item.textContent.startsWith('Change the years'))`; await enter(summary); await p.wait(`!!document.querySelector('select[aria-label="People counted in"]')`, 'the years open below the answer'); };
      await p.evaluate(`document.querySelector('h1').scrollIntoView({block:'start',behavior:'instant'})`);
      // Check native page scrolling before revealing any far-away control.
      const scrollPosition = `Math.max(scrollY,document.documentElement.scrollTop,document.body.scrollTop,document.querySelector('main').scrollTop,document.querySelector('main').parentElement.scrollTop)`;
      const beforeWheel = await p.evaluate(scrollPosition);
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 8, y: height / 2 });
      await p.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 8, y: height / 2, deltaX: 0, deltaY: 240 });
      await p.wait(`${scrollPosition}>${beforeWheel}+10`, 'native wheel input scrolls the existing county workspace');
      await assertBalance('20173', '20091', 2025);
      const publicReads = requests.length;
      assert.equal(new Set(requests).size, 3, 'the investigation reads three public files; the bridge figures come with the page');
      await openYears();
      await select('First county', '20177'); await assertBalance('20177', '20091', 2025);
      await select('Second county', '20001'); await assertBalance('20177', '20001', 2025);
      await select('People counted in', '2021'); await assertBalance('20177', '20001', 2021);
      assert.ok(expected('20177', 2021).people.netMigration < 0 && expected('20177', 2021).people.change < 0, 'this real selection exercises signed migration and total losses');
      await capture('population-balance');
      await capture('population-balance-chart', '#population-balance article[data-population-county="20177"] svg');
      await select('People counted in', '2020');
      await p.wait(`document.querySelector('#population-balance')?.dataset.year==='2020'&&document.querySelectorAll('#population-balance article[data-status="unavailable"]').length===2`, 'the real 2020 selection is unavailable for both counties');
      assert.equal(await p.evaluate(`document.querySelectorAll('#population-balance article[data-population-county] svg').length`), 0, 'partial-year components do not acquire synthetic zero charts');
      assert.equal(await p.evaluate(`[...document.querySelectorAll('#population-balance article[data-population-county]')].every(article=>/partial year/i.test(article.textContent)&&/preceding|2019|endpoint/i.test(article.textContent))`), true, 'the unavailable result explains the partial interval and missing baseline');
      await capture('population-balance-unavailable');
      await select('People counted in', '2024'); await assertBalance('20177', '20001', 2024);
      assert.equal(requests.length, publicReads, 'county and year changes reuse the same verified public bytes');
      assert.equal(await p.evaluate(`!!document.querySelector('#population-balance a[download][href="${manifest.path}"]')`), true, 'the exact public snapshot remains downloadable');
      assert.equal(await p.evaluate(`document.querySelector('#population-balance').textContent.includes(${JSON.stringify(manifest.sha256)})`), true, 'the visible source identifies its exact display bytes');
      const historySummary = node('#population-balance details:has([data-history-slot]) > summary');
      await enter(historySummary);
      await p.wait(`(${historySummary}).parentElement.open`, 'the five-year history opens through its native disclosure');
      const histories = await p.evaluate(`[...document.querySelectorAll('#population-balance [data-history-slot]')].map(table=>({slot:table.dataset.historySlot,rows:[...table.querySelectorAll('tbody tr')].map(row=>({year:Number(row.dataset.historyYear),status:row.dataset.status,cells:[...row.querySelectorAll('td')].map(cell=>cell.textContent)}))}))`);
      assert.deepEqual(histories.map(history => history.slot), ['A', 'B']);
      for (const history of histories) {
        assert.deepEqual(history.rows.map(row => row.year), [2021, 2022, 2023, 2024, 2025]);
        for (const row of history.rows) {
          const e = expected(history.slot === 'A' ? '20177' : '20001', row.year);
          assert.equal(row.status, 'ready');
          assert.deepEqual(row.cells.slice(0, 8).map(displayedNumber), [e.begin, e.end, e.people.births, -e.people.deaths, e.people.naturalChange, e.people.netMigration, e.people.remainder, e.people.change]);
          assert.ok(Math.abs(displayedNumber(row.cells[8]) - e.rates.change) <= .000501, 'the expanded history renders each independently calculated annual rate');
        }
      }
      await capture('population-balance-history', '#population-balance details:has([data-history-slot]) > summary');
      await enter(historySummary);
      await p.wait(`!(${historySummary}).parentElement.open`, 'the native history disclosure also closes');
      await enter(button('Download five years'));
      const csvBytes = await downloaded('kfm-population-components-history.csv');
      assert.ok(csvBytes.endsWith('\r\n'), 'the actual CSV has complete CRLF records');
      const csv = parseCsv(csvBytes); assert.equal(csv.length, 10, 'the actual export includes both five-interval histories');
      for (const row of csv) {
        const fips = row.county_slot === 'A' ? '20177' : '20001', year = Number(row.year), e = expected(fips, year);
        assert.equal(row.county_fips, fips); assert.equal(row.county_name, e.name); assert.equal(row.status, 'ready');
        assert.equal(row.selected_year, '2024'); assert.equal(row.selected_interval, String(year === 2024));
        for (const [column, value] of Object.entries({ begin_population_people: e.begin, end_population_people: e.end, change_people: e.people.change, births_people: e.people.births, deaths_people: -e.people.deaths, deaths_contribution_people: e.people.deaths, natural_change_people: e.people.naturalChange, net_migration_people: e.people.netMigration, calculated_balance_remainder_people: e.people.remainder, mean_estimated_residents: e.mean })) assert.equal(Number(row[column]), value, `CSV ${fips}/${year} ${column}`);
        assert.ok(Math.abs(Number(row.change_per_1000_mean_residents) - e.rates.change) < 1e-9);
        assert.equal(row.population_begin_date, `${year - 1}-07-01`); assert.equal(row.population_end_date, `${year}-07-01`);
        assert.equal(row.components_from, `${year - 1}-07-01`); assert.equal(row.components_to, `${year}-06-30`);
        assert.equal(row.source_snapshot_sha256, manifest.sha256); assert.equal(row.source_snapshot_path, manifest.path);
        assert.equal(row.source_snapshot_bytes, String(manifest.bytes)); assert.equal(row.method_id, 'kfm.population-components/v1');
        assert.ok(row.normalization_denominator.includes('Mean') && row.source_urls.includes(bundle.data.sourceSnapshot.url));
        assert.equal(row.raw_source_url, bundle.data.sourceSnapshot.url); assert.equal(row.raw_source_sha256, bundle.data.sourceSnapshot.rawSha256);
        assert.equal(row.raw_source_bytes, String(bundle.data.sourceSnapshot.rawBytes)); assert.equal(row.raw_source_retrieved_at, bundle.data.sourceSnapshot.retrievedAt);
        assert.equal(row.source_captured_at, bundle.data.sourceSnapshot.retrievedAt); assert.equal(row.public_snapshot_prepared_at, bundle.built_at);
        assert.equal(JSON.parse(row.raw_source_snapshots_json)[0].rawSha256, bundle.data.sourceSnapshot.rawSha256, 'CSV retains the original captured-source fingerprint as well as display bytes');
      }
      assert.deepEqual(csv.map(row => `${row.county_slot}/${row.year}`), ['A', 'B'].flatMap(slot => [2021, 2022, 2023, 2024, 2025].map(year => `${slot}/${year}`)));
      await enter(`[...document.querySelectorAll('main details > summary')].find(item=>item.textContent.startsWith('Sources and method'))`);
      await enter(button('Download every figure and step'));
      const receipt = JSON.parse(await downloaded('kfm-county-investigation-receipt.json'));
      assert.equal(receipt.format, 'kfm-county-investigation-v1');
      assert.equal(receipt.sourceBindings['census-mosaic'], manifest.sha256);
      const report = receipt.populationBalance;
      assert.equal(report.schema, 'kfm.population-components/v1'); assert.equal(report.method.id, report.schema);
      assert.deepEqual(report.selection, { fipsA: '20177', fipsB: '20001', year: 2024 });
      assert.equal(report.source.sha256, manifest.sha256); assert.equal(report.source.snapshotPath, manifest.path); assert.equal(report.source.bytes, manifest.bytes);
      assert.equal(report.source.capturedAt, bundle.data.sourceSnapshot.retrievedAt); assert.equal(report.source.preparedAt, bundle.built_at);
      assert.equal(report.source.sourceSnapshot.rawSha256, bundle.data.sourceSnapshot.rawSha256);
      assert.equal(report.source.sourceSnapshot.rawBytes, bundle.data.sourceSnapshot.rawBytes);
      assert.deepEqual(report.history.a.map(result => result.year), [2021, 2022, 2023, 2024, 2025]);
      assert.deepEqual(report.history.b.map(result => result.year), [2021, 2022, 2023, 2024, 2025]);
      assert.equal(report.countyA.change, expected('20177', 2024).people.change);
      assert.equal(report.countyB.change, expected('20001', 2024).people.change);
      for (const [slot, fips] of [['a', '20177'], ['b', '20001']]) for (const result of report.history[slot]) {
        const e = expected(fips, result.year);
        assert.equal(result.beginPopulation, e.begin); assert.equal(result.endPopulation, e.end); assert.equal(result.meanPopulation, e.mean);
        assert.equal(result.change, e.people.change); assert.equal(result.remainder, e.people.remainder);
        assert.ok(Math.abs(result.changePer1000 - e.rates.change) < 1e-9);
      }
      await enter(button('Copy a link to this'));
      const sharedInput = `[...document.querySelectorAll('main input[readonly]')].find(input=>input.labels?.[0]?.textContent.includes('Link to this comparison'))`;
      await p.wait(`!!(${sharedInput})?.value`, 'the existing share action exposes a complete investigation link');
      const href = await p.evaluate(`(${sharedInput}).value`), shared = new URL(href);
      assert.equal(shared.origin, origin.origin); assert.equal(shared.pathname, '/compare'); assert.equal(shared.searchParams.get('what'), 'places');
      const sharedState = JSON.parse(Buffer.from(shared.searchParams.get('view'), 'base64url').toString('utf8'));
      assert.equal(sharedState.sourceBindings['census-mosaic'], manifest.sha256);
      assert.equal(sharedState.state.countyA, '20177'); assert.equal(sharedState.state.countyB, '20001'); assert.equal(sharedState.state.populationYear, 2024);
      await p.call('Page.navigate', { url: href });
      await p.wait(`document.querySelector('select[aria-label="First county"]')?.value==='20177'&&document.querySelector('select[aria-label="Second county"]')?.value==='20001'`, 'reopening the sent link restores both counties');
      if (!await p.evaluate(`document.querySelector('#population').open`)) await enter(node('#population > summary'));
      await assertBalance('20177', '20001', 2024);
      await capture('population-balance-reopened');
    } catch (error) {
      await capture('population-balance-failure', null).catch(captureError => t.diagnostic(`Population evidence capture failed: ${captureError}`));
      t.diagnostic(await p.evaluate(`JSON.stringify({url:location.href,viewport:[innerWidth,innerHeight],active:document.activeElement?.outerHTML,section:document.querySelector('#population-balance')?.outerHTML.slice(0,2400),overflow:{page:document.documentElement.scrollWidth,width:innerWidth}})`));
      throw error;
    }
  });
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`river investigation: native settings and both exports retain the real USGS comparison at ${width}x${height}`, { timeout: 90000 }, async t => {
    const manifest = PUBLIC_LAB_SNAPSHOTS['river-memory'], bytes = await readFile('public' + manifest.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
    const bundle = JSON.parse(bytes);
    const { p, enter, fill, select, capture, downloaded } = await scienceFollowup(t, width, height);
    const field = label => `[...document.querySelectorAll('main select')].find(node=>node.labels?.[0]?.textContent.trim().startsWith(${JSON.stringify(label)}))`;
    const button = label => `[...document.querySelectorAll('main button')].find(node=>node.textContent.trim()===${JSON.stringify(label)})`;
    try {
      await p.call('Page.navigate', { url: new URL('/labs/river-flow?period=2025&frequency=10', origin).href });
      await p.wait(`!!document.querySelector('#frequency')&&!(${button('Download the details (JSON)')}).disabled`, 'the real USGS snapshot is ready before exporting');
      await p.evaluate(`document.querySelectorAll('main details').forEach(part=>{part.open=true;})`);
      await select(field('First river'), '06887000'); await select(field('Second river'), '06892350');
      await select(field('Period'), '2026'); await select(field('Chart scale'), 'linear');
      await enter(`[...document.querySelectorAll('[aria-label="Common frequencies"] button')].find(node=>node.textContent.startsWith('90%'))`);
      await fill(`document.querySelector('input[name="threshold"]')`, '37.5'); await enter(button('Count days'));
      await p.wait(`new URLSearchParams(location.search).get('threshold')==='37.5'&&document.querySelector('#frequency').value==='90'`, 'native controls commit the selected frequency and threshold');
      await fill(`document.querySelector('input[name="threshold"]')`, '999999');
      await enter(button('Download the details (JSON)'));
      const stem = 'kansas-river-flow-2026-06887000-06892350';
      const receipt = JSON.parse(await downloaded(stem + '-receipt.json'));
      assert.deepEqual(receipt.selection, { first: '06887000', second: '06892350', period: '2026', frequency: 90, threshold: 37.5, scale: 'linear', from: '2026-01-01', to: '2026-12-20', unit: 'ft3/s' });
      assert.equal(receipt.coverage.calendarDays, 354); assert.equal(receipt.coverage.matchedDays, 351);
      assert.equal(receipt.publicSnapshot.sha256, manifest.sha256); assert.deepEqual(receipt.sourceSnapshot, bundle.data.sourceSnapshot);
      await enter(button('Download daily CSV'));
      const rows = scienceFollowupCsv(await downloaded(stem + '.csv'));
      assert.equal(rows.length, 354); assert.equal(rows.filter(row => row.included_in_comparison === 'true').length, 351);
      assert.ok(rows.some(row => row['06887000_daily_mean_cfs'] === '' || row['06892350_daily_mean_cfs'] === ''));
      for (const [index, code] of ['06887000', '06892350'].entries()) {
        const raw = new Map(bundle.data.records.filter(row => row.siteCode === code).map(row => [row.date, row]));
        for (const row of rows) {
          const reading = raw.get(row.date);
          assert.equal(row[code + '_daily_mean_cfs'], reading?.discharge == null ? '' : String(reading.discharge));
          assert.equal(row[code + '_USGS_qualifiers'], reading?.qualifiers || '');
          assert.equal(row.public_snapshot_sha256, manifest.sha256); assert.equal(row.raw_source_sha256, bundle.data.sourceSnapshot.rawSha256);
          assert.equal(row.threshold_cfs, '37.5'); assert.equal(row.frequency_percent, '90');
        }
        const values = rows.filter(row => row.included_in_comparison === 'true').map(row => Number(row[code + '_daily_mean_cfs'])).sort((a, b) => b - a);
        const flow = values[Math.ceil(.9 * values.length) - 1];
        assert.equal(receipt.results[index].frequency.dischargeCfs, flow);
        assert.equal(receipt.results[index].frequency.reachedDays, values.filter(value => value >= flow).length);
        assert.equal(receipt.results[index].threshold.atOrAboveDays, values.filter(value => value >= 37.5).length);
      }
      await p.wait(`document.querySelector('main [role="alert"]')===null`, 'both native downloads finish without an error');
      assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), false);
      await capture('river-investigation-exports', '#evidence-title');
    } catch (error) { await capture('river-investigation-failure').catch(() => {}); throw error; }
  });
}

test('river investigation: clearing source filters retains a scientist’s relationship setup on 390x844', { timeout: 90000 }, async t => {
  const { encodeLabView } = await import('../app/labs/view-state.mjs');
  const controls = { metric: 'netMigration', view: 'relationships', xMetric: 'births', yMetric: 'deaths', showFit: true,
    rankDirection: 'asc', summaryGroup: 'name', compareMode: 'category', compareA: 'Allen County', compareB: 'Anderson County',
    category: 'Allen County', query: 'not a matching county', maxValue: 0 };
  const token = encodeLabView({ story: 'census-mosaic', snapshotSha256: PUBLIC_LAB_SNAPSHOTS['census-mosaic'].sha256, controls, time: 2021 });
  const { p, enter, capture } = await scienceFollowup(t, 390, 844);
  const selection = label => `[...document.querySelectorAll('.record-lab select')].find(node=>node.labels?.[0]?.textContent.trim().startsWith(${JSON.stringify(label)}))`;
  try {
    await p.call('Page.navigate', { url: new URL('/labs?story=census-mosaic&view=' + token, origin).href });
    await p.wait(`document.querySelector('.record-selection-count strong')?.textContent==='0'&&(${selection('Measure')})?.value==='netMigration'&&!!document.querySelector('.record-relationships')`, 'the exact source-bound scientific view is restored');
    await enter(`document.querySelector('.record-clear')`);
    await p.wait(`document.querySelector('.record-selection-count strong')?.textContent==='105'`, 'clearing filters restores one current estimate for each county');
    for (const [label, expected] of [['Measure', 'netMigration'], ['X axis', 'births'], ['Y axis', 'deaths'], ['Rank order', 'asc'], ['Category A', 'Allen County'], ['Category B', 'Anderson County']]) {
      assert.equal(await p.evaluate(`(${selection(label)}).value`), expected, `${label} survives clearing only the source filters`);
    }
    assert.equal(await p.evaluate(`document.querySelector('.record-relationship-controls input[type="checkbox"]').checked`), true);
    assert.equal(await p.evaluate(`document.querySelector('.record-controls input[type="search"]').value`), '');
    assert.equal(await p.evaluate(`document.querySelector('[aria-label="Summary group"]').value`), 'name');
    assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth+1'), false);
    await capture('river-investigation-clear-filters', '.record-relationships');
  } catch (error) { await capture('river-investigation-clear-failure').catch(() => {}); throw error; }
});

test('Places synchronize across tabs without overwriting newer or unreadable records', {timeout:120000}, async t=>{
 const b=await browser(t),p=await pageSession(b,1280,900),other=await pageSession(b,1280,900);
 const key='kfm-map-workspaces-v1',form='[aria-label="Save a place"]';
 const count=n=>p.wait(`JSON.parse(localStorage.getItem('${key}')||'[]').length===${n}`,'stored count '+n);
 const openPlaces=async()=>{
  await p.evaluate(`[...document.querySelectorAll('.map-dock-actions button')].find(n=>n.querySelector('strong')?.textContent==='Places').focus()`);await p.key('Enter','Enter',13);
  await p.wait(`document.querySelector('.layer-panel')?.dataset.panelMode==='places'&&document.querySelector('.layer-panel').contains(document.activeElement)`,'Places is open');
 };
 const name=async text=>{await p.evaluate(`document.querySelector('${form} input').focus()`);await p.key('a','KeyA',65,2);await p.key('Backspace','Backspace',8);await p.call('Input.insertText',{text});};
 await p.call('Page.bringToFront');await p.open('/?topic=all&motion=off','1',`const addStorageListener=window.addEventListener;window.addEventListener=function(type,listener,...options){return addStorageListener.call(this,type,type==='storage'?(event=>{if(!window.__holdPlacesStorage)listener(event)}):listener,...options);};`);await openPlaces();await name('First tab');await p.key('Enter','Enter',13);await count(1);
 await name('Unsaved investigation');
 await other.call('Page.navigate',{url:new URL('/?topic=all&motion=off',origin).href});
 await other.wait(`document.querySelector('.atlas-studio')?.dataset.startup==='ready'`,'second tab ready without clearing storage');
 await other.evaluate(`(()=>{const records=JSON.parse(localStorage.getItem('${key}'));records.unshift({...records[0],id:'second-tab',name:'Second tab'});localStorage.setItem('${key}',JSON.stringify(records));})()`);
 await p.wait(`document.querySelector('${form}').parentElement.textContent.includes('Places updated from another tab')&&document.querySelector('.places-trail-section').textContent.includes('Second tab')`,'external list is synchronized');
 assert.equal(await p.evaluate(`document.querySelector('${form} input').value`),'Unsaved investigation');
 // Delay cross-tab notifications to exercise the pre-write guard, not just the listener.
 await p.evaluate(`window.__holdPlacesStorage=true`);
 await other.evaluate(`(()=>{const records=JSON.parse(localStorage.getItem('${key}'));records.unshift({...records[0],id:'third-stop',name:'Third stop'});localStorage.setItem('${key}',JSON.stringify(records));})()`);
 // Chrome shows one tab's write to another tab a moment later. Wait for it, so the guard has something to catch.
 await p.wait(`localStorage.getItem('${key}').includes('third-stop')`,'the other tab\'s write is readable here');
 await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('${form}').parentElement.textContent.includes('try your change again')`,'stale edit is refused');
 await count(3);assert.equal(await p.evaluate(`document.querySelector('${form} input').value`),'Unsaved investigation');
 await p.key('Enter','Enter',13);await count(4);
 assert.deepEqual(await p.evaluate(`JSON.parse(localStorage.getItem('${key}')).map(x=>x.name)`),['Unsaved investigation','Third stop','Second tab','First tab']);
 const malformed=await other.evaluate(`(()=>{const raw=JSON.stringify([...JSON.parse(localStorage.getItem('${key}')),null]);localStorage.setItem('${key}',raw);return raw;})()`);
 await name('Keep my draft');await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('${form}').parentElement.textContent.includes('editing is paused')`,'unreadable records block destructive writes');
 assert.equal(await p.evaluate(`localStorage.getItem('${key}')`),malformed);
 assert.equal(await p.evaluate(`document.querySelector('${form} input').value`),'Keep my draft');
 const before=await p.evaluate('performance.timeOrigin');await p.call('Page.reload');
 await p.wait(`performance.timeOrigin!==${before}&&document.querySelector('.atlas-studio')?.dataset.startup==='ready'`,'reload completes');await openPlaces();
 assert.equal(await p.evaluate(`localStorage.getItem('${key}')`),malformed,'hydration preserves every original byte');
 const downloadPath=await mkdtemp(join(tmpdir(),'kfm-places-backup-'));
 t.after(()=>rm(downloadPath,{recursive:true,force:true}));
 await b.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath});
 await p.evaluate(`(()=>{const button=[...document.querySelectorAll('.layer-panel button')].find(n=>n.textContent==='Download Places backup');button.scrollIntoView({block:'center'});button.focus();})()`);
 await p.key('Enter','Enter',13);
 await p.wait(`document.querySelector('${form}').parentElement.textContent.includes('backup download requested')`,'backup download requested through visible control');
 let files=[];
 for(let attempt=0;attempt<50;attempt++){
  files=(await readdir(downloadPath)).filter(file=>/^kfm-places-backup-.*\.json$/.test(file));
  if(files.length)break;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.equal(files.length,1,'Chromium completes one backup download');
 const backup=JSON.parse(await readFile(join(downloadPath,files[0]),'utf8'));
 assert.equal(backup.format,'kfm-local-places-backup-v1');
 assert.equal(backup.storageKey,key);
 assert.equal(backup.rawValue,malformed,'download retains every original record including unreadable entries');
 assert.equal(await p.evaluate(`localStorage.getItem('${key}')`),malformed,'download never changes stored Places');
});
// The model that answers a bare '/'. The expert map is '/?', with anything or nothing after the question mark.
for (const [width, height, graphics] of [[1440, 900], [1024, 640], [390, 844], [360, 640], [320, 568], [844, 390], [820, 1180], [390, 844, 'none']]) test(`opening view keeps every control in reach at ${width}x${height}${graphics ? ' without 3D' : ''}`, { timeout: 90000 }, async t => {
  const b = await browser(t), p = await pageSession(b, width, height);
  if (graphics) await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return /webgl/.test(kind)?null:get.call(this,kind,...rest)}}` });
  await p.call('Page.navigate', { url: origin.href });
  await p.wait(`document.querySelector('h1')?.textContent==='This is Kansas, right now.'`, 'opening view answers the bare address');
  await p.wait(`document.querySelector('[data-view]')?.dataset.view===${JSON.stringify(graphics ? 'flat' : '3d')}`, 'map takes the place of the picture');
  const reach = label => p.evaluate(`(()=>{
    const out=[...document.querySelectorAll('main h1,main label,main input,main button,main a')].flatMap(node=>{
      const r=node.getBoundingClientRect();if(!r.width)return[];
      const inside=r.left>=0&&r.right<=innerWidth+.5&&r.top>=0&&r.bottom<=innerHeight+.5,hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      // A tap on the title falls through to the land.
      return inside&&(node.tagName==='H1'||node===hit||node.contains(hit)||hit?.contains(node))?[]:[(node.getAttribute('aria-label')||node.textContent||node.id).slice(0,40)];
    });
    if(document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight)out.push('page scrolls');return out;
  })()`).then(cut => assert.deepEqual(cut, [], label));
  await reach('opening');
  if (!graphics) {
    // Touching the land picks a county, however far back the camera stands to fit a narrow screen.
    for (let row = 0.35; row < 0.9 && !await p.evaluate(`Boolean(document.querySelector('[data-card]'))`); row += 0.05) {
      const x = width * (width > 700 && height < 560 ? 0.72 : 0.5), y = height * row; if (!await p.evaluate(`document.elementFromPoint(${x},${y})?.tagName==='CANVAS'`)) continue;
      for (const type of ['mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      await pause(400);
    }
    await p.wait(`/ County$/.test(document.querySelector('[data-card] h2')?.textContent)`, 'a touched county is chosen');
    await p.evaluate(`document.querySelector('[data-card] button[aria-label^=Close]').click()`);
    await p.wait(`!document.querySelector('[data-card]')`, 'the choice can be undone');
  }
  // Two actions: type the place and press Enter, then go.
  await p.evaluate(`document.querySelector('main input').focus()`);
  await p.call('Input.insertText', { text: 'Garden City' });
  await p.wait(`document.querySelector('main [role=option]')?.textContent.includes('Finney')`, 'the town is found');
  await p.key('Enter', 'Enter', 13);
  await p.wait(`document.querySelector('[data-card] h2')?.textContent==='Finney County' && document.activeElement===document.querySelector('[data-card] h2')`, 'the county is chosen and its card has focus');
  await pause(900); await reach('county chosen');
  // The click replaces the page, so wait for the new document rather than ask the one that is closing.
  await p.documentAfter(new URL('/counties/finney', origin).href, () => p.evaluate(`document.querySelector('[data-card] a[href="/counties/finney"]').click()`));
  assert.equal(await p.evaluate('location.pathname'), '/counties/finney', 'the county page opens');
});
for (const [label, stored] of [
  ['old welcome dismissal', { 'kfm.explorer.guide.dismissed.v2': '1' }],
  ['saved workspace', { 'kfm-map-workspaces-v1': '[]' }],
  ['previous map visit and county', { 'kfm-arrive-v1': '{"map":true,"county":"20055"}' }],
]) for (const [width, height] of [[1280, 800], [390, 844]]) test(`opening view welcomes a returning visitor with ${label} at ${width}x${height}`, { timeout: 90000 }, async t => {
  const b = await browser(t), p = await pageSession(b, width, height);
  const { identifier } = await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.origin===${JSON.stringify(origin.origin)}){for(const [key,value] of Object.entries(${JSON.stringify(stored)}))localStorage.setItem(key,value);}` });
  await p.call('Page.navigate', { url: origin.href });
  await p.wait(`document.querySelector('h1')?.textContent==='This is Kansas, right now.' && ['3d','flat'].includes(document.querySelector('[data-view]')?.dataset.view)`, 'saved browser state does not redirect away from the opening');
  await p.call('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  assert.equal(await p.evaluate('location.pathname+location.search'), '/');
  for (const [key, value] of Object.entries(stored)) assert.equal(await p.evaluate(`localStorage.getItem(${JSON.stringify(key)})`), value, 'the original saved data stays intact');
  if ('kfm-arrive-v1' in stored) { await p.evaluate(`document.querySelector('main input[role=combobox]').focus()`); await p.wait(`document.querySelector('main [role=option]')?.textContent.startsWith('Finney County')`, 'the last county is offered first'); }
});
test('the expert map is one link away in the menu, and Back returns to the model', { timeout: 90000 }, async t => {
  const b = await browser(t), p = await pageSession(b, 1280, 800);
  await p.call('Page.navigate', { url: origin.href });
  await p.wait(`document.querySelector('[data-view]')?.dataset.view==='3d'`, 'the model');
  await p.evaluate(`document.querySelector('[data-site-menu]').click()`);
  await p.wait(`document.querySelector('[data-site-panel] a[href="/?map=expert"]')`, 'the menu names the expert map');
  await p.evaluate(`document.querySelector('[data-site-panel] a[href="/?map=expert"]').click()`);
  await p.wait(`document.querySelector('.atlas-studio')`, 'the link opens the expert map');
  assert.equal(await p.evaluate('location.pathname+location.search'), '/?map=expert');
  const history = await p.call('Page.getNavigationHistory'), model = history.entries[history.currentIndex - 1], map = history.entries[history.currentIndex];
  assert.equal(new URL(model.url).pathname, '/kansas', 'the model keeps its own history entry');
  await p.call('Page.navigateToHistoryEntry', { entryId: model.id });
  await p.wait(`document.querySelector('h1')?.textContent==='This is Kansas, right now.' && document.querySelector('[data-view]')?.dataset.view==='3d'`, 'Back returns to the model');
  await p.call('Page.navigateToHistoryEntry', { entryId: map.id });
  await p.wait(`document.querySelector('.atlas-studio')`, 'Forward returns to the expert map');
});
for (const [width, height, graphics] of [[1366, 768], [390, 844], [844, 390], [360, 740, 'none'], [1366, 768, 'none']]) test(`kansas through time is held in the hand at ${width}x${height}${graphics ? ' without 3D' : ''}`, { timeout: 90000 }, async t => {
  const b = await browser(t), p = await pageSession(b, width, height);
  if (graphics) await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return /webgl/.test(kind)?null:get.call(this,kind,...rest)}}` });
  await p.call('Page.navigate', { url: new URL('/kansas-through-time', origin).href });
  await p.wait(`document.querySelector('main [data-view]')?.dataset.view===${JSON.stringify(graphics ? 'map' : '3d')}`, 'the land takes the place of the picture');
  const year = `Number(document.querySelector('input[aria-label=Year]').value)`, first = `document.querySelector('main [data-view]')`;
  const hit = selector => p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,top:r.top,bottom:r.bottom,width:r.width}})()`);
  const mouse = (type, x, y) => p.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  // The land, the year and the whole control are on the first screen, and every control can be reached.
  const land = await hit(graphics ? 'main svg[role=group]' : 'main canvas'), rail = await hit('input[aria-label=Year]');
  assert.ok(land.top >= 0 && land.width > width * 0.4 && rail.bottom <= height, JSON.stringify({ land, rail }));
  assert.equal(await p.evaluate(year), 2012);
  assert.deepEqual(await p.evaluate(`[...${first}.querySelectorAll('button,select,input,a')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&!n.closest('svg')&&!n.matches('.skip-link')&&(r.left<-24||r.right>innerWidth+24||r.top<0||r.bottom>innerHeight||(n.matches('button,select')&&r.height<43.5))}).map(n=>n.textContent)`), []);
  assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth'), false);
  if (!graphics) {
    // One thumb on the land: dragging left goes back in time.
    const y = height * 0.5; await mouse('mousePressed', width * 0.8, y); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', width * (0.8 - 0.05 * i), y); await pause(150); await mouse('mouseReleased', width * 0.4, y);
    await p.wait(`${year}<2000&&${year}>1940`, 'dragging the land moves the year');
  }
  // The keyboard reaches every year, and says what it found.
  await p.evaluate(`document.querySelector('input[aria-label=Year]').focus()`); await p.key('Home', 'Home', 36); await p.wait(`${year}===1855`, 'Home goes to the first year');
  await p.evaluate(`(()=>{const e=document.querySelector('input[aria-label=Year]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,1934);e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await p.key('ArrowRight', 'ArrowRight', 39);
  await p.wait(`${year}===1935&&[...${first}.querySelectorAll('button')].some(n=>n.textContent.includes('Black Sunday'))`, 'resting beside a turning point offers its story');
  await p.evaluate(`[...${first}.querySelectorAll('button')].find(n=>n.textContent.includes('Black Sunday')).click()`);
  await p.wait(`document.querySelector('main aside')?.textContent.includes('After years of drought')&&document.activeElement===document.querySelector('main aside')`, 'the story opens beside the land and takes focus');
  await p.key('Escape', 'Escape', 27); await p.wait(`!document.querySelector('main aside')`, 'Escape closes it');
  await p.evaluate(`(()=>{const s=document.querySelector('select[aria-label="Your county"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'20161');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await p.wait(`${first}.textContent.includes('Riley County:')`, 'the visitor can follow one county');
});
test('light table sends its view, tells a story in its year, and fills the screen for a group', { timeout: 120000 }, async t => {
  const b = await browser(t), p = await pageSession(b, 1440, 900), ready = () => p.wait(`document.querySelector('[data-view]')?.dataset.view==='3d'`, 'the model is ready');
  await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.sent=text}}})` });
  const open = path => p.call('Page.navigate', { url: new URL(path, origin).href }), status = `document.querySelector('header [role=status]').textContent`;
  const press = async words => { const at = await p.evaluate(`(()=>{const r=[...document.querySelectorAll('main button,main summary')].find(node=>node.textContent===${JSON.stringify(words)}).getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await p.call('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }); };
  await open('/light-table?open=1&layer=water&view=-20,5,1'); await ready();
  await p.wait(`document.querySelector('[role=slider]').getAttribute('aria-valuetext')==='Fully apart' && document.querySelector('button[data-layer=water]').ariaPressed==='true'`, 'a link opens its own view');
  await press('Share'); await press('Send this view'); await p.wait('window.sent', 'the link is copied');
  assert.equal(new URL(await p.evaluate('window.sent')).search, '?open=1&layer=water&view=-20,5,1', 'the link gives back the same view');
  await open('/light-table?county=riley'); await ready(); await p.wait(`document.querySelector('#plumb-title')?.textContent==='Riley County'`, 'a link raises its county');
  await open('/light-table?year=1951'); await ready(); await p.wait(`${status}.startsWith('1951: The great flood of 1951, July 1951, Topeka, Manhattan, Lawrence.')`, 'a link stops on its year, which tells its story');
  assert.equal(await p.evaluate(`new URL([...document.querySelectorAll('main a')].find(node=>node.textContent==='Read this story').href).hash`), '#story-flood-1951');
  await p.wait(`['Topeka','Manhattan'].every(name=>document.querySelector('[data-kind=story][data-id="story-'+name+'"]'))`, 'the places of the story are named', 30000);
  await press('Share'); await press('Fill the screen'); await p.wait(`document.fullscreenElement?.dataset.big==='true'`, 'the screen is filled');
  assert.equal(await p.evaluate(`[...document.querySelectorAll('main a')].filter(node=>node.getBoundingClientRect().width).length`), 0, 'nothing leads away from a filled screen');
  await press('Put it back'); await p.wait(`!document.querySelector('main input[type=range]') && location.search===''`, 'putting it back clears the address');
  await press('Leave full screen'); await p.wait(`!document.fullscreenElement && document.querySelector('[data-big=false]')`, 'the page comes back');
});
for (const [width, height, graphics] of [[1440, 900], [390, 844], [844, 390], [390, 844, 'none'], [360, 740, 'none']]) test(`light table pulls apart and drops a line at ${width}x${height}${graphics ? ' without 3D' : ''}`, { timeout: 90000 }, async t => {
  const b = await browser(t), p = await pageSession(b, width, height);
  if (graphics) await p.call('Page.addScriptToEvaluateOnNewDocument', { source: `{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return /webgl/.test(kind)?null:get.call(this,kind,...rest)}}` });
  await p.call('Page.navigate', { url: new URL('/light-table', origin).href });
  await p.wait(`document.querySelector('[data-view]')?.dataset.view===${JSON.stringify(graphics ? 'flat' : '3d')}`, 'model takes the place of the picture');
  const box = selector => p.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,top:r.top,bottom:r.bottom}})()`);
  const mouse = (type, x, y) => p.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  if (width === 1440) {
    // A town is many lights and one record: each of its lights gives that town's own name.
    await p.wait(`[...document.querySelectorAll('main b,main span')].some(node=>node.textContent==='Wichita'&&node.getBoundingClientRect().width)`, 'Wichita is named', 30000);
    await pause(3000); let said = '';
    for (let i = 0; i < 40 && !/^Wichita,/.test(said); i++) {
      const at = await p.evaluate(`(()=>{const r=[...document.querySelectorAll('main b,main span')].find(node=>node.textContent==='Wichita').getBoundingClientRect();return[r.x+r.width/2,r.bottom]})()`);
      await p.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at[0] + (i % 5 - 2) * 6, y: at[1] + 4 + Math.floor(i / 5) * 5 });
      await pause(60); said = await p.evaluate(`document.querySelector('main p[aria-hidden=true][style] span')?.textContent??''`);
    }
    assert.match(said, /^Wichita, 397,532$/);
  }
  // One hand: press the handle and lift it.
  const knob = await box('[role=slider]');
  await mouse('mousePressed', knob.x, knob.y); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', knob.x, knob.y - (height / 8) * i); await mouse('mouseReleased', knob.x, knob.y - height);
  await p.wait(`document.querySelector('[role=slider]').getAttribute('aria-valuetext')==='Fully apart'`, 'the handle opens the stack');
  await pause(1500);
  const water = await box('button[data-layer=water]'); await mouse('mousePressed', water.x, water.y); await mouse('mouseReleased', water.x, water.y);
  await p.wait(`document.querySelector('button[data-layer=water]').ariaPressed==='true' && document.querySelector('[role=status]').textContent.includes('1,568 wells')`, 'a layer comes forward and states its scale');
  await p.evaluate(`(()=>{const s=document.querySelector('main select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'20055');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await p.wait(`document.querySelector('#plumb-title')?.textContent==='Finney County' && document.querySelectorAll('main ol li[data-on=true]').length===4`, 'the line reaches every layer');
  assert.match(await p.evaluate(`document.querySelector('main ol').textContent`), /Garden City.*28,151 people.*feet to water.*winter 2026.*No earthquake recorded within 25 miles/);
  assert.deepEqual(await p.evaluate(`[...document.querySelectorAll('main button,main a,main [role=slider]')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&!n.closest('ol,[inert],details')&&!n.matches('section>a')&&(r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1)}).map(n=>n.textContent||n.ariaLabel)`), [], 'every control is on screen');
  assert.equal(await p.evaluate('document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight'), false);
  if (graphics) assert.equal(await p.evaluate(`document.querySelector('path[data-rings]').getAttribute('d').split('M').length-1`), 614, 'an often-assigned depth stays a ring without 3D');
  // Choosing a county puts the ground back down. In 3D the county then rises, with its towns and its highest ground named.
  await p.wait(`document.querySelector('[role=slider]').getAttribute('aria-valuetext')==='Closed'`, 'a county closes the stack');
  if (!graphics) await p.wait(`['Garden City','Highest ground'].every(name=>[...document.querySelectorAll('[data-kind] b')].some(node=>node.textContent===name))`, 'the raised county names its towns and heights', 40000);
  // The keyboard opens and closes the stack too.
  await p.evaluate(`document.querySelector('main section button').click()`); await p.evaluate(`document.querySelector('[role=slider]').focus()`); await p.key('End', 'End', 35);
  await p.wait(`document.querySelector('[role=slider]').getAttribute('aria-valuetext')==='Fully apart'`, 'End opens the stack'); await p.key('Home', 'Home', 36);
  await p.wait(`document.querySelector('[role=slider]').getAttribute('aria-valuetext')==='Closed'`, 'Home closes the stack');
  // The years play, stop on any year, and put everything back.
  await p.evaluate(`[...document.querySelectorAll('main button')].find(node=>node.textContent==='Play 1910 to 2025').click()`);
  await p.wait(`document.querySelector('main button[aria-label=Pause]') && document.querySelector('main input[type=range]')`, 'the years play');
  await p.evaluate(`(()=>{const s=document.querySelector('main input[type=range]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'2015');s.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await p.wait(`document.querySelector('main input[type=range]').value==='2015' && document.querySelector('[role=status]').textContent.includes('216 earthquakes of magnitude 2.5 or more')`, 'a year states its records');
  await p.evaluate(`[...document.querySelectorAll('main button')].find(node=>node.textContent==='Put it back').click()`);
  await p.wait(`!document.querySelector('main input[type=range]')`, 'the years end');
});
