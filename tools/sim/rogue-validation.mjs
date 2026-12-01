// Usage: node tools/sim/rogue-validation.mjs --config validation.json --out report.json [--md report.md]
//
// Reproducible simulated-versus-observed comparison for a Rogue (works for any class the engine runs).
//
// Inputs (all explicit, schema octosim-validation-config-v1):
//   scenario | reference      the exported planner build as a runnable scenario: either an explicit class scenario (`scenario`, the
//                             createExplicitClassEncounter input) or a reference-adapter request (`reference`, the input of
//                             tools/sim/reference-scenario.mjs: build, encounter, rotation rows, policies).
//   durationMs, target        measured fight duration and target; both are written onto the simulated side.
//   observed.logs             one or more normalized combat logs (octosim-combat-log-v1, see tools/sim/combat-normalize.mjs).
//   observed.abilityUsage     optional {ability: count} from the capture (casts); otherwise counted from the log.
//   observed.resources        optional {resource: {gained, spent}}; otherwise summed from the log.
//   characterStats            measured character sheet values and the planner values to compare them with.
//   sources                   explicit classification of each ability source: {name, sim, observed, category}, category being
//                             ability | white | poison | other. Sources not listed are reported as unclassified, never grouped.
//   assumptions               research assumptions the run depends on, each {name, value, reason}. Kept apart from measured inputs.
//   tolerance / minimumSamples / iterations / seed
//
// What it never does: change a coefficient, rate or policy to make the numbers agree. A deviation is reported with the observed
// value, the simulated distribution and the difference. One observed fight is one sample; the verdict says so.
import {readFileSync,writeFileSync} from 'node:fs';
import {importNormalizedCombatLog} from '../../docs/sim/core/combat-log-verification.mjs';
import {iterationSeeds} from '../../docs/sim/core/combat-statistics.mjs';
import {createExplicitClassEncounter} from '../../docs/sim/core/combat-class-runtime.mjs';
import {wilson} from './combat-analyse.mjs';

export const CONFIG_SCHEMA='octosim-validation-config-v1',REPORT_SCHEMA='octosim-validation-report-v1';
const CATEGORIES=['ability','white','poison','other'];
const sum=a=>a.reduce((n,x)=>n+x,0);
const mean=a=>a.length?sum(a)/a.length:null;
const sd=a=>{if(a.length<2)return 0;const m=mean(a);return Math.sqrt(sum(a.map(x=>(x-m)**2))/(a.length-1));};
const quantile=(sorted,q)=>{if(!sorted.length)return null;const i=(sorted.length-1)*q,lo=Math.floor(i),hi=Math.ceil(i);return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);};
const bump=(o,k,v=1)=>{o[k]=(o[k]??0)+v;};

/** One fight (observed or simulated) reduced to comparable numbers. `events` use the normalized-log event shapes for both sides. */
export function summariseFight(events,{actorId,durationMs,side,nameOf=s=>s}){
  const bySource={},resources={},procs={};let total=0;
  const slot=name=>bySource[name]??={damageRaw:0,damageEffective:0,damageEvents:0,attempts:0,outcomes:{},landed:0,crits:0,casts:0};
  for(const e of events){
    if(e.type==='action-start'){slot(nameOf(e.ability)).casts++;continue;}
    if(e.actorId!==actorId)continue;
    if(e.type==='damage'){const s=slot(nameOf(e.source));s.damageRaw+=e.raw;s.damageEffective+=e.effective;s.damageEvents++;total+=e.effective;}
    else if(e.type==='attack-result'){const s=slot(nameOf(e.source));s.attempts++;bump(s.outcomes,e.outcome);if(e.landed)s.landed++;if(e.critical)s.crits++;}
    else if(e.type==='resource-change'){const r=resources[e.resource]??={gained:0,spent:0};if(e.delta>=0)r.gained+=e.delta;else r.spent+=-e.delta;}
    else if(e.type==='proc')bump(procs,e.procId);
  }
  return {side,durationMs,totalDamage:total,dps:total/(durationMs/1000),bySource,resources,procs};
}

