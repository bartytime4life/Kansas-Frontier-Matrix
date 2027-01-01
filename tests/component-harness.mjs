import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

// Runs component hooks and event handlers without claiming browser or WebGL QA.
export async function componentHarness(file, imports, globals = {}, extra = "") {
  const slots = [], pending = [], pendingLayout = [], pendingEvents = [];
  let cursor = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const hooks = {
    createElement: (type, props) => ({ type, props }),
    useId() { return `test-${cursor++}`; },
    lazy: loader => ({ lazy: loader }), Suspense: "suspense",
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot(); },
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useState(value) {
      const i = cursor++;
      if (!slots[i]) slots[i] = { value: typeof value === "function" ? value() : value };
      return [slots[i].value, next => { slots[i].value = typeof next === "function" ? next(slots[i].value) : next; }];
    },
    useMemo(fn, deps) { const i = cursor++; if (!same(slots[i]?.deps, deps)) slots[i] = { deps, value: fn() }; return slots[i].value; },
    useCallback(fn, deps) { return hooks.useMemo(() => fn, deps); },
    useEffectEvent(fn) {
      const i = cursor++, slot = slots[i] ??= { impl: fn };
      pendingEvents.push(() => { slot.impl = fn; });
      return (...args) => slot.impl(...args);
    },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!same(slots[i]?.deps, deps)) pending.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
    },
  };
  hooks.useLayoutEffect = (fn, deps) => {
    const i = cursor++;
    if (!same(slots[i]?.deps, deps)) pendingLayout.push(() => { slots[i]?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
  };
  const commitLayout = () => {
    for (const fn of pendingEvents.splice(0)) fn();
    for (const fn of pendingLayout.splice(0)) fn();
  };
  // The one shape for loading, empty and error messages, laid out so that a test can find its words and buttons.
  const Notice = ({ kind, title, children, actions }) => ({ type: "div", props: { "data-kind": kind, role: kind === "error" ? "alert" : "status",
    children: [{ type: "strong", props: { children: title } }, { type: "p", props: { children } }, actions && { type: "div", props: { children: actions } }] } });
  const jsx = (type, props) => type === Notice ? Notice(props) : ({ type, props });
  const exports = {};
  const source = await readFile(file, "utf8");
  // This shared client handoff is rendered as an inert child in existing
  // component tests. Use the real pure projection builders when its capture
  // callback is exercised; never generate fixture report data here.
  if (source.includes("'../guided-report-actions.jsx'") && !Object.hasOwn(imports,'../guided-report-actions.jsx'))
    imports={...imports,'../guided-report-actions.jsx':{default:'guided-report-actions',HistoricPhotoReportActions:'historic-photo-report-actions'}};
  if (source.includes("'../guided-report-model.mjs'") && !Object.hasOwn(imports,'../guided-report-model.mjs'))
    imports={...imports,'../guided-report-model.mjs':await import('../app/labs/guided-report-model.mjs')};
  // Pieces split out of a component so the page can use them alone; run the real module.
  for (const shared of ['./category-dock-shared', './geology-point-layers'])
    if (source.includes(`"${shared}"`) && !Object.hasOwn(imports, shared))
      imports={...imports,[shared]:(await componentHarness(`app/${shared.slice(2)}.${shared.includes('dock') ? 'tsx' : 'ts'}`,{},globals)).exports};
  if (/from ["']next\/link["']/.test(source) && !Object.hasOwn(imports, 'next/link')) imports={...imports,'next/link':{default:'a'}};
  // Where the pages that Compare replaced are found now; pure address words, so run the real module.
  for (const [, name] of source.matchAll(/from ["']((?:\.\.?\/)+compare\/compare-address\.mjs)["']/g))
    if (!Object.hasOwn(imports, name)) imports={...imports,[name]:await import('../app/compare/compare-address.mjs')};
  // Where the lists of labs that the Labs page took over are found now.
  for (const [, name] of source.matchAll(/from ["']((?:\.\.?\/)+(?:science\/)?labs-address\.mjs)["']/g))
    if (!Object.hasOwn(imports, name)) imports={...imports,[name]:await import('../app/science/labs-address.mjs')};
  // The same for the two pages that the Data library took over.
  for (const [, name] of source.matchAll(/from ["']((?:\.\.?\/)+(?:data-library\/)?library-address\.mjs)["']/g))
    if (!Object.hasOwn(imports, name)) imports={...imports,[name]:await import('../app/data-library/library-address.mjs')};
  const airWords = await import("../app/labs/daily-air-quality/air-words.mjs");
  const rowsModel = await import("../app/labs/rows-over-time-model.mjs");
  const chartColors = await import("../app/chart-colors.mjs");
  const droughtWords = await import("../app/labs/drought-words.mjs");
  const kept = {};
  vm.runInNewContext(ts.transpileModule(await readFile("app/kept-in-address.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports: kept, URL, URLSearchParams, require: () => hooks });
  const written = name => new URLSearchParams(globals.location?.search ?? globals.window?.location?.search ?? "").get(name);
  const keptInAddress = { ...kept, keepInAddress() {}, inAddress: written,
    useKept: (name, initial, accept) => hooks.useState(() => { const text = written(name); return (text === null ? undefined : accept(text)) ?? initial; }) };
  const code = ts.transpileModule(source + extra, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(code, {
    exports, console, AbortController, AbortSignal, Date, URL, Event, setTimeout, clearTimeout,
    require(name) {
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name in imports) return imports[name];
      // The site's shared menu, a page's row of tools and the values kept in the address are covered by
      // site-menu.test.mjs, kept-in-address.test.mjs and site-menu.browser.mjs.
      if (/^(\.\.?\/)+site-menu$/.test(name)) return { SiteMenu: "site-menu", SiteHeader: "site-header" };
      // A county page's section that opens; its opening is covered by to-the-point.browser.mjs.
      if (name === "./county-fold") return { CountyFold: "county-fold" };
      if (/^(\.\.?\/)+notice$/.test(name)) return { Notice };
      // A closed part of the Compare page; its opening is covered by compare.browser.mjs.
      if (/^(\.\.?\/)+compare\/fold$/.test(name)) return { default: "compare-fold" };
      if (/^(\.\.?\/)+compare\/compare\.module\.css$/.test(name)) return { default: new Proxy({}, { get: (_, key) => String(key) }) };
      if (name === "./parts") return { default: "library-parts" };
      if (/^(\.\.?\/)+page-tools$/.test(name)) return { PageTools: "page-tools" };
      // How every lab opens, and its picture; covered by lab-frame.test.mjs and labs-open-on-picture.browser.mjs.
      if (/^(\.\.?\/)+(labs\/)?lab-frame\.jsx$/.test(name)) return new Proxy({}, { get: (_, key) => String(key) });
      if (/^(\.\.?\/)+(dot-columns|dots-over-time|air-year|rows-over-time)\.jsx$/.test(name)) return { default: name.match(/([a-z-]+)\.jsx$/)[1] };
      if (/^(\.\.?\/)+(labs\/)?rows-over-time-model\.mjs$/.test(name)) return rowsModel;
      if (/^(\.\.?\/)+(labs\/)?county-map$/.test(name)) return { CountyMap: 'county-map', MapKey: 'map-key', NO_COLOR: '#1c2733' };
      if (/^(\.\.?\/)+chart-colors\.mjs$/.test(name)) return chartColors;
      if (/^(\.\.?\/)+drought-words\.mjs$/.test(name)) return droughtWords;
      if (/^(\.\.?\/)+air-words\.mjs$/.test(name)) return airWords;
      if (/^(\.\.?\/)+(labs\/)?lab-tools\.jsx$/.test(name)) return { default: "lab-tools" };
      if (/^(\.\.?\/)+kept-in-address$/.test(name)) return keptInAddress;
      if (/^(\.\.\/)+site-footer$/.test(name)) return { default: () => null }; // Shared links; covered by site-navigation.test.mjs.
      throw new Error(`Unexpected component import: ${name}`);
    }, ...globals,
  });
  return {
    exports,
    render(component, props) { cursor = 0; return component(props); },
    commitLayout,
    commit() { commitLayout(); for (const fn of pending.splice(0)) fn(); },
    dispose() { for (const slot of slots) slot?.cleanup?.(); },
  };
}
export function findNode(node, predicate) {
  if (!node || typeof node !== "object") return;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) {
    const result = findNode(child, predicate); if (result) return result;
  }
}
export async function settle() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
