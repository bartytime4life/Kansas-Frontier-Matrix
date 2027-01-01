// Saves app/latest/saved.generated.json: the newest figures of /latest, shown with their date when the feed is down.
// Run now and then: node scripts/save-latest-kansas.mjs <address of the running site>
import { writeFile } from 'node:fs/promises';

const site = new URL(process.argv[2]), read = async search => { const reply = await fetch(new URL(`/api/local-data/kansas-latest${search}`, site)); if (!reply.ok) throw new Error(`HTTP ${reply.status}`); return reply.json(); };
const { dataset, builtAt, rows } = await read(''), history = {};
for (const { id, cadence } of rows) if (cadence === 'hourly') history[id] = (await read(`?product=${id}&limit=1`)).history;
await writeFile('app/latest/saved.generated.json', `${JSON.stringify({ dataset, builtAt, rows, history }, null, 1)}\n`);
console.log(`${rows.length} subjects from ${builtAt}`);
