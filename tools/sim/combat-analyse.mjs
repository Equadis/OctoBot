// Measurements from a normalized capture, split by the labels typed with /octocombat mark, plus a comparison helper.
// It reports what was observed with its sample count and a 95% interval. It never decides that the simulator is right
// or wrong on its own: compareExpectation only says whether an expected rate is consistent with the observed counts.
import {summarizeSamples} from '../../docs/sim/core/combat-statistics.mjs';

/** Wilson score interval for k successes in n trials. */
export function wilson(k,n,z=1.959964){
  if(!Number.isInteger(n)||n<1||!Number.isInteger(k)||k<0||k>n)throw new Error('Invalid counts');
  const p=k/n,z2=z*z,denominator=1+z2/n,centre=(p+z2/(2*n))/denominator,half=z*Math.sqrt(p*(1-p)/n+z2/(4*n*n))/denominator;
  return {rate:p,lower:Math.max(0,centre-half),upper:Math.min(1,centre+half),n,k};
}
const stats=values=>values.length?summarizeSamples(values):null;
const intervals=times=>times.slice(1).map((t,i)=>t-times[i]);
const count=(list,key)=>list.reduce((o,x)=>{const k=key(x);o[k]=(o[k]||0)+1;return o;},{});

export function segmentsOf(log,meta){
  const marks=[...meta.marks].sort((a,b)=>a.ms-b.ms);
  if(!marks.length)return [{label:'all',startMs:0,endMs:log.durationMs+1}];
  return marks.map((m,i)=>({label:m.label,startMs:m.ms,endMs:i+1<marks.length?marks[i+1].ms:log.durationMs+1}));
}

function analyseSegment(log,meta,segment){
  const inside=t=>t>=segment.startMs&&t<segment.endMs;
  const events=log.events.filter(e=>inside(e.time)),samples=meta.samples.filter(s=>inside(s.ms));
  const mine=events.filter(e=>e.actorId==='player'),incoming=events.filter(e=>e.targetId==='player'&&e.actorId!=='player');
  const attackTable=side=>{
    const out={};
    for(const source of [...new Set(side.filter(e=>e.type==='attack-result').map(e=>e.source))].sort()){
      const rows=side.filter(e=>e.type==='attack-result'&&e.source===source),n=rows.length,by=count(rows,e=>e.outcome);
      out[source]={attempts:n,outcomes:Object.fromEntries(Object.entries(by).map(([k,v])=>[k,wilson(v,n)])),
        crit:wilson(rows.filter(e=>e.critical).length,n),landed:wilson(rows.filter(e=>e.landed).length,n)};
    }
    return out;
  };
  const damageBySource={};
  for(const source of [...new Set(mine.filter(e=>e.type==='damage').map(e=>e.source))].sort()){
    const rows=mine.filter(e=>e.type==='damage'&&e.source===source);
    damageBySource[source]={periodic:rows.some(e=>e.periodic),total:rows.reduce((n,e)=>n+e.effective,0),
      normal:stats(rows.filter(e=>!e.critical).map(e=>e.effective)),critical:stats(rows.filter(e=>e.critical).map(e=>e.effective)),
      resisted:rows.reduce((n,e)=>n+e.mitigation.resisted,0),absorbed:rows.reduce((n,e)=>n+e.mitigation.absorbed,0),blocked:rows.reduce((n,e)=>n+e.mitigation.blocked,0)};
  }
  // swing and tick timing
  const swingTimes=mine.filter(e=>e.type==='attack-result'&&e.source==='Auto Attack').map(e=>e.time);
  const timing={autoAttackIntervalsMs:swingTimes.length>1?stats(intervals(swingTimes)):null};
  for(const source of Object.keys(damageBySource).filter(s=>damageBySource[s].periodic)){
    timing[source+' tick intervals ms']=stats(intervals(mine.filter(e=>e.type==='damage'&&e.source===source).map(e=>e.time)));
  }
  // auras: stacks gained, and duration from the first gain to the next fade
  const auras={};
  for(const name of [...new Set(events.filter(e=>e.type==='proc').map(e=>e.source))].sort()){
    const rows=events.filter(e=>e.type==='proc'&&e.source===name),gains=rows.filter(e=>e.procId.startsWith('aura-gain:')),fades=rows.filter(e=>e.procId.startsWith('aura-fade:'));
    const durations=[];let open=null;for(const r of rows){if(r.procId.startsWith('aura-gain:')&&open===null)open=r.time;else if(r.procId.startsWith('aura-fade:')&&open!==null){durations.push(r.time-open);open=null;}}
    auras[name]={gains:gains.length,fades:fades.length,maxStacks:Math.max(0,...gains.map(g=>g.stacks??1)),durationsMs:durations,duration:durations.length?stats(durations):null};
  }
  // power gained from named sources (e.g. Vigor, Furor)
  const power={};
  for(const key of [...new Set(events.filter(e=>e.type==='resource-change').map(e=>e.resource+':'+e.source))].sort()){
    const rows=events.filter(e=>e.type==='resource-change'&&e.resource+':'+e.source===key);
    power[key]={count:rows.length,amount:stats(rows.map(e=>e.delta))};
  }
  // resource samples: size of every increase between consecutive samples, and time between increases
  const series={};
  for(const type of [...new Set(samples.map(s=>s.powerType))].sort()){
    const rows=samples.filter(s=>s.powerType===type),increases=[],times=[];
    rows.forEach((s,i)=>{if(i&&s.power>rows[i-1].power){increases.push(s.power-rows[i-1].power);times.push(s.ms);}});
    series[type]={samples:rows.length,increaseSizes:count(increases,x=>x),increaseIntervalsMs:times.length>1?stats(intervals(times)):null,
      maxPower:Math.max(...rows.map(s=>s.power)),maxComboPoints:Math.max(...rows.map(s=>s.comboPoints))};
  }
  // Observed normal white hits against the weapon damage the client displayed in the most recent snapshot before this segment.
  // The ratio equals 1 minus the physical mitigation only if the displayed range is the unmitigated main hand range; the comparison is left to the reader.
  const snapshot=[...meta.snapshots].filter(x=>x.ms<=segment.startMs).pop()??meta.snapshots[0]??null;
  const normalWhite=mine.filter(e=>e.type==='damage'&&e.source==='Auto Attack'&&!e.critical&&!e.periodic),displayed=snapshot&&Number.isFinite(snapshot.damage?.[0])&&Number.isFinite(snapshot.damage?.[1])?(snapshot.damage[0]+snapshot.damage[1])/2:null;
  const derived={whiteHitMeanOverDisplayedAverage:normalWhite.length&&displayed?{n:normalWhite.length,observedMean:normalWhite.reduce((n,e)=>n+e.effective,0)/normalWhite.length,displayedAverage:displayed,ratio:normalWhite.reduce((n,e)=>n+e.effective,0)/normalWhite.length/displayed}:null};
  const damageTotal=Object.values(damageBySource).reduce((n,x)=>n+x.total,0),seconds=(Math.min(segment.endMs,log.durationMs)-segment.startMs)/1000;
  return {label:segment.label,startMs:segment.startMs,endMs:Math.min(segment.endMs,log.durationMs),seconds,
    outgoing:attackTable(mine),incoming:attackTable(incoming),damageBySource,observedDps:seconds>0?damageTotal/seconds:null,timing,auras,powerGains:power,resourceSamples:series,
    derived,eventCount:events.length};
}

