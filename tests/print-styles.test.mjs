import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile("app/globals.css", "utf8");

// globals.css loads on every page. A bare "body *" here once made every page outside the report workspace print blank.
test("only an open report or story workspace hides the rest of the page in print", () => {
  const hiding = [...css.matchAll(/([^{}]+)\{[^}]*visibility:\s*hidden\s*!important[^}]*\}/g)].map(match => match[1].replace(/\/\*[\s\S]*?\*\//g, "").trim()).filter(selector => /(^|,)\s*(html|body)\b/.test(selector));
  assert.deepEqual(hiding, ["body:has(.primary-workspace-surface) *"]);
});

test("the workspace outranks the rule that hides everything, so reports still print", () => {
  assert.match(css, /body \.primary-workspace-surface, body \.primary-workspace-surface \* \{ visibility: visible !important; \}/);
});
