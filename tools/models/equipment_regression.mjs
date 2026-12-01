// Browser regression of how the Dressing Room keeps equipment when other things change, run in a real headless browser against the real page and Worker code.
//
//   node tools/models/equipment_regression.mjs <server base url> <out folder>
//
// The server is tools/models/e2e_server.mjs on a built set (nothing is uploaded). Checks, each printed as PASS or FAIL (exit status 1 when any fails):
//   skins   : with four items worn, switching through every skin of the body leaves all four applied and the viewer without failed requests
//   bodies  : the same four items are applied on all 20 bodies (10 races x 2 sexes) after switching race and sex
//   swap    : a shoulder item that replaces another renders like the same item on a fresh body (no texture left over); a control proves the comparison can tell items apart
//   shoulders: for every case of shoulder_cases.json both shoulders are drawn, or one by design, and neither is a black silhouette
// PNGs and report.json go to the out folder.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {launch} from './cdp.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const [base,out]=process.argv.slice(2);
if(!out){console.error('usage: node tools/models/equipment_regression.mjs <server base url> <out folder>');process.exit(2);}
fs.mkdirSync(out,{recursive:true});
const GEAR={3:47087,5:42060,16:25,17:1168};          // Netherwind Epaulets (shoulders), Gold Embroidered Black Doublet, Worn Shortsword, Skullflame Shield
const report={checks:[]};
let failed=0;
const check=(name,ok,detail='')=>{report.checks.push({name,ok,detail});if(!ok)failed++;console.log(`${ok?'PASS':'FAIL'}  ${name}${detail?'  '+detail:''}`);};

const browser=await launch({width:900,height:1000});
const outfitHash=outfit=>`location.hash='outfit='+encodeURIComponent(${JSON.stringify(JSON.stringify({version:1,hideHead:false,hideBack:false,look:{},gear:{},...outfit}))}); 1`;
const ready=(race,gender,want)=>browser.waitFor(`(()=>{const o=window.__outfitter;return !!o&&!!o.actor()&&o.outfit().race===${race}&&o.outfit().gender===${gender}&&document.getElementById('model-status').hidden&&o.applied().length>=${want}})()`,45000);
const box=()=>browser.eval('(()=>{const r=document.querySelector(".model-wrap").getBoundingClientRect();return {x:r.x,y:r.y+scrollY,width:r.width,height:r.height}})()');
const applied=()=>browser.eval('JSON.stringify(window.__outfitter.applied().map(a=>a[0]).sort((a,b)=>a-b))').then(JSON.parse);
// Mean absolute difference per channel (0 to 255) between two PNGs, computed by the page's own canvas.
const meanDiff=(a,b)=>browser.eval(`(async()=>{const load=s=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src='data:image/png;base64,'+s;});
  const [x,y]=await Promise.all([load(${JSON.stringify(a.toString('base64'))}),load(${JSON.stringify(b.toString('base64'))})]);
  const px=i=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,i.width,i.height).data;};
  const p=px(x),q=px(y);let s=0;for(let k=0;k<p.length;k+=4)s+=Math.abs(p[k]-q[k])+Math.abs(p[k+1]-q[k+1])+Math.abs(p[k+2]-q[k+2]);return s/(p.length/4*3);})()`);

