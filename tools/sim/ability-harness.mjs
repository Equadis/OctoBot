// Ability description verification harness.
//
// For every talent that unlocks an active ability (no rank parameters, spell ids that match a reference rank of the engine) it
//   1. extracts every numeric claim of the published description (ability-claims.mjs),
//   2. compares each claim with the structured evidence record the engine holds for that ability,
//   3. gives every claim a scope (dps, utility, deferred-role) so secondary effects are visible, not silently dropped,
//   4. runs the engine mechanism with an executor (ability-executors.mjs) and compares what the engine did with the claims,
//   5. reports the policy the engine still needs for the ability (the verbatim error of the compiler), so blockers are individual.
//
// A talent's ability is `engine-confirmed` only when every DPS-scope claim is confirmed by an executor check, the evidence record
// never disagrees with the description, and nothing in the description is unclassified. Everything else keeps its blockers listed.
// Nothing here invents a coefficient or a mechanic; a claim the harness cannot check stays unchecked and says why.
import {readFileSync} from 'node:fs';
import {referenceRanks} from '../../docs/sim/core/combat-reference-ranks.mjs';
import {ledgerFor,extractClaims} from './ability-claims.mjs';
import {EXECUTORS} from './ability-executors.mjs';
import {compile} from './combat-verification.mjs';

const CLASSES=['warrior','paladin','hunter','rogue','priest','shaman','mage','warlock','druid'];
const talentData=Object.fromEntries(CLASSES.map(c=>[c,JSON.parse(readFileSync(new URL(`../../docs/sim/data/talents/${c}.json`,import.meta.url),'utf8'))]));

// Scope of a claim from the sentence it sits in. Utility: crowd control and movement. Deferred role: healing others, mitigation, threat.
const UTILITY=/\b(dispel|disorient|disarm|immobili[sz]|knock(?:s|ed)? down|silence|stun|slow|daze|dazing|dismount|mounted|root)/i;
const DEFERRED=/\b(parry|threat|absorbing|heal(?:ing|ed)? (?:all )?party|party members? (?:to be )?healed|healing all party|reduced threat|armour|resist chance)/i;
// The clause a claim sits in: the sentence, cut at " and " and at commas, so "damage to enemies and healing the party" is two clauses.
function sentenceAround(text,index){
  let start=Math.max(text.lastIndexOf('. ',index-1)+1,0);
  let end=text.indexOf('. ',index);if(end<0)end=text.length;
  const sentence=text.slice(start,end+1);const offset=index-start;
  let from=0;const cuts=[...sentence.matchAll(/, | and /g)].map(m=>m.index);
  let to=sentence.length;
  for(const cut of cuts){if(cut<offset)from=cut;else{to=cut;break;}}
  return sentence.slice(from,to);
}
export function claimScope(text,claim){
  const sentence=sentenceAround(text,claim.index);
  if(UTILITY.test(sentence))return 'utility';
  if(DEFERRED.test(sentence))return 'deferred-role';
  return 'dps';
}

function link(classId,talent){
  const ranks=referenceRanks(classId).filter(r=>talent.spellIds.includes(r.spellId));
  return ranks.length?ranks.at(-1):null;
}

/** Talents the harness applies to: ability-type (no rank parameters) and linked to an engine reference rank. */
export function eligibleTalents(){
  const out=[];
  for(const classId of CLASSES)for(const talent of talentData[classId].talents){
    if((talent.rankParameters||[]).length)continue;
    const rank=link(classId,talent);if(rank)out.push({classId,talent,rank});
  }
  return out;
}

function makeContext(claims){
  const of=(kind,nth)=>claims.filter(c=>c.kind===kind)[nth]??null;
  return {number:(kind,nth)=>of(kind,nth)?.numbers[0]??null,numbers:(kind,nth)=>of(kind,nth)?.numbers??null};
}
const same=(a,b)=>Array.isArray(a)?Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<1e-9):typeof a==='number'&&typeof b==='number'&&Math.abs(a-b)<1e-9;

/** compile the ability with no policy; the thrown message is the policy the engine still needs (a blocker, verbatim) */
function policyBlocker(classId,talent,rank){
  try{compile(classId,rank,{[talent.id]:talent.maxRanks},{},{});return null;}catch(error){return String(error.message).slice(0,200);}
}