/** @returns {object} octosim-capture-analysis-v1 */
export function analyseCapture({log,meta,captureComplete=false,nameMap=null}){
  return {schema:'octosim-capture-analysis-v1',source:log.source,context:meta.context,snapshots:meta.snapshots,
    complete:log.rejected.length===0&&captureComplete,rejectedLines:log.rejected.length,deaths:meta.deaths.length,
    segments:segmentsOf(log,meta).map(s=>analyseSegment(log,meta,s)),
    limitations:['Amounts are damage after resist, absorb and block as the client prints them; nothing is inferred about the unmitigated value.',
      'Auto Attack intervals mix main hand and off hand when dual wielding.',
      'The combat text patterns are the standard English 1.12 ones and have not yet been checked against an OctoWoW capture; unrecognised lines are listed, never counted as zero.']};
}

/**
 * expectation: {segment, side:'outgoing'|'incoming', source, outcome, expectedRate, minimumSamples}
 * Only says whether the expected rate lies inside the 95% interval of the observed rate.
 */
export function compareExpectation(analysis,expectation){
  const {segment,side='outgoing',source,outcome,expectedRate,minimumSamples=300}=expectation;
  if(!(expectedRate>=0&&expectedRate<=1))throw new Error('expectedRate must be a probability');
  const seg=analysis.segments.find(s=>s.label===segment);
  if(!seg)return {...expectation,status:'segment-not-found'};
  const table=seg[side][source];if(!table)return {...expectation,status:'no-observations'};
  const cell=outcome==='crit'?table.crit:outcome==='landed'?table.landed:table.outcomes[outcome]??wilson(0,table.attempts);
  if(table.attempts<minimumSamples)return {...expectation,status:'insufficient-samples',attempts:table.attempts,observed:cell};
  const consistent=expectedRate>=cell.lower&&expectedRate<=cell.upper;
  return {...expectation,status:consistent?'consistent':'discrepancy',attempts:table.attempts,observed:cell,live:true,note:'consistent only means the expected rate is inside the 95% interval; it is not a proof of the formula'};
}
