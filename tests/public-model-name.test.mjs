import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Visitors may read that AI answers, not which model it is. Class names, element
// ids and two old routes still contain "qwen"; nobody reads those, so they may stay.
const NAMED=/\bqwen\b|qwen ?\d|smollm|ollama|onnx-community|home compute/i;
const readable=html=>[
 ...[...html.matchAll(/<meta\b[^>]*\bcontent="([^"]*)"/g)].map(match=>match[1]),
 ...[...html.matchAll(/\s(?:aria-label|aria-description|title|alt|placeholder)="([^"]*)"/g)].map(match=>match[1]),
 html.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/g,' ').replace(/<[^>]+>/g,' '),
];

test('no public page names the AI model in its words, labels or search description',async()=>{
 const {default:handler}=await import('../dist/server/index.js');
 const origin='https://kansasfrontiermatrix.com';
 const listed=(await readFile('app/crawler-discovery.ts','utf8')).match(/PUBLIC_PAGES = Object\.freeze\(\[([\s\S]*?)\]\)/)[1];
 const pages=['/','/about','/privacy','/all-pages','/counties','/counties/sedgwick',...[...listed.matchAll(/"(\/[a-z0-9/-]+)"/g)].map(match=>match[1])];
 assert.ok(pages.length>=60);
 let chat=0;
 for(const path of new Set(pages)){
  const response=await handler(new Request(origin+path));assert.equal(response.status,200,path);
  const words=readable(await response.text());
  assert.ok(words.join(' ').length>200,path+' has readable words');
  for(const part of words)assert.equal(NAMED.exec(part)?.[0],undefined,`${path} names a model: ${part.slice(0,200)}`);
  if(words.some(part=>/\bAI\b/.test(part)))chat++;
 }
 assert.ok(chat>0,'pages still say that AI answers');
});

test('no script this build sends to a browser names the AI model in words a visitor could read',async()=>{
 // The assets folder also keeps scripts from earlier builds for tabs that are still
 // open, so follow this build's own list, and every script those scripts load.
 const pending=[await readFile('dist/server/__vite_rsc_assets_manifest.js','utf8')],seen=new Set();
 while(pending.length)for(const [name] of pending.pop().matchAll(/[\w.-]+-[\w-]{8}\.js\b/g)){
  if(seen.has(name))continue;seen.add(name);
  const text=await readFile('dist/client/assets/'+name,'utf8');pending.push(text);
  // Case matters here: "qwen-panel" is a class name, "Qwen" is a word on the page.
  const found=/\bQwen\b|[Qq]wen ?\d|[Ss]mol[Ll][Mm]|[Oo]llama|onnx-community|home compute/.exec(text);
  assert.equal(found?.[0],undefined,`${name}: ${found?text.slice(Math.max(0,found.index-80),found.index+80):''}`);
 }
 assert.ok(seen.size>100,`only ${seen.size} scripts were followed`);
});
