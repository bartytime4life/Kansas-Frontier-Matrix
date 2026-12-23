import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";
import pages from "../app/field-notes-pages.json" with { type: "json" };
import { componentHarness } from "./component-harness.mjs";

const notes = {};
new Function("exports", ts.transpileModule(await readFile("app/field-notes.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(notes);
const [page, other] = pages;
const finish = item => { let work = notes.EMPTY_WORK; for (let line = 0; line < item.lines; line++) work = notes.typeLine(work, line, `words ${line}`); return work; };

test("200 pages, each with its picture and an outline for every line", async () => {
  assert.equal(pages.length, 200);
  assert.equal(new Set(pages.map(item => item.id)).size, 200);
  const files = new Set(await readdir("public/field-notes"));
  for (const item of pages) {
    assert.ok(files.delete(`${item.id}.webp`) && files.delete(`${item.id}.json`), item.id);
    const shapes = JSON.parse(await readFile(`public/field-notes/${item.id}.json`, "utf8"));
    assert.equal(shapes.length, item.lines, item.id);
    for (const shape of shapes) assert.ok(shape.baseline.length >= 2 && shape.boundary.length >= 4 && !("text" in shape), item.id);
    assert.match(item.image, /^https:\/\/catalog\.archives\.gov\//);
  }
  assert.deepEqual([...files], []);
});

test("test pages come from volumes the reader is never trained on", () => {
  const sets = new Map();
  for (const item of pages) sets.set(item.naId, (sets.get(item.naId) ?? new Set()).add(item.set));
  assert.ok([...sets.values()].every(set => set.size === 1));
  for (const name of ["train", "validation", "test"]) assert.ok(pages.filter(item => item.set === name).length >= 15, name);
});

test("lines are typed, skipped and cleared, and damaged saved work is dropped", () => {
  let work = notes.typeLine(notes.EMPTY_WORK, 0, "40.00 Set post");
  work = notes.skipLine(work, 1);
  assert.equal(notes.nextLine(page, work), 2);
  assert.equal(notes.answered(notes.skipLine(work, 0)), 2);
  assert.deepEqual(notes.typeLine(work, 1, "a").skipped, []);
  assert.deepEqual(notes.typeLine(work, 0, "  ").lines, {});
  assert.deepEqual(notes.parseLog("not json", pages), notes.EMPTY_LOG);
  const kept = notes.parseLog(JSON.stringify({ writer: 5, pages: { gone: work, [page.id]: { lines: { 0: "ok", 999: "no", x: "no", 2: 7 }, skipped: [0, 1, 1, "2"], sensitive: "yes" } } }), pages);
  assert.deepEqual(kept, { writer: "", reader: "", pages: { [page.id]: { lines: { 0: "ok" }, skipped: [1], sensitive: false } } });
});

test("only finished pages go in a volunteer's file", () => {
  const file = notes.workFile(pages, { writer: " Ada ", reader: "0123abcd", pages: { [page.id]: finish(page), [other.id]: notes.typeLine(notes.EMPTY_WORK, 0, "a") } }, "2026-12-23T00:00:00Z");
  assert.deepEqual(file.pages.map(item => item.id), [page.id]);
  assert.equal(file.credit, "Ada");
  assert.equal(notes.suggestPage(pages, { ...notes.EMPTY_LOG, pages: { [page.id]: finish(page) } }, 0), other);
  assert.equal(notes.suggestPage(pages, notes.EMPTY_LOG, 0.9999999), pages.at(-1));
});

const python = ["python3", "python"].find(name => spawnSync(name, ["--version"]).status === 0);
async function collect(files, decisions) {
  const folder = await mkdtemp(join(tmpdir(), "field-notes-")), input = join(folder, "in");
  await mkdir(input);
  for (const [name, content] of Object.entries(files)) await writeFile(join(input, name), typeof content === "string" ? content : JSON.stringify(content));
  if (decisions) await writeFile(join(folder, "decisions.json"), JSON.stringify(decisions));
  const run = () => { execFileSync(python, ["scripts/field-notes/collect.py", input, join(folder, "out"), ...(decisions ? ["--decisions", join(folder, "decisions.json")] : [])]); };
  run();
  return { input, run, out: join(folder, "out"), read: async name => JSON.parse(await readFile(join(folder, "out", name), "utf8")) };
}
const file = (reader, works, savedAt = "2026-12-23T00:00:00Z") => notes.workFile(pages, { writer: "", reader, pages: works }, savedAt);
const accepted = summary => Object.values(summary.pages_accepted).flat();

test("a page needs two different readers, and lines they disagree on need a third", { skip: !python }, async () => {
  const same = finish(page), differs = notes.typeLine(finish(page), 3, "something <else> & more");
  // One person sending a page twice is still one reader.
  const once = await collect({ "a.json": file("aaaaaaaa", { [page.id]: same }), "b.json": file("aaaaaaaa", { [page.id]: same }, "2026-12-24T00:00:00Z") });
  assert.deepEqual(accepted(await once.read("summary.json")), []);
  const files = { "a.json": file("aaaaaaaa", { [page.id]: same }), "b.json": file("bbbbbbbb", { [page.id]: differs }), "bad.json": "{", "other.json": { format: "x" } };
  const open = await collect(files), summary = await open.read("summary.json");
  assert.deepEqual(accepted(summary), []);
  assert.deepEqual(summary.pages_waiting_for_a_third_reader, [page.id]);
  assert.deepEqual(await open.read("review.json"), { [page.id]: { 3: { aaaaaaaa: "words 3", bbbbbbbb: "something <else> & more" } } });
  assert.equal(summary.lines_two_readers_agreed, page.lines - 1);
  assert.equal(summary.problems.length, 2);
  const settled = await collect(files, { [page.id]: { 3: "something <else> & more" } });
  assert.deepEqual(accepted(await settled.read("summary.json")), [page.id]);
  const xml = await readFile(join(settled.out, `${page.id}.xml`), "utf8");
  assert.equal(xml.split("<TextLine ").length - 1, page.lines);
  assert.match(xml, /something &lt;else&gt; &amp; more/);
});

test("a page marked sensitive by anyone is held, even after it was accepted or unticked", { skip: !python }, async () => {
  const works = { [page.id]: finish(page), [other.id]: finish(other) };
  const result = await collect({ "a.json": file("aaaaaaaa", works), "b.json": file("bbbbbbbb", works) });
  assert.equal(accepted(await result.read("summary.json")).length, 2);
  await writeFile(join(result.input, "c.json"), JSON.stringify(file("cccccccc", { [page.id]: { ...finish(page), sensitive: true } }, "2026-12-22T00:00:00Z")));
  result.run();
  const summary = await result.read("summary.json");
  assert.deepEqual(accepted(summary), [other.id]);
  assert.deepEqual(summary.pages_held, [page.id]);
  assert.ok(!(await readdir(result.out)).includes(`${page.id}.xml`));
});

const all = (node, match, found = []) => { if (Array.isArray(node)) node.forEach(child => all(child, match, found)); else if (node?.props) { if (match(node)) found.push(node); all(node.props.children, match, found); } return found; };
const text = node => Array.isArray(node) ? node.map(text).join("") : node?.props ? text(node.props.children) : typeof node === "string" || typeof node === "number" ? String(node) : "";

test("the file can be saved only with a finished page and the volunteer's agreement", async () => {
  for (const [work, finished] of [[notes.typeLine(notes.EMPTY_WORK, 0, "a"), false], [finish(page), true]]) {
    const raw = JSON.stringify({ writer: "", reader: "", pages: { [page.id]: work } });
    const window = { localStorage: { getItem: () => raw, setItem() {} }, addEventListener() {}, removeEventListener() {} };
    const h = await componentHarness("app/field-notes/field-notes-desk.tsx", { "next/link": { default: "a" }, "../field-notes": notes, "./field-notes.module.css": { default: {} } }, { window });
    const render = () => h.render(h.exports.FieldNotesDesk, { pages }), save = () => all(render(), node => node.type === "button" && text(node) === "Save my file")[0];
    assert.equal(save().props.disabled, true);
    all(render(), node => node.props.type === "checkbox")[0].props.onChange({ target: { checked: true } });
    assert.equal(save().props.disabled, !finished);
  }
});

test("the page reports no trained model and no error rate", async () => {
  const source = await readFile("app/field-notes/page.tsx", "utf8");
  assert.match(source, /No reader has been trained yet and there is no error rate to report/);
  assert.doesNotMatch(source, /\d+(\.\d+)?\s*%/);
});

test("an unfinished page marked sensitive can be sent in", async () => {
  for (const lines of [{}, { 0: "a" }]) {
    const raw = JSON.stringify({ writer: "", reader: "", pages: { [page.id]: { lines, skipped: [], sensitive: true } } });
    const window = { localStorage: { getItem: () => raw, setItem() {} }, addEventListener() {}, removeEventListener() {} };
    const h = await componentHarness("app/field-notes/field-notes-desk.tsx", { "next/link": { default: "a" }, "../field-notes": notes, "./field-notes.module.css": { default: {} } }, { window });
    const render = () => h.render(h.exports.FieldNotesDesk, { pages }), save = () => all(render(), node => node.type === "button" && text(node) === "Save my file")[0];
    assert.equal(save().props.disabled, true);
    all(render(), node => node.props.type === "checkbox")[0].props.onChange({ target: { checked: true } });
    assert.equal(save().props.disabled, false);
  }
});

test("published line outlines are never replaced by different ones", { skip: !python }, () => {
  const check = `
import sys; sys.path.insert(0, "scripts/field-notes")
import json, prepare
path = prepare.OUT / "${page.id}.json"; lines = json.loads(path.read_text())
assert prepare.keep_lines(path, lines, len(lines))
assert not prepare.keep_lines(path, lines[::-1], len(lines))
assert not prepare.keep_lines(path, lines[:-1], len(lines))
assert not prepare.keep_lines(path.with_name("new.json"), lines[:-1], len(lines))
`;
  execFileSync(python, ["-B", "-c", check]);
});