const distribution=values=>{const s=[...values].sort((a,b)=>a-b);return {n:s.length,mean:mean(s),sd:sd(s),p2_5:quantile(s,.025),p97_5:quantile(s,.975),min:s[0]??null,max:s.at(-1)??null};};
const fractionAtOrBelow=(values,x)=>values.length?values.filter(v=>v<=x).length/values.length:null;

/** Observed single value (or the mean of several fights) against a simulated distribution. */
export function compareValue({id,observedValues,simulatedValues,tolerance,minimumFights=1}){
  const observed=mean(observedValues),sim=distribution(simulatedValues);
  const base={id,observed,observedFights:observedValues.length,simulated:sim,difference:observed-sim.mean,relativeDifference:sim.mean?(observed-sim.mean)/sim.mean:null,
    percentileInSimulation:fractionAtOrBelow(simulatedValues,observed)};
  if(observedValues.length<minimumFights||sim.n<20)return {...base,verdict:'insufficient-samples'};
  const within=observed>=sim.p2_5-1e-12&&observed<=sim.p97_5+1e-12;
  const absoluteOk=Math.abs(base.difference)<=tolerance.absolute;
  const relativeOk=sim.mean?Math.abs(base.difference)<=Math.abs(sim.mean)*tolerance.relative:false;
  return {...base,verdict:within||absoluteOk||relativeOk?'consistent':'deviates',basis:'observed inside the simulated 95% interval, or within the stated absolute/relative tolerance'};
}

/** Observed hit/crit counts (Wilson interval) against the simulated pooled rate. */
export function compareRate({id,observedK,observedN,simulatedK,simulatedN,minimumSamples}){
  if(!observedN||observedN<minimumSamples)return {id,observed:{k:observedK,n:observedN},simulated:{k:simulatedK,n:simulatedN,rate:simulatedN?simulatedK/simulatedN:null},verdict:'insufficient-samples'};
  const interval=wilson(observedK,observedN),rate=simulatedN?simulatedK/simulatedN:null;
  return {id,observed:{k:observedK,n:observedN,rate:interval.rate,lower:interval.lower,upper:interval.upper},simulated:{k:simulatedK,n:simulatedN,rate},difference:rate===null?null:interval.rate-rate,
    verdict:rate===null?'insufficient-samples':rate>=interval.lower&&rate<=interval.upper?'consistent':'deviates',basis:'simulated rate inside the observed 95% Wilson interval'};
}

function validateConfig(c){
  if(!c||c.schema!==CONFIG_SCHEMA)throw new Error('Explicit validation config schema required: '+CONFIG_SCHEMA);
  if(!c.scenario===!c.reference)throw new Error('Exactly one of scenario or reference is required');
  for(const k of ['actorId','targetId'])if(typeof c[k]!=='string'||!c[k])throw new Error('Explicit '+k+' required');
  if(!Number.isSafeInteger(c.durationMs)||c.durationMs<1)throw new Error('Explicit measured fight duration (ms) required');
  if(!Number.isSafeInteger(c.iterations)||c.iterations<20||!Number.isSafeInteger(c.seed))throw new Error('Explicit seed and at least 20 iterations required');
  if(!Number.isSafeInteger(c.minimumSamples)||c.minimumSamples<1)throw new Error('Explicit minimumSamples required');
  const t=c.tolerance;if(!t||!Number.isFinite(t.absolute)||t.absolute<0||!Number.isFinite(t.relative)||t.relative<0)throw new Error('Explicit tolerance {absolute, relative} required');
  if(!Array.isArray(c.observed?.logs)||!c.observed.logs.length)throw new Error('At least one normalized observed log required');
  if(!Array.isArray(c.assumptions))throw new Error('assumptions must be listed explicitly (an empty list means none)');
  for(const a of c.assumptions)if(!a||typeof a.name!=='string'||typeof a.reason!=='string'||!a.reason.trim())throw new Error('Every assumption needs a name and a reason');
  if(!Array.isArray(c.sources))throw new Error('Explicit source classification required');
  for(const s of c.sources)if(!s||typeof s.name!=='string'||!CATEGORIES.includes(s.category))throw new Error('Invalid source classification: '+JSON.stringify(s));
  return c;
}

