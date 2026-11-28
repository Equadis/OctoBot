// Carnage, Ferocious Bite half: "Ferocious Bite has a X% chance per combo point spent to refresh your active Rake and Rip
// effects and to add an additional combo point." (the Swipe / Savage Bite healing half is compiled in combat-rank-compiler.mjs)
//
// The published text does not say how a refreshed bleed treats its tick phase. The engine already requires an explicit
// refresh policy for every re-applied periodic effect, so this mechanic takes the same explicit policy
// ('restart' or 'preserve-next-tick') as a scenario input with no default. No OctoWoW behaviour is assumed.
// A controlled in-game test for the real behaviour is listed in docs/sim/IN-GAME-TESTING.md.
import {REFERENCE_PRIORITIES as P} from './combat-timeline.mjs';
const POLICIES=['restart','preserve-next-tick'];
const BLEEDS=Object.freeze(['Rake','Rip']);

/** Resolves the plan from the build's rank and the published rank parameters. `chancePerPoint` is a probability per combo point. */
export function carnagePlan(build,talentData,policy){
  if(build.classId!=='druid')return null;
  const rank=Number(build.talents?.['283']??0);
  if(!Number.isInteger(rank)||rank<0)throw new Error('Invalid Carnage rank');
  if(!rank)return null;
  const talent=talentData?.talents?.find(t=>t.id===283);
  if(!talent)throw new Error('Carnage is not in the supplied talent data');
  if(rank>talent.maxRanks)throw new Error('Carnage rank exceeds the maximum');
  const percent=talent.rankParameters?.[1]?.[rank-1];
  if(!Number.isFinite(percent))throw new Error('Carnage has no published Ferocious Bite chance at this rank');
  if(!policy||!POLICIES.includes(policy.refreshPolicy))throw new Error('Explicit Carnage refresh policy (restart or preserve-next-tick) required: the published text does not state how a refreshed bleed keeps its tick phase');
  return {rank,chancePerPoint:percent/100,refreshPolicy:policy.refreshPolicy};
}

/** Periodic bleed effects the owner has on a target, by source name. Ids are JSON [actor,target,source,index,depth]. */
export function ownedBleeds(e,actor,target){
  const found=[];
  for(const effect of e.periodic.list()){
    let id;try{id=JSON.parse(effect.id);}catch{continue;}
    if(Array.isArray(id)&&id[0]===actor&&id[1]===target&&BLEEDS.includes(id[2]))found.push({...effect,source:id[2]});
  }
  return found;
}

/**
 * Called for every attack-result event. When the owner's Ferocious Bite lands after spending combo points, rolls once with
 * chance = chancePerPoint x points (capped at 1); on success refreshes the owner's Rake and Rip on that target to their full
 * duration under the explicit policy and adds one combo point on the target. Returns the refreshed bleed names or null.
 */
export function applyCarnage(e,actor,ev,plan){
  if(!plan||ev.actorId!==actor||ev.source!=='Ferocious Bite'||ev.landed!==true||ev.equipmentProc)return null;
  const points=ev.comboPointsBefore;
  if(!Number.isInteger(points)||points<1)return null;
  const chance=Math.min(1,plan.chancePerPoint*points);
  if(chance<1&&!(e.random()<chance))return null;
  const refreshed=[];
  for(const bleed of ownedBleeds(e,actor,ev.targetId)){
    const result=e.periodic.refreshDuration(bleed.id,bleed.expiresAt-bleed.appliedAt,plan.refreshPolicy);
    if(result)refreshed.push(bleed.source);
  }
  e.recordMechanic('proc',{actorId:actor,targetId:ev.targetId,source:'Carnage',procId:'carnage',refreshed:[...refreshed]});
  if(e.comboPoints){
    // Ferocious Bite spends its points while this event is still being processed; the extra point is added right after, at the same instant.
    e.timeline.schedule(e.timeline.now,P.decision,()=>{
      const after=e.comboPoints.gain(ev.targetId,1);
      e.recordMechanic('combo-change',{actorId:actor,source:'Carnage',targetId:ev.targetId,delta:1,points:after});
    });
  }
  return refreshed;
}
