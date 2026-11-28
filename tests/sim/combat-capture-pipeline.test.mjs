// OctoCombatCapture 0.2.0 -> raw parser -> normalizer -> existing log importer -> analysis.
// The fixture is SYNTHETIC (tests/sim/lua/run-capture.lua scripts a mock client); nothing here is an observation of OctoWoW.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {parseCombatText} from '../../tools/sim/combat-text.mjs';
import {parseCombatCaptures} from '../../tools/sim/combat-captures.mjs';
import {normalizeSession,parseContext} from '../../tools/sim/combat-normalize.mjs';
import {analyseCapture,compareExpectation,wilson} from '../../tools/sim/combat-analyse.mjs';
import {importNormalizedCombatLog,summarizeObservedLog} from '../../docs/sim/core/combat-log-verification.mjs';

const fixturePath=new URL('./fixtures/octocombat-synthetic.lua',import.meta.url);
const raw=readFileSync(fixturePath,'utf8');
// The same capture without the deliberately unrecognised line, with the sequence numbers closed up so the session stays contiguous.
const payloadOf=line=>Buffer.from((line.match(/\|([a-f0-9]*)",?\s*$/)||[])[1]||'','hex').toString();
const cleanRaw=(()=>{let seq=0;return raw.split('\n').filter(l=>!/not a recognised combat message/.test(payloadOf(l))).map(l=>l.replace(/^(\s*"OCTOCOMBAT1\|\d+\|)\d+(\|)/,(m,head,bar)=>head+(++seq)+bar)).join('\n');})();
const run=text=>{const parsed=parseCombatCaptures(text),session=parsed.sessions[0],normalized=normalizeSession(session);return {parsed,session,normalized,log:importNormalizedCombatLog(normalized.log)};};

test('combat text: the standard 1.12 formats parse into structured lines, possessive abilities before plain attackers, unknown text to null',()=>{
  const p=parseCombatText;
  assert.deepEqual(p('You hit Dummy for 123. (glancing)'),{kind:'damage',who:'self',source:'Auto Attack',target:'Dummy',amount:123,critical:false,school:'physical',periodic:false,glancing:true,crushing:false,resisted:0,absorbed:0,blocked:0});
  assert.equal(p('You crit Dummy for 300.').critical,true);
  assert.deepEqual([p('Your Fireball crits Dummy for 900 Fire damage. (100 resisted)').school,p('Your Fireball crits Dummy for 900 Fire damage. (100 resisted)').resisted],['fire',100]);
  assert.equal(p('Dummy suffers 30 Bleed damage from your Rake.').periodic,true);
  assert.deepEqual([p("Boss's Cleave hits you for 400.").source,p("Boss's Cleave hits you for 400.").attacker],['Cleave','Boss']);
  assert.deepEqual([p('Boss hits you for 200.').source,p('Boss hits you for 200.').attacker],['Auto Attack','Boss']);
  for(const [text,outcome] of [['You miss Dummy.','miss'],['You attack. Dummy dodges.','dodge'],['You attack. Dummy parries.','parry'],['You attack. Dummy blocks.','block'],['Your Eviscerate was dodged by Dummy.','dodge'],['Your Fireball was resisted by Dummy.','resist'],['Your Gouge failed. Dummy is immune.','immune']])
    assert.equal(p(text).outcome,outcome,text);
  assert.deepEqual(p('You gain 20 Energy from Vigor.'),{kind:'power-gain',resource:'energy',amount:20,source:'Vigor'});
  assert.deepEqual(p('You gain Flurry (2).'),{kind:'aura-gain',name:'Flurry',stacks:2});
  assert.equal(p('Flurry fades from you.').kind,'aura-fade');
  assert.equal(p('Not a combat message.'),null);assert.equal(p(42),null);
});

test('the synthetic fixture parses: every session complete, one deliberately unrecognised line is rejected, never counted',()=>{
  const {parsed,session,normalized,log}=run(raw);
  assert.equal(parsed.rejected.length,0);assert.equal(session.complete,true);
  assert.equal(normalized.log.rejected.length,1);assert.match(normalized.log.rejected[0].text,/not a recognised combat message/);
  assert.equal(log.complete,false,'an unrecognised line makes the log incomplete');
  const clean=run(cleanRaw);assert.equal(clean.log.complete,true);assert.equal(clean.log.rejected.length,0);
});

test('normalization: attack results and damage reconcile, units are anonymised, context and marks are carried',()=>{
  const {normalized,log}=run(cleanRaw);
  const json=JSON.stringify(normalized.log);assert.ok(!json.includes('Synthetic Dummy'),'names are replaced by unit ids');
  assert.deepEqual(log.actorIds.sort(),['player','unit-1']);assert.deepEqual(log.targetIds.sort(),['player','unit-1']);
  const mine=log.events.filter(e=>e.actorId==='player');
  const outcomes=mine.filter(e=>e.type==='attack-result'&&e.source==='Auto Attack').map(e=>e.outcome);
  assert.deepEqual(outcomes,['hit','crit','miss','dodge','glancing','hit']);
  assert.ok(mine.filter(e=>e.type==='attack-result').every(e=>e.landed===(e.outcome!=='miss'&&e.outcome!=='dodge')));
  const crit=mine.find(e=>e.type==='damage'&&e.source==='Eviscerate');assert.deepEqual([crit.raw,crit.effective,crit.overkill,crit.critical],[640,640,0,true]);
  assert.equal(mine.filter(e=>e.type==='damage'&&e.periodic).length,2,'Rupture ticks are damage events without an attack result');
  assert.ok(!mine.some(e=>e.type==='attack-result'&&e.source==='Rupture'));
  assert.deepEqual(normalized.nameMap,{'unit-1':'Synthetic Dummy'},'the mapping is returned for local use, not stored in the log');
  const m=normalized.meta;assert.deepEqual(m.marks.map(x=>x.label),['T01-attack-table','T02-aura']);
  assert.deepEqual([m.context.classId,m.context.level,m.context.clientBuild,m.context.talents['1.2'],m.context.items['16'],m.context.target.level],['rogue',60,'5875',2,12345,63]);
  assert.equal(m.snapshots.length,1);assert.equal(m.snapshots[0].meleeCritPct,7.5);assert.deepEqual(m.snapshots[0].attackPower,[100,50,0]);
  assert.ok(m.samples.length>15&&m.samples.every(s=>s.powerType===3));
  assert.equal(m.deaths.length,1);
  const kept=normalizeSession(parseCombatCaptures(cleanRaw).sessions[0],{keepNames:true});assert.ok(JSON.stringify(kept.log).includes('unit:Synthetic Dummy'));assert.equal(kept.nameMap,null);
});

test('the existing observed-log summary accepts the normalized log',()=>{
  const {log}=run(cleanRaw);
  const summary=summarizeObservedLog(log,'player','Eviscerate');
  assert.equal(summary.actorId,'player');assert.equal(summary.complete,true);assert.ok(summary.damage.n>=1);
});

test('analysis by mark: attack table counts with Wilson intervals, swing intervals, ticks, auras, power gains and resource samples',()=>{
  const {normalized,log}=run(cleanRaw);
  const a=analyseCapture({...normalized,log});
  assert.equal(a.schema,'octosim-capture-analysis-v1');assert.equal(a.complete,true);assert.deepEqual(a.segments.map(s=>s.label),['T01-attack-table','T02-aura']);
  const t1=a.segments[0],auto=t1.outgoing['Auto Attack'];
  assert.equal(auto.attempts,6);assert.equal(auto.outcomes.dodge.k,1);assert.equal(auto.crit.k,1);assert.equal(auto.landed.k,4);
  assert.equal(t1.outgoing['Eviscerate'].attempts,2);assert.equal(t1.incoming['Auto Attack'].attempts,2);
  assert.equal(t1.timing.autoAttackIntervalsMs.mean,1800,'the scripted swing interval');
  assert.equal(t1.timing['Rupture tick intervals ms'].mean,2000);
  const energy=t1.resourceSamples['3'];assert.deepEqual(energy.increaseSizes,{20:3});assert.equal(energy.increaseIntervalsMs.mean,2000);assert.equal(energy.maxComboPoints,1);
  const t2=a.segments[1];assert.equal(t2.auras.Flurry.gains,1);assert.deepEqual(t2.auras.Flurry.durationsMs,[3000]);assert.equal(t2.powerGains['energy:Vigor'].amount.mean,20);
  const w=wilson(0,1000);assert.ok(w.lower<1e-9);assert.ok(w.upper<.005,'0 of 1000 bounds the rate below 0.4%');
  const half=wilson(500,1000);assert.ok(Math.abs(half.rate-.5)<1e-12&&half.lower<.5&&half.upper>.5&&half.upper-half.lower<.07);
  assert.throws(()=>wilson(5,3),/Invalid counts/);
});

test('expectation checks: insufficient samples are never a verdict; a rate outside the 95% interval is a discrepancy; one inside is only consistent',()=>{
  const {normalized,log}=run(cleanRaw),a=analyseCapture({...normalized,log});
  assert.equal(compareExpectation(a,{segment:'T01-attack-table',source:'Auto Attack',outcome:'miss',expectedRate:.08}).status,'insufficient-samples');
  assert.equal(compareExpectation(a,{segment:'nope',source:'Auto Attack',outcome:'miss',expectedRate:.08}).status,'segment-not-found');
  assert.equal(compareExpectation(a,{segment:'T01-attack-table',source:'Nothing',outcome:'miss',expectedRate:.08}).status,'no-observations');
  // synthetic large sample built directly from counts
  const big=k=>({segments:[{label:'T',outgoing:{'Auto Attack':{attempts:1000,outcomes:{miss:wilson(k,1000)},crit:wilson(0,1000),landed:wilson(1000-k,1000)}},incoming:{}}]});
  assert.equal(compareExpectation(big(80),{segment:'T',source:'Auto Attack',outcome:'miss',expectedRate:.08}).status,'consistent');
  assert.equal(compareExpectation(big(150),{segment:'T',source:'Auto Attack',outcome:'miss',expectedRate:.08}).status,'discrepancy');
  assert.throws(()=>compareExpectation(big(1),{segment:'T',source:'Auto Attack',outcome:'miss',expectedRate:8}),/probability/);
});

test('context parsing keeps unknown keys visible instead of dropping them',()=>{
  const c=parseContext('addon=0.2.0\nclass=DRUID\nlevel=60\nfuture=1\ntarget=none');
  assert.deepEqual([c.classId,c.level,c.target,c.unknownKeys],['druid',60,null,['future']]);
});

// ---- the addon itself: regenerate the fixture under LuaJIT when it is installed ---------------------------------------------
const luajit=[process.env.LUAJIT,'luajit',process.env.LOCALAPPDATA&&`${process.env.LOCALAPPDATA}\\Programs\\LuaJIT\\bin\\luajit.exe`].filter(Boolean).find(cmd=>{try{return spawnSync(cmd,['-v']).status===0;}catch{return false;}});
test('OctoCombatCapture.lua under a scripted 1.12 mock reproduces the committed fixture byte for byte',{skip:luajit?false:'LuaJIT not installed (set LUAJIT or install it); the committed fixture is still parsed by the tests above'},()=>{
  const result=spawnSync(luajit,['tests/sim/lua/run-capture.lua'],{cwd:new URL('../../',import.meta.url),encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout.replace(/\r\n/g,'\n'),raw.replace(/\r\n/g,'\n'),'regenerate with: luajit tests/sim/lua/run-capture.lua > tests/sim/fixtures/octocombat-synthetic.lua');
});

// ---- Lua 5.0 compatibility of the capture addons (a subset of the EqDebug lint rules; run them with that lint too) ----
const strip=src=>src.replace(/--\[\[[\s\S]*?\]\]/g,'').replace(/--[^\n]*/g,'').replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,'""');
const RULES=[[/\.\.\./,'vararg expression'],[/#/,'# length operator'],[/%/,'% modulo operator'],[/\bselect\s*\(/,'select()'],[/\bstring\.(match|gmatch)\b|\bgmatch\b/,'string.match/gmatch'],[/:\s*(sub|find|gsub|format|lower|upper|len|rep|byte|match)\s*\(/,'string method call'],[/\bmath\.huge\b/,'math.huge'],[/\bgoto\b/,'goto'],[/\b(os|io)\s*\./,'os/io library'],[/\bxpcall\b/,'xpcall']];
for(const file of ['OctoCombatCapture/OctoCombatCapture.lua','OctoStatCapture/OctoStatCapture.lua','evidence-capture/OctoSimCapture.lua'])
  test(`${file} uses only Lua 5.0 constructs the 1.12 client has`,()=>{
    const code=strip(readFileSync(new URL('../../tools/sim/'+file,import.meta.url),'utf8'));
    for(const [pattern,name] of RULES)assert.ok(!pattern.test(code),`${file}: ${name}`);
  });
test('the toc lists the saved variable and file',()=>{
  const toc=readFileSync(new URL('../../tools/sim/OctoCombatCapture/OctoCombatCapture.toc',import.meta.url),'utf8');
  assert.match(toc,/## SavedVariables: OctoCombatCaptures/);assert.match(toc,/OctoCombatCapture\.lua/);assert.match(toc,/## Version: 0\.2\.0/);
  assert.ok(existsSync(new URL('../../tools/sim/OctoCombatCapture/OctoCombatCapture.lua',import.meta.url)));
});
