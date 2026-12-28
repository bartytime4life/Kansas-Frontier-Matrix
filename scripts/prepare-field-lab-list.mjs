// Prints docs/field-lab-datasets.md from app/field-lab/every-dataset.mjs. Run: node scripts/prepare-field-lab-list.mjs
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { EVERY_DATASET } from '../app/field-lab/every-dataset.mjs';

export function printList() {
  const files = covers => covers.split(' ').filter(Boolean).map(item => { const [kind, id] = item.split(':'); return { data: `\`public/data/${id}\``, science: `\`public/science-data/${id}\``, record: `atlas record \`${id}\``, lab: `\`${id}\`` }[kind]; }).join(', ');
  return `# Every dataset, and what tests it\n\nEvery dataset and lab on the site, with the Field Lab instrument that uses it or the reason none does. Visitors see the same list from the Loom's "Show the work".\n\nThis file is printed from \`app/field-lab/every-dataset.mjs\`. Change that file, then run \`node scripts/prepare-field-lab-list.mjs\`. A test fails when a dataset, an atlas record or a lab page is missing.\n${EVERY_DATASET.map(([title, rows]) => `\n## ${title}\n\n| Records | Tested by | Why, or what it adds | Where |\n| --- | --- | --- | --- |\n${rows.map(row => `| [${row.name}](https://kansasfrontiermatrix.com${row.page}) | ${row.tools || 'Not used'} | ${row.note} | ${files(row.covers) || 'Other pages'} |`).join('\n')}\n`).join('')}`;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await writeFile('docs/field-lab-datasets.md', printList());