/**
 * @param simulate (seed)=>{events,durationMs}   injectable so tests and other adapters can supply the simulated side
 */
export function buildValidationReport(config,{simulate,limitations=[],plannerStats=null}={}){
  validateConfig(config);
  if(typeof simulate!=='function')throw new Error('A simulate function is required');
  const logs=config.observed.logs.map(importNormalizedCombatLog);
  for(const log of logs)if(!log.actorIds.includes(config.actorId))throw new Error('Observed log does not contain actor '+config.actorId);
  const notes=[];
  for(const [i,log] of logs.entries())if(log.durationMs!==config.durationMs)notes.push(`observed log ${i} lasts ${log.durationMs} ms but the configured measured duration is ${config.durationMs} ms; DPS uses each side's own duration`);
  for(const [i,log] of logs.entries())if(!log.complete)notes.push(`observed log ${i} has ${log.rejected.length} rejected line(s): totals may be understated`);
  const classes=config.sources,simName=new Map(classes.map(s=>[s.sim??s.name,s.name])),obsName=new Map(classes.map(s=>[s.observed??s.name,s.name]));
  const observed=logs.map(log=>summariseFight(log.events,{actorId:config.actorId,durationMs:log.durationMs,side:'observed',nameOf:s=>obsName.get(s)??'unclassified:'+s}));
  const simulated=iterationSeeds(config.seed,config.iterations).map(seed=>{const r=simulate(seed);return summariseFight(r.events,{actorId:config.actorId,durationMs:r.durationMs,side:'simulated',nameOf:s=>simName.get(s)??'unclassified:'+s});});
  const tol=config.tolerance,min=config.minimumSamples;
  const comparisons=[];const add=c=>{comparisons.push(c);return c;};
  add({group:'totals',...compareValue({id:'total damage',observedValues:observed.map(f=>f.totalDamage),simulatedValues:simulated.map(f=>f.totalDamage),tolerance:tol})});
  add({group:'totals',...compareValue({id:'DPS',observedValues:observed.map(f=>f.dps),simulatedValues:simulated.map(f=>f.dps),tolerance:tol})});
  const names=[...new Set([...observed,...simulated].flatMap(f=>Object.keys(f.bySource)))].sort();
  const categoryOf=n=>classes.find(s=>s.name===n)?.category??'unclassified';
  for(const category of [...CATEGORIES,'unclassified']){
    const members=names.filter(n=>categoryOf(n)===category);if(!members.length)continue;
    const pick=(fights,key)=>fights.map(f=>sum(members.map(n=>f.bySource[n]?.[key]??0)));
    if(category!=='other')add({group:'category damage',...compareValue({id:`${category} damage (${members.join(', ')})`,observedValues:pick(observed,'damageEffective'),simulatedValues:pick(simulated,'damageEffective'),tolerance:tol})});
  }
  for(const n of names){
    const get=(fights,key)=>fights.map(f=>f.bySource[n]?.[key]??0);
    add({group:'ability damage',source:n,category:categoryOf(n),...compareValue({id:`${n} damage`,observedValues:get(observed,'damageEffective'),simulatedValues:get(simulated,'damageEffective'),tolerance:tol})});
    const observedUsage=config.observed.abilityUsage?.[n];
    add({group:'ability count',source:n,usageSource:observedUsage!==undefined?'capture ability usage':'attack results in the log',...compareValue({id:`${n} uses`,observedValues:observedUsage!==undefined?[observedUsage]:get(observed,'attempts'),simulatedValues:get(simulated,'attempts'),tolerance:tol})});
    const attempts=fights=>sum(fights.map(f=>f.bySource[n]?.attempts??0));
    if(attempts(observed)||attempts(simulated)){
      const k=(fights,key)=>sum(fights.map(f=>f.bySource[n]?.[key]??0));
      add({group:'hit distribution',source:n,...compareRate({id:`${n} hit rate (landed / attempts)`,observedK:k(observed,'landed'),observedN:attempts(observed),simulatedK:k(simulated,'landed'),simulatedN:attempts(simulated),minimumSamples:min})});
      add({group:'crit distribution',source:n,...compareRate({id:`${n} crit rate (crits / landed)`,observedK:k(observed,'crits'),observedN:k(observed,'landed'),simulatedK:k(simulated,'crits'),simulatedN:k(simulated,'landed'),minimumSamples:min})});
      const outcomes=[...new Set([...observed,...simulated].flatMap(f=>Object.keys(f.bySource[n]?.outcomes??{})))].sort();
      for(const o of outcomes)add({group:'outcome distribution',source:n,...compareRate({id:`${n} ${o} (share of attempts)`,observedK:sum(observed.map(f=>f.bySource[n]?.outcomes[o]??0)),observedN:attempts(observed),simulatedK:sum(simulated.map(f=>f.bySource[n]?.outcomes[o]??0)),simulatedN:attempts(simulated),minimumSamples:min})});
    }
  }
  const resources=[...new Set([...observed,...simulated].flatMap(f=>Object.keys(f.resources)))].sort();
  for(const r of resources)for(const key of ['gained','spent']){
    const observedFromCapture=config.observed.resources?.[r]?.[key];
    add({group:'resource',resource:r,flow:key,source:observedFromCapture!==undefined?'capture resource behaviour':'resource changes in the log',...compareValue({id:`${r} ${key}`,observedValues:observedFromCapture!==undefined?[observedFromCapture]:observed.map(f=>f.resources[r]?.[key]??0),simulatedValues:simulated.map(f=>f.resources[r]?.[key]??0),tolerance:tol})});
  }
  const procIds=[...new Set([...observed,...simulated].flatMap(f=>Object.keys(f.procs)))].sort();
  for(const p of procIds)add({group:'proc frequency',proc:p,...compareValue({id:`${p} procs per fight`,observedValues:observed.map(f=>f.procs[p]??0),simulatedValues:simulated.map(f=>f.procs[p]??0),tolerance:tol})});
  const verdicts=v=>comparisons.filter(c=>c.verdict===v).length;
  const stats=(config.characterStats?.measured&&plannerStats)?Object.entries(config.characterStats.measured).map(([k,v])=>({stat:k,measured:v,planner:plannerStats[k]??null,difference:plannerStats[k]===undefined?null:v-plannerStats[k]})):[];
  return {schema:REPORT_SCHEMA,liveVerified:false,
    claim:'Comparison only. No coefficient, rate or policy was changed to fit the observation, and a consistent verdict is not a validation of the engine.',
    inputs:{durationMs:config.durationMs,target:config.target??null,iterations:config.iterations,seed:config.seed,observedFights:logs.length,observedSources:[...new Set(logs.map(l=>l.source))]},
    parameters:{
      measured:[{name:'fight duration (ms)',value:config.durationMs},...(config.target?[{name:'target',value:config.target}]:[]),...Object.entries(config.characterStats?.measured??{}).map(([name,value])=>({name:'character stat: '+name,value})),
        ...(config.observed.resources?[{name:'observed resource behaviour',value:config.observed.resources}]:[]),...(config.observed.abilityUsage?[{name:'observed ability usage',value:config.observed.abilityUsage}]:[])],
      assumptions:config.assumptions.map(a=>({name:a.name,value:a.value??null,reason:a.reason})),
      engineLimitations:limitations},
    characterStatChecks:stats,notes,comparisons,
    summary:{compared:comparisons.length,consistent:verdicts('consistent'),deviates:verdicts('deviates'),insufficientSamples:verdicts('insufficient-samples'),
      deviations:comparisons.filter(c=>c.verdict==='deviates').map(c=>c.id)}};
}

