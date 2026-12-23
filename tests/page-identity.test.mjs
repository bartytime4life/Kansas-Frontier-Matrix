import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';

const ORIGIN = 'https://kansasfrontiermatrix.com';
const read = path => readFile(path, 'utf8').catch(() => '');
const sources = async path => (await Promise.all(['page.tsx', 'page.jsx', 'layout.tsx', 'layout.jsx'].map(name => read(`app${path}/${name}`)))).join('\n');

// Inspect values rather than source formatting. Resolve the static templates
// and local URL constants used by these pages without executing page code.
function canonicalAddresses(text) {
  const source=ts.createSourceFile('page.tsx',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const bindings=new Map([['PUBLIC_SITE_ORIGIN',ORIGIN]]),canonical=[];
  function visit(node){
    if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name))bindings.set(node.name.text,node.initializer);
    if(ts.isPropertyAssignment(node)&&node.name?.text==='canonical')canonical.push(node.initializer);
    ts.forEachChild(node,visit);
  }
  visit(source);
  function value(node,seen=new Set()){
    if(typeof node==='string')return node;
    if(!node)return null;
    if(ts.isStringLiteral(node)||ts.isNoSubstitutionTemplateLiteral(node))return node.text;
    if(ts.isIdentifier(node))return seen.has(node.text)?null:value(bindings.get(node.text),new Set([...seen,node.text]));
    if(ts.isTemplateExpression(node)){
      let result=node.head.text;
      for(const span of node.templateSpans){const part=value(span.expression,seen);if(part===null)return null;result+=part+span.literal.text;}
      return result;
    }
    return null;
  }
  return canonical.map(node=>value(node));
}
function assertCanonicalIdentity(text,path){
  const addresses=canonicalAddresses(text),expected=ORIGIN+path;
  assert.ok(addresses.length,`${path} declares its canonical address`);
  assert.ok(addresses.every(address=>address===expected),`${path} names only its own canonical address; received ${JSON.stringify(addresses)}`);
}

test('canonical identity accepts quote styles and static URL constants but rejects another page in each form',()=>{
  const path='/labs/county-coverage',correct=ORIGIN+path,wrong=ORIGIN+'/labs/county-drought';
  for(const quote of ['"',"'",'`']){
    assert.doesNotThrow(()=>assertCanonicalIdentity(`export const metadata = {alternates: {canonical: ${quote}${correct}${quote}}};`,path));
    assert.throws(()=>assertCanonicalIdentity(`export const metadata = {alternates: {canonical: ${quote}${wrong}${quote}}};`,path),/only its own canonical address/);
  }
  for(const url of [correct,wrong]){
    const template='`${PUBLIC_SITE_ORIGIN}'+url.slice(ORIGIN.length)+'`';
    for(const text of [`export const metadata = {alternates: {canonical: ${template}}};`,`const url = ${template}; export const metadata = {alternates: {canonical: url}};`]){
      if(url===correct)assert.doesNotThrow(()=>assertCanonicalIdentity(text,path));
      else assert.throws(()=>assertCanonicalIdentity(text,path),/only its own canonical address/);
    }
  }
  assert.throws(()=>assertCanonicalIdentity(`// canonical: '${correct}'\nexport const metadata = {};`,path),/declares its canonical address/);
  assert.throws(()=>assertCanonicalIdentity(`export const metadata = {alternates: {canonical: '${correct}', canonical: '${wrong}'}};`,path),/only its own canonical address/);
});

test('every public reading page in the sitemap names its own canonical address', async () => {
  const discovery = await read('app/crawler-discovery.ts');
  const listed = [...discovery.match(/PUBLIC_PAGES = Object\.freeze\(\[([\s\S]*?)\]\)/)[1].matchAll(/"(\/[a-z0-9/-]+)"/g)].map(match => match[1]);
  assert.ok(listed.includes('/observatory') && listed.includes('/records') && listed.length >= 15);
  for (const path of listed) {
    const text = await sources(path);
    if (path === '/labs') {
      // The labs index is a client page whose layout would also wrap every lab. A canonical declared there
      // would be inherited by labs that do not declare their own, so it is deliberately left without one.
      assert.ok(!/canonical/.test(await read('app/labs/layout.jsx')), 'no canonical on a layout that wraps other pages');
      continue;
    }
    assertCanonicalIdentity(text,path);
  }
});

test('a canonical address declared in a layout applies to one page only', async () => {
  for (const path of ['/data-lab', '/data-library', '/history/people-events', '/history/prentis-1909']) {
    assertCanonicalIdentity(await read(`app${path}/layout.tsx`),path);
    const children = (await readdir(`app${path}`, { withFileTypes: true })).filter(entry => entry.isDirectory());
    assert.deepEqual(children.map(entry => entry.name), [], `${path} has no child routes that would inherit its address`);
  }
});

test('the two client pages that showed the site-wide title now have their own', async () => {
  for (const [path, title] of [['/data-lab', 'Data lab · Kansas Frontier Matrix'], ['/data-library', 'Public data library · Kansas Frontier Matrix']]) {
    const layout = await read(`app${path}/layout.tsx`);
    assert.ok(layout.includes(`title: "${title}"`)); assert.match(layout, /description: "[^"]{60,200}"/);
    assert.match(await read(`app${path}/page.tsx`), /^'use client';/, 'which is why the title lives in a layout');
  }
});
