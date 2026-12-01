// Reusable Druid Cat and Bear shapeshift model (Furor, Natural Shapeshifter, resource retention, form-gated mechanics).
//
// Scope, stated plainly:
//  - A shapeshift is a scripted scenario event (`sc.formChanges`) or the fixed-Cat Powershift action. Rotation-driven
//    shifting needs new rotation-registry abilities and compiling each ability under its own form; that is not built.
//  - Nothing about OctoWoW resource retention, shift timing or the form mana cost is assumed. The mana cost fraction, whether
//    each resource is kept or reset on a shift, and the combo point rule are EXPLICIT inputs with no default.
//  - Furor and Natural Shapeshifter numbers are the published ones (tests/sim/talent-hook-verification.test.mjs and
//    tests/sim/combat-shapeshift.test.mjs compare them with the rank data and descriptions).
import {REFERENCE_PRIORITIES as P} from './combat-timeline.mjs';

export const SHIFT_FORMS=Object.freeze(['Cat','Bear']);
// Published Furor: "100% chance to gain 10 Rage when you shapeshift into Bear and Dire Bear Form or 40 Energy when you shapeshift into Cat Form".
export const FUROR_RAGE=10,FUROR_ENERGY=40;
export const furorChance=rank=>{if(!Number.isInteger(rank)||rank<0||rank>5)throw new Error('Invalid Furor rank');return rank*.2;};
// Published Natural Shapeshifter: shapeshifting mana cost reduced by 10, 20, 30 percent.
export const naturalShapeshifterFactor=rank=>{if(!Number.isInteger(rank)||rank<0||rank>3)throw new Error('Invalid Natural Shapeshifter rank');return 1-.1*rank;};

/**
 * Furor gain on entering a form. Rage on Bear, Energy on Cat. The roll is skipped when the chance is certain (rank 5),
 * which keeps the seeded random stream identical to the earlier Powershift implementation.
 * Overflow above the pool maximum is reported, never kept.
 */
export function furorGain(e,actor,toForm,furorRank,source='Furor'){
  if(!furorRank)return null;
  const resource=toForm==='Bear'?'rage':toForm==='Cat'?'energy':null;if(!resource)return null;
  const chance=furorChance(furorRank);
  if(chance<1&&!(e.random()<chance))return null;
  if(!Object.hasOwn(e.resources.snapshot(),resource))throw new Error(`Furor needs a ${resource} pool in the scenario`);
  const delta=resource==='rage'?FUROR_RAGE:FUROR_ENERGY,result=e.resources.change([{resource,delta}]);
  if(!result.ok)throw new Error('Furor resource gain failed');
  e.recordMechanic('resource-change',{actorId:actor,source,resource,delta,overflow:result.overflow?.[resource]??0});
  return {resource,delta};
}

const RETENTION=['preserve','reset'];
export function validateShapeshift(m){
  if(!m||!SHIFT_FORMS.includes(m.toForm))throw new Error('Explicit shapeshift target form (Cat or Bear) required');
  if(!Number.isFinite(m.baseMana)||m.baseMana<=0)throw new Error('Explicit shapeshift base mana required');
  if(!Number.isFinite(m.costFraction)||m.costFraction<0||m.costFraction>1)throw new Error('Explicit shapeshift mana cost fraction required (no OctoWoW value is assumed)');
  if(!Number.isInteger(m.furorRank)||m.furorRank<0||m.furorRank>5||!Number.isInteger(m.shapeshifterRank)||m.shapeshifterRank<0||m.shapeshifterRank>3)throw new Error('Explicit Furor and Natural Shapeshifter ranks required');
  if(!m.resourcePolicy||!RETENTION.includes(m.resourcePolicy.energy)||!RETENTION.includes(m.resourcePolicy.rage))throw new Error('Explicit energy and rage retention policy (preserve or reset) required on a shapeshift; none is assumed');
  if(!['preserve','clear'].includes(m.comboPolicy))throw new Error('Explicit combo point policy (preserve or clear) required on a shapeshift');
  return m;
}
export const shapeshiftMana=m=>m.baseMana*m.costFraction*naturalShapeshifterFactor(m.shapeshifterRank);

/**
 * Applies one scripted shapeshift: pays mana, sets the form, applies the explicit retention policy, then Furor.
 * Returns {ok:false,reason} when the form is unchanged or mana is short (nothing else happens).
 */
