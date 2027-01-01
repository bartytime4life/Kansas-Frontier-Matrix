import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The Explorer's full-screen lock once sat on body itself, so about 25 ordinary pages (every county page,
// About, Kansas through time) could not be scrolled. The browser check in explorer-startup.browser.mjs
// scrolls each public page; this one fails fast when the lock is put back.
test('pages scroll by default and only the full-screen workspaces hold still', async () => {
  const css = (await readFile('app/globals.css', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);
  const page = rules.filter(([selector]) => selector.split(',').some(part => /^(html|body)$/.test(part.trim())));
  assert.ok(page.some(([, body]) => /overflow:\s*auto/.test(body)), 'body scrolls');
  for (const [selector, body] of page) assert.doesNotMatch(body, /overflow(-y)?:\s*(hidden|clip)/, `${selector} does not lock every page`);
  const locks = rules.filter(([selector, body]) => /^body:has/.test(selector) && /overflow:\s*hidden/.test(body)).map(([selector]) => selector);
  assert.deepEqual(locks, ['body:has(.site-root), body:has(.event-workspace)']);
});

test('the two locked workspaces are the ones that carry those class names', async () => {
  assert.match(await readFile('app/page.tsx', 'utf8'), /<div className="site-root /);
  assert.match(await readFile('app/observatory/workspace.tsx', 'utf8'), /<main className="event-workspace"[ >]/);
});