export function ledgerOf({classId,talent,rank}){
  const description=talent.descriptions.at(-1).replace(/\s+/g,' ');
  const base=ledgerFor(description,rank);
  const claims=base.claims.map(c=>({...c,scope:claimScope(description,c)}));
  const executor=EXECUTORS[rank.abilityId]??null;
  let checks=[],observations={},inputs=[],executionError=null;
  if(executor){
    try{
      const ctx=makeContext(claims),result=executor.run(ctx);
      inputs=executor.inputs;observations=result.observations??{};
      checks=result.checks.map(check=>{
        const idx=claims.filter(c=>c.kind===check.claim.kind);
        const claim=idx[check.claim.nth]??null;
        return {claimKind:check.claim.kind,claimNth:check.claim.nth,claimText:claim?.text??null,label:check.label,expected:check.expected,actual:check.actual,pass:claim!==null&&same(check.expected,check.actual),mode:executor.mode};
      });
    }catch(error){executionError=String(error.message).slice(0,200);}
  }
  // attach the confirmation to claims
  const confirmedKeys=new Set(checks.filter(c=>c.pass).map(c=>`${c.claimKind}#${c.claimNth}`));
  const perKind={};
  const claimed=claims.map(c=>{const nth=perKind[c.kind]=(perKind[c.kind]??-1)+1;return {...c,nth,engineConfirmed:confirmedKeys.has(`${c.kind}#${nth}`)};});
  const dps=claimed.filter(c=>c.scope==='dps'),open=dps.filter(c=>!c.engineConfirmed);
  const failing=checks.filter(c=>!c.pass);
  const blockers=[];
  if(!executor)blockers.push('no engine executor for this ability yet');
  if(executionError)blockers.push('executor failed: '+executionError);
  for(const c of failing)blockers.push(`check failed: ${c.label} (description ${JSON.stringify(c.expected)}, engine ${JSON.stringify(c.actual)})`);
  for(const c of claimed.filter(x=>x.status==='differs'))blockers.push(`evidence record disagrees with the description: ${c.text} (record: ${JSON.stringify(c.evidence)})`);
  for(const c of claimed.filter(x=>x.status==='unclassified'))blockers.push(`number the extractor cannot place: ${c.text}`);
  for(const c of open.filter(x=>x.status!=='differs'&&x.status!=='unclassified'))blockers.push(`no engine check for DPS claim: ${c.text}${c.status==='unsourced'?' (also absent from the structured evidence)':''}`);
  const status=executor&&!executionError&&!failing.length&&!open.length&&!claimed.some(c=>c.status==='differs'||c.status==='unclassified')&&dps.length>0?'engine-confirmed':executor&&checks.length?'partly-confirmed':base.summary.differs?'evidence-conflict':'ledger-only';
  return {classId,talentId:talent.id,name:talent.name,abilityId:rank.abilityId,rankSpellId:rank.spellId,description,
    evidenceSummary:base.summary,claims:claimed,checks,inputs,observations,
    scopeCounts:{dps:dps.length,utility:claimed.filter(c=>c.scope==='utility').length,deferredRole:claimed.filter(c=>c.scope==='deferred-role').length},
    policyNeeded:policyBlocker(classId,talent,rank),blockers,status};
}

export function buildAbilityLedgers(){return eligibleTalents().map(ledgerOf);}

export function summariseLedgers(ledgers){
  const by=k=>ledgers.filter(l=>l.status===k).length;
  const claims=ledgers.flatMap(l=>l.claims);
  return {abilities:ledgers.length,engineConfirmed:by('engine-confirmed'),partlyConfirmed:by('partly-confirmed'),evidenceConflict:by('evidence-conflict'),ledgerOnly:by('ledger-only'),
    claims:claims.length,claimsByScope:{dps:claims.filter(c=>c.scope==='dps').length,utility:claims.filter(c=>c.scope==='utility').length,deferredRole:claims.filter(c=>c.scope==='deferred-role').length},
    claimsByEvidence:Object.fromEntries(['agrees','agrees-weak','differs','unsourced','unclassified'].map(s=>[s,claims.filter(c=>c.status===s).length])),
    claimsEngineConfirmed:claims.filter(c=>c.engineConfirmed).length};
}

/** Talent keys (`classId:talentId`) whose ability the harness confirmed in the engine. */
export function harnessVerified(ledgers=buildAbilityLedgers()){
  return new Map(ledgers.filter(l=>l.status==='engine-confirmed').map(l=>[`${l.classId}:${l.talentId}`,l]));
}
export {extractClaims};
