import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const root=new URL('../docs/',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const theme=read('site-theme.css');

test('the three base colours are shared tokens with the specified values',()=>{
 assert.match(theme,/--bg-page:var\(--eq-bg\);--bg-panel:var\(--eq-panel\);--bg-control:var\(--eq-input\);/);
 assert.match(theme,/--panel:var\(--bg-panel\)/,'existing panel users follow the token');
 assert.match(theme,/background:var\(--bg-page\);color:var\(--eq-text\)/);
});
test('pages no longer hard-code competing page, panel or control backgrounds',()=>{
 const files=execFileSync('git',['ls-files','docs'],{cwd:new URL('../',import.meta.url),encoding:'utf8'}).split('\n').filter(f=>/\.(css|html)$/.test(f)&&!/social|sim\/data/.test(f));
 const stale=/background(?:-color)?\s*:\s*(#171a21|#1f2b3b|#1e242e|#1b2029|#171c24|#202630|#252e3b)\b/i;
 for(const file of files){
  const text=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const match=text.match(stale);
  assert.ok(!match,`${file} still hard-codes ${match&&match[1]}`);
 }
 for(const page of ['population/index.html','status/index.html','sim/planner.css','outfitter/outfitter.css'])assert.match(read(page),/background:var\(--bg-page\)/,page);
 assert.match(read('population/index.html'),/\.chart-card\{background:var\(--bg-panel\)/);
 // Buttons, drop-downs and fields take their look from the shared sheet, and pages do not repeat it.
 assert.match(theme,/body button,body select\{background:var\(--eq-button\);border:1px solid var\(--eq-button-border\);border-radius:var\(--eq-r-pill\)/);
 assert.doesNotMatch(read('world-chat/world-chat.css'),/\.chat-controls select\{[^}]*background/);
 assert.doesNotMatch(read('auction-house/auction.css'),/\.ah-btn\{[^}]*background/);
 assert.match(read('home.css'),/\.home-card\{[^}]*background:var\(--bg-panel\)/);
});
test('intentional state colours are untouched',()=>{
 assert.match(read('auction-house/auction.css'),/\.ah-btn\[aria-pressed=true\],\.ah-btn\[aria-expanded=true\]\{background:var\(--eq-primary\);color:var\(--eq-on-primary\)/);
 assert.match(read('home.css'),/\.home-card:hover,\.home-card:focus-visible\{border-color:var\(--eq-button-hover-border\);background:var\(--eq-raised\)/);
 assert.match(read('world-info.css'),/\.state-tag\.online\{background:#1e3b33/);
});
test('the animated ellipsis is one shared 80 BPM animation: 4 frames of 750 ms, zero to three dots, no fading',()=>{
 assert.match(theme,/\.dots::after\{content:"\.\.\.";display:inline-block;white-space:nowrap;clip-path:inset\(0 100% 0 0\);animation:ellipsis-dots 3s step-end infinite\}/);
 const frames=[...theme.matchAll(/(\d+)%\{clip-path:inset\(0 ([\d.]+)%? 0 0\)\}/g)].map(m=>[Number(m[1]),Number(m[2])]);
 assert.deepEqual(frames,[[0,100],[25,66.6667],[50,33.3333],[75,0]],'none, one, two, three dots at even quarter points of a 3 s cycle');
 assert.equal(3000/frames.length,750);
 assert.match(theme,/prefers-reduced-motion:reduce\)\{\.dots::after\{animation:none;clip-path:none\}/);
 assert.doesNotMatch(theme.slice(theme.indexOf('@keyframes ellipsis-dots')),/opacity|ease|bounce|alternate/);
 const info=read('world-info.js');
 for(const word of ['Leaving','Learning','Overdue'])assert.match(info,new RegExp(`out\\.textContent = '${word}'; out\\.classList\\.add\\('dots'\\)`));
 assert.doesNotMatch(read('world-info.css'),/loading-dots/,'no second implementation');
});