export function reportMarkdown(report){
  const f=(x,d=2)=>x===null||x===undefined?'-':typeof x==='number'?Number(x.toFixed(d)).toString():String(x);
  const out=['# Simulated versus observed validation report','',report.claim,'',
    `Observed fights: ${report.inputs.observedFights}. Simulated iterations: ${report.inputs.iterations} (seed ${report.inputs.seed}). Compared ${report.summary.compared} metrics: ${report.summary.consistent} consistent, ${report.summary.deviates} deviate, ${report.summary.insufficientSamples} with insufficient samples.`,'',
    '## Measured parameters','',...report.parameters.measured.map(p=>`- ${p.name}: ${JSON.stringify(p.value)}`),'',
    '## Research assumptions (not measured)','',...(report.parameters.assumptions.length?report.parameters.assumptions.map(a=>`- ${a.name}${a.value===null?'':' = '+JSON.stringify(a.value)}: ${a.reason}`):['- none declared']),'',
    '## Engine limitations reported by the run','',...(report.parameters.engineLimitations.length?report.parameters.engineLimitations.map(l=>`- ${l}`):['- none reported']),'',
    ...(report.notes.length?['## Notes','',...report.notes.map(n=>`- ${n}`),'']:[]),
    '## Comparisons','','| Group | Metric | Observed | Simulated mean (95% interval) | Difference | Verdict |','|---|---|---|---|---|---|'];
  for(const c of report.comparisons){
    const observed=c.observed&&typeof c.observed==='object'?`${c.observed.k}/${c.observed.n}${c.observed.rate===undefined?'':' ('+f(c.observed.rate*100,1)+'%)'}`:f(c.observed);
    const sim=c.simulated&&c.simulated.mean!==undefined?`${f(c.simulated.mean)} (${f(c.simulated.p2_5)} to ${f(c.simulated.p97_5)})`:c.simulated?.rate===undefined||c.simulated.rate===null?'-':f(c.simulated.rate*100,1)+'%';
    out.push(`| ${c.group} | ${c.id} | ${observed} | ${sim} | ${f(c.difference)} | ${c.verdict} |`);
  }
  return out.join('\n')+'\n';
}

