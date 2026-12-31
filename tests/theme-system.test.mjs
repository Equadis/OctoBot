import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const docs=new URL('../docs/',import.meta.url);
const read=p=>readFileSync(new URL(p,docs),'utf8');
const pages=[];
(function walk(dir){for(const e of readdirSync(new URL(dir,docs),{withFileTypes:true})){
  if(e.isDirectory()){if(!dir.startsWith('sim/core')&&e.name!=='core')walk(dir+e.name+'/');}
  else if(e.name==='index.html')pages.push(dir+e.name);
}})('');

test('themes.css defines Bubbles (default), Dark and Light from the EqUpdater skins',()=>{
  const css=read('themes.css');
  assert.match(css,/:root,\s*\r?\n:root\[data-theme="bubbles"\]/,'Bubbles is the default');
  for(const t of ['dark','light'])assert.match(css,new RegExp(`:root\\[data-theme="${t}"\\]`));
  // skins/bubbles/theme.json (3.1): bg, dialog, panelBorder, text, textDim, accent, accentLight, danger, ok, buttonFace
  for(const v of ['#06132d','#10478c','#3f6ea8','#f6f3ea','#b7cae6','#eec626','#f6db6a','#ff9d92','#7ce69a','#1f66bd'])assert.ok(css.includes(v),v);
  // skins/minimal-dark and minimal-light
  for(const v of ['#121316','#1a1c20','#3a3f49','#7aa2f7','#eef0f3','#c3c9d3','#2563c9','#1f2329'])assert.ok(css.includes(v),v);
  // every theme defines the same set of tokens
  const blocks=[...css.matchAll(/(:root[^{]*)\{([^}]*)\}/g)].filter(m=>/data-theme/.test(m[1]));
  const names=b=>[...b[2].matchAll(/(--eq-[a-z-]+):/g)].map(m=>m[1]).sort().join();
  assert.equal(blocks.length,3);
  assert.equal(names(blocks[0]),names(blocks[1]));assert.equal(names(blocks[0]),names(blocks[2]));
});

test('Bubbles has the launcher ocean behind it, still for visitors who asked for less motion',()=>{
  const css=read('themes.css');
  assert.match(css,/html\[data-theme="bubbles"\] body::before\{[^}]*url\(theme\/ocean\.webp\)/);
  assert.match(css,/prefers-reduced-motion:reduce\)\{html\[data-theme="bubbles"\] body::before\{(?![^}]*ocean\.webp)[^}]*ocean-still\.jpg/);
  for(const f of ['theme/ocean.webp','theme/ocean-still.jpg'])assert.ok(existsSync(fileURLToPath(new URL(f,docs))),f);
});

test('every icon named in the pages and the navigation is defined in themes.css',()=>{
  const css=read('themes.css'),used=new Set([...read('site-nav.js').matchAll(/glyph: '([a-z-]+)'/g)].map(m=>m[1]));
  for(const p of pages)for(const m of read(p).matchAll(/data-glyph="([a-z-]+)"/g))used.add(m[1]);
  assert.ok(used.size>=15,String(used.size));
  for(const g of used)assert.ok(css.includes(`[data-glyph="${g}"]{--g:url("data:image/svg+xml,`),g);
});

test('every OctoBot page loads the shared tokens and the blocking theme script before site-theme.css',()=>{
  assert.ok(pages.length>=10,String(pages.length));
  for(const p of pages){
    const html=read(p),pfx=p.includes('/')?'../'.repeat(p.split('/').length-1):'';
    const theme=html.indexOf(`href="${pfx}themes.css`),script=html.indexOf(`<script src="${pfx}theme.js`),site=html.indexOf('site-theme.css');
    assert.ok(theme>-1&&script>theme&&site>script,p);
    assert.ok(!/<script src="[^"]*theme\.js[^"]*"[^>]*\b(?:defer|async)\b/.test(html),p+': theme.js must block to avoid a flash');
    assert.ok(existsSync(fileURLToPath(new URL(pfx+'themes.css',new URL(p,docs)))),p);
  }
});