export function applyShapeshift(e,actor,classState,m){
  validateShapeshift(m);
  const from=classState.form;
  if(from===m.toForm){e.recordMechanic('action-ineligible',{actorId:actor,source:'Shapeshift',reason:'Already in '+m.toForm+' Form'});return {ok:false,reason:'same form'};}
  const cost=shapeshiftMana(m),paid=e.resources.change([{resource:'mana',delta:-cost}]);
  if(!paid.ok){e.recordMechanic('action-ineligible',{actorId:actor,source:'Shapeshift',reason:'Not enough mana'});return {ok:false,reason:'mana'};}
  e.recordMechanic('resource-change',{actorId:actor,source:'Shapeshift',resource:'mana',delta:-cost,overflow:0});
  for(const resource of ['energy','rage']){
    if(m.resourcePolicy[resource]!=='reset'||!Object.hasOwn(e.resources.snapshot(),resource))continue;
    const current=e.resources.snapshot()[resource].current;
    if(current>0){const drained=e.resources.change([{resource,delta:-current}]);if(!drained.ok)throw new Error('Shapeshift resource reset failed');e.recordMechanic('resource-change',{actorId:actor,source:'Shapeshift (reset)',resource,delta:-current,overflow:0});}
  }
  if(m.comboPolicy==='clear'&&e.comboPoints){const s=e.comboPoints.snapshot();if(s.targetId&&s.points>0){e.comboPoints.spend(s.targetId,'all');e.recordMechanic('combo-change',{actorId:actor,source:'Shapeshift',targetId:s.targetId,delta:-s.points,points:0});}}
  classState.form=m.toForm;
  e.recordMechanic('class-state-change',{actorId:actor,source:'Shapeshift',state:'form',before:from,after:m.toForm});
  furorGain(e,actor,m.toForm,m.furorRank);
  return {ok:true,from,to:m.toForm,cost};
}

/** Schedules every scripted form change of a scenario. Called once while the encounter is built. */
export function scheduleFormChanges(e,actor,classState,changes,durationMs){
  const seen=new Set();
  for(const c of changes??[]){
    if(!Number.isSafeInteger(c.atMs)||c.atMs<0||c.atMs>durationMs)throw new Error('Form change outside the encounter');
    if(seen.has(c.atMs))throw new Error('Two form changes at the same time');seen.add(c.atMs);
    validateShapeshift(c.model);
    e.timeline.schedule(c.atMs,P.cast,()=>{if(e.unit(actor).alive)applyShapeshift(e,actor,classState,c.model);});
  }
}

/**
 * Rotation-driven shifting. These two abilities are runtime actions (not registry abilities): a rotation row names one, the
 * existing priority system and its conditions (formIs, energy, rage, manaPercent, comboPoints, ...) decide when it fires, and
 * applyShapeshift does the rest. The action must carry the whole explicit shapeshift model (mana, cost fraction, retention and
 * combo policy, ranks) and an explicit GCD length (0 means the shift is off the global cooldown; nothing is assumed).
 */
export const SHIFT_ABILITIES=Object.freeze({
  'druid:shift-to-cat':Object.freeze({id:'druid:shift-to-cat',name:'Shift to Cat Form',toForm:'Cat'}),
  'druid:shift-to-bear':Object.freeze({id:'druid:shift-to-bear',name:'Shift to Bear Form',toForm:'Bear'})
});
export function validateShiftAction(a,playerId){
  const def=SHIFT_ABILITIES[a.abilityId];
  if(!def)throw new Error('Not a shift ability: '+a.abilityId);
  if(a.rank!==null||a.spellId!==null||a.actorId!==playerId||a.kind!=='instant'||a.castMs!==0||a.cooldownMs!==0||a.targets?.length!==1||a.targets[0]!=='self'||a.effects?.length!==0||a.costs?.length!==0)throw new Error('Invalid rotation shift action: rankless instant self action with no effects, no listed costs and no cooldown required');
  if(!Number.isSafeInteger(a.gcdMs)||a.gcdMs<0)throw new Error('Explicit global cooldown (0 or more ms) required on a shift action; none is assumed');
  if(!a.shapeshiftModel||a.shapeshiftModel.toForm!==def.toForm)throw new Error('Shift action needs a shapeshiftModel with toForm '+def.toForm);
  return validateShapeshift(a.shapeshiftModel);
}