/** Builds the simulate function from a config (explicit scenario, or the reference adapter for an exported planner build). */
export async function simulatorFor(config){
  if(config.scenario)return {simulate:seed=>{const r=createExplicitClassEncounter({...config.scenario,durationMs:config.durationMs,seed}).run();return {events:r.events,durationMs:r.durationMs};},limitations:[]};
  const adapter=await import('../../docs/sim/core/combat-reference-adapter.mjs');
  const talents=JSON.parse(readFileSync(new URL('../../docs/sim/data/talents/'+config.reference.build.classId+'.json',import.meta.url),'utf8'));
  const {encounter={},...rest}=config.reference;
  const prepared=adapter.prepareReferenceScenario({...rest,talents,encounter:{...encounter,durationMs:config.durationMs,...(target?{target}:{})}});
  return {simulate:seed=>{const r=createExplicitClassEncounter({...prepared.scenario,seed}).run();return {events:r.events,durationMs:r.durationMs};},limitations:prepared.limitations,plannerStats:prepared.scenario.stats?.[config.actorId]??null};
}

if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].replace(/\\/g,'/').split('/').slice(-3).join('/'))){
  const args=process.argv.slice(2),get=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null;};
  try{
    if(!get('--config'))throw new Error('Usage: node tools/sim/rogue-validation.mjs --config validation.json --out report.json [--md report.md]');
    const config=JSON.parse(readFileSync(get('--config'),'utf8'));
    config.observed.logs=config.observed.logs.map(x=>typeof x==='string'?JSON.parse(readFileSync(x,'utf8')):x);
    const {simulate,limitations,plannerStats}=await simulatorFor(config);
    const report=buildValidationReport(config,{simulate,limitations,plannerStats});
    if(get('--out'))writeFileSync(get('--out'),JSON.stringify(report,null,1)+'\n');
    if(get('--md'))writeFileSync(get('--md'),reportMarkdown(report));
    console.log(JSON.stringify(report.summary));
  }catch(e){console.error('Validation rejected: '+e.message);process.exitCode=1;}
}
