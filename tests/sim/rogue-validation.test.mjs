import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createExplicitClassEncounter} from '../../docs/sim/core/combat-class-runtime.mjs';
import {buildValidationReport,compareValue,compareRate,reportMarkdown,summariseFight,CONFIG_SCHEMA,REPORT_SCHEMA} from '../../tools/sim/rogue-validation.mjs';

// A synthetic Rogue-shaped scenario: one white attack and one builder. Numbers are arithmetic inputs, not game values.
const dmg=(n,crit)=>({kind:'damage',when:'always',formula:{min:n,max:n,terms:[],multiplier:1},outcomes:[{name:'miss',probability:.1,multiplier:0,landed:false},{name:'hit',probability:.9-crit,multiplier:1,landed:true},{name:'crit',probability:crit,multiplier:2,landed:true,critical:true}],mitigation:0,flatReduction:0,threat:null,school:'physical'});
const scenario=({crit=.3,scale=1}={})=>({mode:'research',provenance:'synthetic arithmetic inputs, not game observations',classId:'rogue',level:60,seed:1,durationMs:30000,decisionIntervalMs:100,pools:{energy:{current:100,max:100}},units:[{id:'p',maxHealth:1000},{id:'boss',maxHealth:1e9}],playerId:'p',primaryId:'boss',targetIds:['boss'],allyIds:[],stats:{p:{}},
  classContext:{},geometry:{p:{boss:{distance:3,position:'behind'}}},nearbyTargets:{boss:[]},regeneration:[{id:'energy-ticks',resource:'energy',amount:20,durationMs:30000,intervalMs:2000,priority:20,tickAtExpiry:true}],
  autos:[{id:'mh',actorId:'p',source:'Main hand',intervalMs:2000,firstAtMs:1000,castPolicy:'continue',minRangeYards:0,maxRangeYards:5,effects:[dmg(30*scale,crit)]}],
  actions:[{abilityId:'rogue:sinister-strike',spellId:11294,rank:1,learnLevel:1,source:'synthetic',evidenceStatus:'synthetic',actorId:'p',kind:'instant',castMs:0,gcdMs:1000,cooldownMs:0,sharedCooldown:null,costs:[{resource:'energy',amount:40}],targets:['enemy'],minRangeYards:0,maxRangeYards:5,position:null,comboRequired:null,requiredContext:null,effects:[dmg(100*scale,crit)]}],
  rows:[{ability:'Sinister Strike',abilityId:'rogue:sinister-strike',target:'primary',conditions:[]}]});
const sources=[{name:'Sinister Strike',category:'ability'},{name:'Main hand',observed:'Auto Attack',category:'white'}];
// engine output relabelled as an observation: only for testing the plumbing, never presented as game data
const toLog=(sc,seed)=>{
  const r=createExplicitClassEncounter({...sc,seed}).run();
  const events=r.events.filter(e=>['damage','attack-result','resource-change'].includes(e.type)&&e.actorId==='p').map(e=>e.source==='Main hand'?{...e,source:'Auto Attack'}:e).map(e=>e.type==='damage'?{...e,overkill:0}:e);
  return {schema:'octosim-combat-log-v1',source:'synthetic fixture (engine output relabelled as an observation)',durationMs:r.durationMs,actorIds:['p'],targetIds:['boss'],events,rejected:[]};
};
const config=(logs,extra={})=>({schema:CONFIG_SCHEMA,scenario:scenario(),actorId:'p',targetId:'boss',durationMs:30000,iterations:60,seed:11,minimumSamples:5,tolerance:{absolute:0,relative:0},
  observed:{logs},assumptions:[{name:'outcome table',value:'synthetic 10% miss',reason:'no measured table yet'}],sources,characterStats:{measured:{attackPower:1200}},...extra});
const run=cfg=>buildValidationReport(cfg,{simulate:seed=>{const r=createExplicitClassEncounter({...cfg.scenario,durationMs:cfg.durationMs,seed}).run();return {events:r.events,durationMs:r.durationMs};},limitations:['example engine limitation'],plannerStats:{attackPower:1100}});

