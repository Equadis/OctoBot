import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const BASE='https://equadis.github.io/OctoBot/';
const ROUTES=['population','status','sim','outfitter','entity-viewer','world-info','auction-house','world-chat','guides'];
const docs=new URL('../docs/',import.meta.url);
const page=route=>readFileSync(new URL(route+'/index.html',docs),'utf8');
const source=readFileSync(new URL('site-nav.js',docs),'utf8');

// A tiny DOM: just enough for the renderer, so the real shipped script is what gets tested.
function el(tag){return {tag,children:[],attrs:{},className:'',textContent:'',
  setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k]??null;},
  appendChild(c){this.children.push(c);c.parent=this;return c;},
  get firstChild(){return this.children[0]??null;},removeChild(c){this.children.splice(this.children.indexOf(c),1);return c;},
  get ownerDocument(){return {createElement:el};}};}
const {render}=(()=>{const module={exports:{}};vm.runInNewContext(source,{module,window:undefined,document:undefined},{filename:'site-nav.js'});return module.exports;})();
function rendered(route,base){
  const nav=el('nav');nav.attrs['data-current']=route;render(nav,base);
  return nav.children.map(g=>({label:g.attrs['aria-label'],links:g.children.find(c=>c.className==='nav-group-links').children.map(a=>({text:a.textContent,href:a.attrs.href,current:a.attrs['aria-current']==='page'}))}));
}

test('navigation shows each tool and Guides in the expected groups',()=>{
  const groups=rendered('sim','');
  assert.deepEqual(groups.map(group=>[group.label,group.links.map(link=>link.text)]),[
    ['Metrics',['Population','Server Status']],
    ['Gear and Items',['Gear Planner','Dressing Room','Entity Viewer']],
    ['World Data',['World Info','World Chat','Auction House']],
    ['Other',['Guides']]
  ]);
});

test('Auction House is accessible and no longer marked Under Construction on the home page',()=>{
  const nav=el('nav');
  nav.attrs['data-current']='auction-house';
  render(nav,'../');
  const auction=nav.children.flatMap(group=>group.children.find(c=>c.className==='nav-group-links').children).find(link=>link.textContent==='Auction House');
  assert.equal(auction.getAttribute('href'),'../auction-house/');
  assert.equal(auction.getAttribute('aria-disabled'),null);
  assert.equal(auction.getAttribute('aria-current'),'page');
  const home=readFileSync(new URL('index.html',docs),'utf8');
  const card=home.match(/<a class="home-card" href="auction-house\/">[^\n]*<\/a>/)?.[0];
  assert.ok(card,'Auction House links directly from the home page');
  assert.doesNotMatch(card,/home-construction-icon|Under Construction/);
});

test('every page uses the shared script, names itself, and highlights only its own link',()=>{
  for(const route of ROUTES){
    const html=page(route);
    assert.match(html,new RegExp(`<nav class="page-nav" aria-label="Dashboard pages" data-current="${route}"></nav><script src="../site-nav.js`),route);
    assert.ok(!/<nav class="page-nav"[^>]*>\s*<a/.test(html),`no hand-written duplicate links on /${route}/`);
    const current=rendered(route,'../').flatMap(g=>g.links).filter(l=>l.current);
    assert.equal(current.length,1,route);
  }
});

test('enabled links resolve to the canonical directory URLs from every page',()=>{
  const expected=['population/','status/','sim/','outfitter/','entity-viewer/','world-info/','world-chat/','auction-house/','guides/'].map(p=>new URL(p,BASE).href);
  for(const route of ROUTES){
    const urls=rendered(route,'../').flatMap(g=>g.links).filter(l=>l.href).map(l=>{const u=new URL(l.href,new URL(route+'/',BASE));return u.origin+u.pathname;});
    assert.deepEqual(urls,expected,route);
  }
});

test('separators are thin borders between groups only, matching the header rule',()=>{
  const css=readFileSync(new URL('site-theme.css',docs),'utf8');
  assert.match(css,/\.nav-group\+\.nav-group\{[^}]*border-left:1px solid var\(--line\)/);
  assert.match(css,/site-header\{[^}]*border-bottom:1px solid var\(--line\)/);   // same colour token as the line under the header
  assert.doesNotMatch(css,/\.nav-group a\+a/);                                     // none between links within a group
  assert.match(css,/@media\(max-width:1000px\)\{[^@]*border-top:1px solid var\(--line\)/); // horizontal rule when stacked on narrow screens
});

test('the home page keeps direct access to the available tools',()=>{
  const html=readFileSync(new URL('index.html',docs),'utf8');
  const hrefs=[...html.matchAll(/class="home-card" href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(hrefs,['population/#server=all','status/','sim/','outfitter/','entity-viewer/','world-info/','world-chat/','auction-house/','guides/']);
});

test('tab size is pinned in the shared theme so pages that restyle .page-nav a cannot make tabs taller or thinner',()=>{
  const css=readFileSync(new URL('site-theme.css',docs),'utf8');
  assert.match(css,/\.page-nav \.nav-group a\{[^}]*height:38px[^}]*padding:0 13px[^}]*font-size:12px/);
});

test('the header box model is fixed in the shared theme, so every tab has the same header height',()=>{
  const css=readFileSync(new URL('site-theme.css',docs),'utf8');
  assert.match(css,/\.site-header,\.planner-view \.site-header\{box-sizing:border-box\}/);
  assert.match(css,/min-height:74px/);
});

test('the Auction House page loads its auction module and shared viewer counter',()=>{
  const html=page('auction-house');
  assert.match(html,/<script type="module" src="auction\.js\?v=[^"]+"><\/script>/);
  assert.match(html,/<script src="\.\.\/viewer-presence\.js\?v=[^"]+" defer><\/script>/);
  assert.doesNotMatch(html,/ah-maintenance-notice/);
});


test('dashboard link previews use the matching dashboard card icons',()=>{
  const home=readFileSync(new URL('index.html',docs),'utf8');
  const cards=[...home.matchAll(/<a class="home-card" href="([^"]+)"[^>]*><img class="home-card-icon" src="([^"]+)"/g)];
  assert.equal(cards.length,9);
  for(const [,href,icon] of cards){
    const path=href.split('#')[0]+'index.html';
    const page=readFileSync(new URL(path,docs),'utf8');
    assert.ok(page.includes('<meta property="og:image" content="'+icon+'">'),path+' uses the dashboard icon');
    assert.ok(page.includes('<meta name="twitter:image" content="'+icon+'">'),path+' uses the dashboard icon for Twitter too');
    assert.doesNotMatch(page,/<meta property="og:image:(width|height)" content="(1200|630)">/);
  }
});

test('healthy live and quiet World Chat collectors pulse, warnings remain distinct',()=>{
  const page=readFileSync(new URL('world-chat/index.html',docs),'utf8');
  const js=readFileSync(new URL('world-chat/world-chat.js',docs),'utf8');
  const css=readFileSync(new URL('world-chat/world-chat.css',docs),'utf8');
  assert.doesNotMatch(page,/\(Alpha\)|Alpha:/);
  assert.match(js,/live:"Collector is live"/);
  assert.match(js,/quiet:"Collector is live"/);
  assert.match(js,/degraded:"Degraded · check channel membership or upload"/);
  assert.match(css,/#feed-state\[data-state=live\],#feed-state\[data-state=quiet\]\{color:[^;]+;animation:chat-feed-live 4s ease-in-out infinite\}/);
  assert.match(css,/@keyframes chat-feed-live\{0%,100%\{opacity:1\}50%\{opacity:\.5\}\}/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});
