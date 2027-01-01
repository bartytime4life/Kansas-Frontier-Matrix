// Counts the entries of the people and events list by the first year each one states, so the page's picture is there before
// the 3 MB list is. Run it after the list changes: node scripts/prepare-people-events-years.mjs
import { readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';

export async function peopleEventsYears() {
  const source = (await readFile('app/history-research-model.ts', 'utf8')).replace(/^import .*bounded-json.*$/m, 'const readBoundedJson = null;');
  const model = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`);
  const list = JSON.parse(await readFile('public/history/people-events.json', 'utf8'));
  return { checkedAt: list.checkedAt, sources: list.sources.length, ...model.countHistoryYears(list.records) };
}
export const written = data => `${JSON.stringify(data, null, 1)}\n`;
if (import.meta.url === `file://${process.argv[1]}`) {
  await writeFile('app/history/people-events/years.generated.json', written(await peopleEventsYears()));
}
