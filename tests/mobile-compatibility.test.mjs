import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("mobile map keeps one header row with named menus and reachable map actions", async () => {
  const [page, css, toolbar] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/map-toolbar.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(page, /<nav className="map-chrome-dock" aria-label="Map view and controls">/);
  assert.match(page, /<div className="map-dock-menu-representations" role="group" aria-label="Map representation"/);
  assert.doesNotMatch(page, /className="map-dock-representations"/);
  const mobileNav = page.match(/<nav\s[^>]*className="map-mobile-actions"[^>]*>/)?.[0];
  assert.ok(mobileNav, "the compact action navigation is present");
  assert.match(mobileNav, /aria-label="Mobile map actions"/);
  const mobileActions = page.match(/<nav className="map-mobile-actions"[^>]*>[\s\S]*?<\/nav>/)?.[0];
  assert.ok(mobileActions, "the compact action bar is present");
  for (const label of ["Map layers", "Topics", "Time", "Style"]) assert.match(mobileActions, new RegExp(`>${label}(?:\\s|<|\\{)`));
  assert.match(mobileActions, /aria-label="Explore Kansas Sky" onClick=\{openKansasSky\}>Aircraft<\/button>/);
  assert.match(mobileActions, /<Link className="mobile-science-entry" href="\/science" prefetch=\{false\}>Science &amp; Labs<\/Link>/);
  assert.match(page, /<div className="top-actions">\s*<Link className="explorer-science-entry" href="\/science" prefetch=\{false\}>Science &amp; Labs<\/Link>/);
  assert.match(page, /openAtlasPanel\("places"/);
  assert.match(page, /aria-label="Source status and data quality"/);
  assert.match(page, /onClick=\{openMapSettings\}>Style<\/button>/);
  assert.match(page, /const openMapSettings = useCallback\(\(\) => \{\s*openMapUtility\("scene"\)/);
  assert.match(page, /<RenderQualityControl value=\{renderQuality\} onChange=\{chooseRenderQuality\} \/>/);
  assert.match(toolbar, /aria-label="Source recovery and original files"/);
  assert.match(page, /<LayerSourceNotices issues=\{sourceIssues\}/);
  assert.doesNotMatch(page, /<DataNotices|<LocalAtlasControl|<LocalMapArchiveLoader/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /:root \{[\s\S]*?--global-header-height:\s*54px;[\s\S]*?--mobile-header-height:\s*54px;[\s\S]*?--topbar:\s*var\(--global-header-height\);/);
  assert.match(css, /@media \(min-width: 761px\) and \(max-width: 1100px\) \{[\s\S]*?\.mobile-primary-tabs \{ display: none; \}/);
  assert.doesNotMatch(page, /className="mobile-primary-tabs"/);
  assert.match(css, /\.brand-lockup \.mark \{ display: grid;/);
  assert.match(page, /<summary aria-label="Map views and controls"[\s\S]*?>Map/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.map-dock-menu-quick \{ display: grid; \}/);
  assert.match(page, /<summary aria-label="More site actions" title="More site actions">More/);
  assert.match(css, /\.top-actions \.data-notices-trigger::before \{ content: "Data"; \}/);
  assert.match(css, /\.map-stage\[data-live-dock="false"\] \.qwen-map-launch \{ bottom: calc\(74px \+ env\(safe-area-inset-bottom\)\); \}/);
  assert.match(css, /\.map-mobile-actions button, \.map-mobile-actions a \{ min-height: 48px;/);
  assert.match(css, /\.data-notices-trigger \{ min-width: 44px !important; width: 44px;/);
  assert.match(css, /\.map-source-status \{[\s\S]*border-radius: 20px 20px 0 0/);
  assert.match(css, /\.event-workspace \.event-calendar-cell \{ min-height: 44px; touch-action: manipulation;/);

  const finalToolSheetOverride = css.lastIndexOf(".map-utility-panel[data-view]");
  assert.ok(finalToolSheetOverride > css.lastIndexOf(".map-utility-panel { top: var(--map-overlay-top); right: 68px; }"));
  assert.match(css.slice(finalToolSheetOverride), /\.map-utility-panel\[data-view\] \{\s*inset: auto 0 0;\s*width: 100%;\s*height: min\(86dvh, 820px, 100%\);/);

  assert.match(page, /const visibleFocusableElements = \(container: HTMLElement\) =>/);
  assert.match(page, /textarea:not\(\[disabled\]\), summary/);
  assert.match(page, /element\.tabIndex >= 0/);
  assert.match(page, /!element\.closest\("\[hidden\], \[inert\]"\)/);
  assert.match(page, /element\.getClientRects\(\)\.length > 0/);
  assert.ok((page.match(/visibleFocusableElements\(/g) ?? []).length >= 4);
  assert.doesNotMatch(page, /filter\(\(element\) => !element\.hasAttribute\("hidden"\)\)/);

});

test("compact Qwen is a scrollable modal with contained keyboard focus", async () => {
  const [page, css] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  // Attribute order is presentation syntax; retain the actual dialog/focus contract.
  const panel = page.match(/<section\s[^>]*\bid="qwen-map-panel"[^>]*>/)?.[0];
  assert.ok(panel, "the map chat panel must exist");
  assert.match(panel, /className="qwen-panel atlas-chat-dock"/);
  assert.match(panel, /role="dialog"/);
  assert.match(panel, /aria-modal=\{isCompact\}/);
  assert.match(panel, /aria-labelledby="qwen-panel-title"/);
  assert.match(panel, /hidden=\{!qwenOpen\}/);
  assert.match(panel, /inert=\{!qwenOpen\}/);
  const effectStart = page.indexOf("if (!qwenOpen || !isCompact) return;");
  const effectEnd = page.indexOf("}, [closeQwenCompanion, isCompact, qwenOpen]);", effectStart);
  assert.ok(effectStart >= 0 && effectEnd > effectStart, "compact Qwen focus effect must be present");
  const focusEffect = page.slice(effectStart, effectEnd);
  assert.match(focusEffect, /const panel = qwenPanelRef\.current;/);
  assert.match(focusEffect, /panel\.contains\(document\.activeElement\)[\s\S]*?focus\(\{ preventScroll: true \}\)/);
  assert.match(focusEffect, /event\.key === "Escape"[\s\S]*?event\.stopPropagation\(\);[\s\S]*?closeQwenCompanion\(\)/);
  assert.match(focusEffect, /event\.key !== "Tab"[\s\S]*?document\.activeElement === first[\s\S]*?last\.focus\(\)[\s\S]*?document\.activeElement === last[\s\S]*?first\.focus\(\)/);

  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.qwen-panel\[aria-modal="true"\] \{[^}]*overflow-x: hidden;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain;[^}]*-webkit-overflow-scrolling: touch;/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.qwen-panel\[aria-modal="true"\] \.qwen-messages \{[^}]*flex: 0 0 auto;[^}]*max-height: min\(40dvh, 260px\);/);
});