test('the report separates measured inputs, research assumptions and engine limitations, and claims no validation',()=>{
  const report=run(config([toLog(scenario(),901)]));
  assert.equal(report.schema,REPORT_SCHEMA);assert.equal(report.liveVerified,false);assert.match(report.claim,/No coefficient, rate or policy was changed/);
  assert.ok(report.parameters.measured.some(p=>p.name==='fight duration (ms)'&&p.value===30000));
  assert.ok(report.parameters.measured.some(p=>p.name==='character stat: attackPower'));
  assert.deepEqual(report.parameters.assumptions.map(a=>a.name),['outcome table']);
  assert.deepEqual(report.parameters.engineLimitations,['example engine limitation']);
  assert.ok(!report.parameters.assumptions.some(a=>/duration|attackPower/.test(a.name)),'measured values never appear as assumptions');
  assert.deepEqual(report.characterStatChecks,[{stat:'attackPower',measured:1200,planner:1100,difference:100}]);
});

test('every requested comparison is present: totals, white attacks, abilities, hit and crit distributions, resources, ability counts',()=>{
  const report=run(config([toLog(scenario(),901)])),groups=new Set(report.comparisons.map(c=>c.group));
  for(const g of ['totals','category damage','ability damage','ability count','hit distribution','crit distribution','outcome distribution','resource'])assert.ok(groups.has(g),g);
  const ids=report.comparisons.map(c=>c.id);
  for(const id of ['total damage','DPS','white damage (Main hand)','ability damage (Sinister Strike)','Sinister Strike damage','Main hand uses','energy gained','energy spent'])assert.ok(ids.includes(id),id+' in '+ids.join(' | '));
  assert.equal(report.summary.compared,report.comparisons.length);
  assert.equal(report.summary.consistent+report.summary.deviates+report.summary.insufficientSamples,report.summary.compared);
});

test('a fight drawn from a different model is reported as a deviation and the scenario is never altered',()=>{
  const cfg=config([toLog(scenario({crit:.6,scale:2}),901)]),before=JSON.stringify(cfg.scenario);
  const other=run(cfg);
  assert.ok(other.summary.deviates>0);
  for(const id of ['total damage','DPS','Sinister Strike damage','Sinister Strike crit rate (crits / landed)'])assert.ok(other.summary.deviations.includes(id),id+' deviates: '+other.summary.deviations.join(', '));
  assert.equal(JSON.stringify(cfg.scenario),before,'the scenario was not altered to fit the observation');
  const dps=other.comparisons.find(c=>c.id==='DPS');assert.ok(dps.difference>0&&dps.relativeDifference>.5,'the observed DPS is higher than simulated and the difference is reported');
});

test('a fight drawn from the same model has no deviation in the totals (one sample, so no claim beyond that)',()=>{
  const same=run(config([toLog(scenario(),901)]));
  for(const id of ['total damage','DPS','Sinister Strike crit rate (crits / landed)'])assert.ok(!same.summary.deviations.includes(id),id);
});

test('one observed fight is one sample: too few observations are insufficient, never a verdict',()=>{
  const report=run(config([toLog(scenario(),901)],{minimumSamples:100000}));
  const rates=report.comparisons.filter(x=>x.group.endsWith('distribution'));assert.ok(rates.length>0);
  for(const c of rates)assert.equal(c.verdict,'insufficient-samples');
});

test('unlisted sources are reported as unclassified rather than grouped or dropped',()=>{
  const report=run(config([toLog(scenario(),901)],{sources:[{name:'Sinister Strike',category:'ability'}]}));
  assert.ok(report.comparisons.some(c=>/unclassified:/.test(c.id)),'the white attack is unclassified: '+report.comparisons.map(c=>c.id).join(' | '));
  assert.ok(report.comparisons.every(c=>c.category!=='white'),'no white category without a classification');
});

test('observed ability usage and resource behaviour supplied by the capture override the log-derived values and say so',()=>{
  const log=toLog(scenario(),901);
  const report=run(config([log],{observed:{logs:[log],abilityUsage:{'Sinister Strike':12},resources:{energy:{gained:300,spent:480}}}}));
  const uses=report.comparisons.find(c=>c.id==='Sinister Strike uses'),energy=report.comparisons.find(c=>c.id==='energy spent');
  assert.equal(uses.observed,12);assert.equal(uses.usageSource,'capture ability usage');assert.equal(energy.observed,480);assert.equal(energy.source,'capture resource behaviour');
});