try {
  await browser.goto(`${base}/outfitter/?debug`);
  await browser.eval('localStorage.clear(); 1');
  if(!await browser.waitFor('!!window.__outfitter&&window.__outfitter.skins().length>0&&!!window.__outfitter.actor()',90000))throw Error('the page did not start');

  // --- skins ---
  await browser.eval(outfitHash({race:1,gender:0,gear:GEAR}));
  await ready(1,0,4);
  const baseline=await applied();
  const skins=await browser.eval('JSON.stringify(window.__outfitter.skins().filter(s=>s.labelled&&s.variants.some(v=>v.race===1&&v.gender===0)).map(s=>s.id))').then(JSON.parse);
  let kept=0;
  for(const skin of skins) {
    await browser.eval(outfitHash({race:1,gender:0,gear:GEAR,skin}));
    await browser.waitFor(`window.__outfitter.outfit().skin===${JSON.stringify(skin)}&&document.getElementById('model-status').hidden`,20000);
    await browser.sleep(900);
    if(JSON.stringify(await applied())===JSON.stringify(baseline))kept++;
  }
  check('equipment stays applied while switching through every skin of the body',skins.length>=6&&kept===skins.length,`${kept}/${skins.length} skins, applied slots ${baseline}`);
  check('the baseline outfit applied all four items (viewer slots: shoulders 3, chest 5, shield 14, main hand 21)',JSON.stringify(baseline)===JSON.stringify([3,5,14,21]),String(baseline));

  // --- bodies ---
  const short=[];
  for(let race=1;race<=10;race++)for(const gender of [0,1]) {
    await browser.eval(outfitHash({race,gender,gear:GEAR}));
    await ready(race,gender,1);
    await browser.sleep(1200);
    const slots=await applied();
    if(slots.length<4)short.push(`${race}:${gender} [${slots}]`);
  }
  check('the four items are applied on all 20 bodies after switching race and sex',short.length===0,short.join('; '));

  // --- swap ---
  const snap=async(gear,name)=>{await browser.eval(outfitHash({race:1,gender:0,gear}));await ready(1,0,Object.keys(gear).length);await browser.sleep(2500);
    await browser.eval(`(()=>{const r=window.__outfitter.viewer().renderer;r.azimuth=${Math.PI*0.5};r.zoom.current=2.2;r.zoom.target=2.2;})()`);await browser.sleep(2000);
    const b=await box(),frames=[];
    for(let i=0;i<4;i++) {frames.push(await browser.screenshot({...b,height:b.height*0.5}));await browser.sleep(450);}
    fs.writeFileSync(path.join(out,name+'.png'),frames[0]);return frames;};   // the shoulders, seen from behind and close up, four frames of the idle animation
  const closest=async(a,b)=>{let best=Infinity;for(const x of a)for(const y of b)best=Math.min(best,await meanDiff(x,y));return best;};
  // The check compares the mean colour of what the item adds to the bare body, which does not move when the camera drifts a few pixels between loads.
  const bareFrames=await snap({},'swap-bare');
  const colour=(frames)=>browser.eval(`(async()=>{const load=s=>new Promise(r=>{const e=new Image();e.onload=()=>r(e);e.src='data:image/png;base64,'+s;});
    const px=async s=>{const i=await load(s);const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);return g.getImageData(0,0,i.width,i.height).data;};
    const d=await px(${JSON.stringify(frames[0].toString('base64'))}),r=await px(${JSON.stringify(bareFrames[0].toString('base64'))});
    let n=0,R=0,G=0,B=0;for(let k=0;k<d.length;k+=4){if(Math.abs(d[k]-r[k])+Math.abs(d[k+1]-r[k+1])+Math.abs(d[k+2]-r[k+2])>90&&Math.abs(d[k]-d[k+1])+Math.abs(d[k+1]-d[k+2])>0){n++;R+=d[k];G+=d[k+1];B+=d[k+2];}}
    return [R/n,G/n,B/n,n];})()`);
  const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
  const fresh=await colour(await snap({3:13867},'swap-fresh-runecloth'));
  await snap({3:47087},'swap-first-netherwind');
  const swapped=await colour(await snap({3:13867},'swap-swapped-runecloth'));          // the same body, the shoulder replaced
  const control=await colour(await snap({3:47087},'swap-control-netherwind'));
  const same=dist(fresh,swapped),different=dist(fresh,control);
  check('a replaced shoulder has the colours of the same item on a fresh body, not of the item it replaced',different>20&&same<different*0.4,`swapped ${same.toFixed(1)}, a different item ${different.toFixed(1)} (mean colour distance)`);

  // --- shoulders ---
  // Two measures per case, both from the pictures the page really drew (back view, close up): (1) the share of pure-black pixels, which is how an untextured model shows;
  // (2) for an item that has two pauldrons, how much each half of the picture differs from the same body with nothing on, which catches a pauldron that is not drawn at all.
  const cases=JSON.parse(fs.readFileSync(path.join(here,'shoulder_cases.json'),'utf8'));
  const shoot=async gear=>{await browser.eval(outfitHash({race:1,gender:0,gear}));await ready(1,0,Object.keys(gear).length);
    await browser.eval(`(()=>{const r=window.__outfitter.viewer().renderer;r.azimuth=${Math.PI*0.5};r.zoom.current=2.2;r.zoom.target=2.2;})()`);await browser.sleep(2600);
    return browser.screenshot(await box());};
  const bare=await shoot({});fs.writeFileSync(path.join(out,'shoulder-bare.png'),bare);
  const analyse=(png,reference)=>browser.eval(`(async()=>{const load=s=>new Promise(r=>{const e=new Image();e.onload=()=>r(e);e.src='data:image/png;base64,'+s;});
    const px=async s=>{const i=await load(s);const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);return [g.getImageData(0,0,i.width,i.height).data,i.width,i.height];};
    const [d,w,h]=await px(${JSON.stringify(png.toString('base64'))}),[r]=await px(${JSON.stringify(reference.toString('base64'))});
    let black=0,left=0,right=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;if(Math.max(d[k],d[k+1],d[k+2])<8)black++;
      if(Math.abs(d[k]-r[k])+Math.abs(d[k+1]-r[k+1])+Math.abs(d[k+2]-r[k+2])>60){if(x<w/2)left++;else right++;}}
    return {black:black/(w*h),left,right};})()`);
  for(const c of cases) {
    const png=await shoot(c.gear);
    fs.writeFileSync(path.join(out,`shoulder-${c.name}.png`),png);
    Object.assign(c,await analyse(png,bare));
  }
  const blackish=cases.filter(c=>c.black>0.005).map(c=>`${c.name} ${(c.black*100).toFixed(1)}% pure black`);
  check('no shoulder case draws a black silhouette (under 0.5% pure-black pixels)',blackish.length===0,blackish.join('; '));
  const lopsided=cases.filter(c=>c.bothSides&&Math.min(c.left,c.right)<0.35*Math.max(c.left,c.right)).map(c=>`${c.name} left ${c.left} right ${c.right}`);
  check('every two-pauldron case draws both pauldrons (each half has at least 35% of the other half changed pixels)',lopsided.length===0,lopsided.join('; '));
  report.shoulders=cases.map(c=>({name:c.name,blackShare:c.black,left:c.left,right:c.right}));
  check('no failed requests and no script errors',browser.failedRequests.length===0&&browser.consoleErrors.length===0,`${browser.failedRequests.length} failed, ${browser.consoleErrors.length} errors`);
} catch(error) {
  check('the regression ran to the end',false,error.message);
} finally {
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,1));
  await browser.close();
}
process.exit(failed?1:0);