test('the neutral palette is tokenised: no old dark-theme surface hex values remain in site CSS',()=>{
  const old=/#(?:101727|1b293c|1f2b3b|182333|39465a|e5e9ef)\b/i;
  for(const f of ['site-theme.css','home.css','world-info.css','outfitter/outfitter.css','auction-house/auction.css','sim/combat-layout.css','sim/planner.css','world-chat/world-chat.css','quality-select.css']){
    const hit=read(f).match(old);
    assert.ok(!hit,`${f} still hard-codes ${hit&&hit[0]}`);
  }
});

test('semantic colours survive: item rarity, status and chart colours are not themed',()=>{
  const css=read('quality-select.css')+read('auction-house/auction.css')+read('site-theme.css');
  assert.match(css,/--quality-2:#1eff00|--item-quality/);
  assert.match(read('index.html')+read('site-theme.css'),/fc3039/,'viewer dot keeps its red');
});

function runThemeScript(stored){
  const store=new Map(stored?[['equadis-theme',stored]]:[]),attrs={};
  const sandbox={document:{documentElement:{setAttribute:(k,v)=>{attrs[k]=v;}},readyState:'loading',addEventListener(){},querySelector:()=>null},
    localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v)},window:{addEventListener(){}}};
  vm.runInNewContext(read('theme.js'),sandbox);
  return {attrs,store,api:sandbox.window.EquadisTheme};
}

test('theme.js: Bubbles for new visitors, stored choice wins, junk is ignored, choice persists',()=>{
  assert.equal(runThemeScript(null).attrs['data-theme'],'bubbles');
  assert.equal(runThemeScript('light').attrs['data-theme'],'light');
  assert.equal(runThemeScript('dark').attrs['data-theme'],'dark');
  assert.equal(runThemeScript('<script>').attrs['data-theme'],'bubbles');
  const r=runThemeScript(null);r.api.set('dark');
  assert.equal(r.store.get('equadis-theme'),'dark');assert.equal(r.attrs['data-theme'],'dark');
  r.api.set('neon');assert.equal(r.store.get('equadis-theme'),'dark','unknown themes are rejected');
});

test('storage migration: runs only on equadis.dev, reads only from GitHub Pages, never overwrites, copies only OctoBot keys',()=>{
  const js=read('storage-migrate.js'),bridge=read('storage-bridge.html');
  assert.match(js,/location\.hostname!=='equadis\.dev'\)return/);
  assert.match(js,/e\.origin!==SOURCE/);
  assert.match(js,/localStorage\.getItem\(k\)!==null\)return/,'existing keys are kept');
  assert.match(js,/\^\(octobot-\|octosim\\.\)/);
  assert.match(bridge,/e\.origin!==TARGET/);
  assert.ok(!/removeItem|clear\(|\.delete\(|\.put\(/.test(js+bridge),'never deletes or overwrites anything');
  for(const p of pages)assert.match(read(p),/storage-migrate\.js/,p);
});

test('every localStorage key OctoBot uses is covered by the migration prefixes',()=>{
  const keys=new Set();
  for(const f of ['outfitter/outfitter.mjs','raid-sounds.js','sim/configuration.mjs','sim/item-picker.mjs','sim/planner.mjs','sim/core/build-library.mjs','world-chat/index.html','world-chat/world-chat.js'])
    for(const m of read(f).matchAll(/(?:=\s*|Item\()\s*[`'"]((?:octobot|octosim)[^`'"$]*)/g))keys.add(m[1]);
  assert.ok(keys.size>=10,[...keys].join());
  for(const k of keys)if(k!=='octosim-build-library')assert.match(k,/^(octobot-|octosim\.)/,k);
  // saved builds live in IndexedDB, which the migration copies explicitly
  assert.match(read('storage-migrate.js'),/octosim-build-library/);assert.match(read('storage-bridge.html'),/octosim-build-library/);
});