test('inputs are explicit: schema, duration, tolerance, samples, assumptions and source classes are all required',()=>{
  const base=config([toLog(scenario(),901)]);
  for(const bad of [{schema:'x'},{durationMs:undefined},{tolerance:undefined},{minimumSamples:0},{assumptions:undefined},{assumptions:[{name:'a',reason:''}]},{sources:undefined},{sources:[{name:'a',category:'bogus'}]},{iterations:5},{observed:{logs:[]}}])
    assert.throws(()=>run({...base,...bad}),/./,JSON.stringify(Object.keys(bad)));
  assert.throws(()=>run({...base,observed:{logs:[{...toLog(scenario(),901),schema:'other'}]}}),/normalized log schema/);
});

test('statistics helpers: percentile, interval and rate verdicts behave on exact inputs',()=>{
  const sim=Array.from({length:100},(_,i)=>i);
  assert.equal(compareValue({id:'x',observedValues:[50],simulatedValues:sim,tolerance:{absolute:0,relative:0}}).verdict,'consistent');
  assert.equal(compareValue({id:'x',observedValues:[500],simulatedValues:sim,tolerance:{absolute:0,relative:0}}).verdict,'deviates');
  assert.equal(compareValue({id:'x',observedValues:[500],simulatedValues:sim,tolerance:{absolute:1000,relative:0}}).verdict,'consistent','an explicit tolerance is honoured');
  assert.equal(compareValue({id:'x',observedValues:[1],simulatedValues:sim.slice(0,5),tolerance:{absolute:0,relative:0}}).verdict,'insufficient-samples');
  assert.equal(compareRate({id:'r',observedK:30,observedN:100,simulatedK:3000,simulatedN:10000,minimumSamples:10}).verdict,'consistent');
  assert.equal(compareRate({id:'r',observedK:60,observedN:100,simulatedK:3000,simulatedN:10000,minimumSamples:10}).verdict,'deviates');
  assert.equal(compareRate({id:'r',observedK:1,observedN:3,simulatedK:3000,simulatedN:10000,minimumSamples:10}).verdict,'insufficient-samples');
  const s=summariseFight([{type:'damage',actorId:'p',source:'A',raw:10,effective:8,overkill:2},{type:'resource-change',actorId:'p',resource:'energy',delta:-5},{type:'resource-change',actorId:'p',resource:'energy',delta:20},{type:'proc',actorId:'p',procId:'x'},{type:'damage',actorId:'other',source:'A',raw:99,effective:99,overkill:0}],{actorId:'p',durationMs:2000,side:'observed'});
  assert.equal(s.totalDamage,8);assert.equal(s.dps,4);assert.deepEqual(s.resources.energy,{gained:20,spent:5});assert.deepEqual(s.procs,{x:1});
});

test('markdown report lists measured parameters apart from assumptions and every comparison; the CLI writes both files',()=>{
  const report=run(config([toLog(scenario(),901)])),md=reportMarkdown(report);
  assert.ok(md.indexOf('## Measured parameters')<md.indexOf('## Research assumptions (not measured)')&&md.includes('## Comparisons'));
  assert.equal(md.split('\n').filter(l=>l.startsWith('| ')&&!l.startsWith('| Group')&&!l.startsWith('|---')).length,report.comparisons.length);
  const dir=mkdtempSync(join(tmpdir(),'octosim-validation-')),cfg=config([join(dir,'log.json')]);
  writeFileSync(join(dir,'log.json'),JSON.stringify(toLog(scenario(),901)));writeFileSync(join(dir,'config.json'),JSON.stringify(cfg));
  const r=spawnSync(process.execPath,['tools/sim/rogue-validation.mjs','--config',join(dir,'config.json'),'--out',join(dir,'report.json'),'--md',join(dir,'report.md')],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(readFileSync(join(dir,'report.json'),'utf8')).schema,REPORT_SCHEMA);assert.ok(readFileSync(join(dir,'report.md'),'utf8').includes('# Simulated versus observed'));
  const bad=spawnSync(process.execPath,['tools/sim/rogue-validation.mjs','--config',join(dir,'missing.json')],{encoding:'utf8'});assert.notEqual(bad.status,0);
});
