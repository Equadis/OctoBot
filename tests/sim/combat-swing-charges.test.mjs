import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newBuild} from '../../docs/sim/core/builds.mjs';
import {SWING_CHARGE_SPECS,TRIGGER_EVENTS,talentTriggerPlan,applyTalentTriggers} from '../../docs/sim/core/combat-talent-triggers.mjs';
import {CombatTimeline} from '../../docs/sim/core/combat-timeline.mjs';
import {CombatAuras} from '../../docs/sim/core/combat-auras.mjs';

const data=c=>JSON.parse(readFileSync(new URL(`../../docs/sim/data/talents/${c}.json`,import.meta.url)));
const rig=()=>{const timeline=new CombatTimeline(),auras=new CombatAuras(timeline);return {timeline,auras,e:{auras,random:()=>0}};};
const crit={actorId:'p',targetId:'boss',landed:true,critical:true,school:'physical',hand:'mainhand'};
const swing=(extra={})=>({actorId:'p',targetId:'boss',landed:true,critical:false,school:'physical',hand:'mainhand',white:true,...extra});
const stacks=auras=>auras.active('p','buff').find(a=>a.id==='talent:flurry-charges')?.stacks??0;

test('every swing-charge spec matches the published description at every rank and the swing count is read from it',()=>{
  for(const spec of SWING_CHARGE_SPECS){
    const t=data(spec.classId).talents.find(x=>x.id===spec.talentId);
    for(let rank=1;rank<=t.maxRanks;rank++){
      const m=t.descriptions[rank-1].match(spec.description);assert.ok(m,`${t.name} rank ${rank}: ${t.descriptions[rank-1]}`);
      assert.equal(Number(m[1]),3);
      assert.equal(Number(t.descriptions[rank-1].match(/by (\d+)%/)[1]),t.rankParameters[0][rank-1],'description percent equals rankParameters');
    }
  }
});

test('Talent 107 Flurry: a melee crit grants the published haste for 3 swings, one swing consumed each, at every rank',()=>{
  const d=data('warrior'),t=d.talents.find(x=>x.id===107);
  for(let rank=1;rank<=t.maxRanks;rank++){
    const b=newBuild('warrior');b.talents={107:rank};
    const plan=talentTriggerPlan(b,d,undefined,{chargeExpiryMs:60000});
    assert.equal(plan.length,1);assert.equal(plan[0].swingCharges.charges,3);assert.equal(plan[0].swingCharges.value,t.rankParameters[0][rank-1]);
    const {auras,e}=rig();
    assert.equal(auras.stat('p','meleeHasteFactor',1),1);
    assert.equal(applyTalentTriggers(e,'p',crit,plan).length,1);
    assert.equal(stacks(auras),3);
    assert.ok(Math.abs(auras.stat('p','meleeHasteFactor',1)-(1+t.rankParameters[0][rank-1]/100))<1e-9,'haste factor equals 1 + percent');
    applyTalentTriggers(e,'p',swing(),plan);assert.equal(stacks(auras),2);
    applyTalentTriggers(e,'p',swing({hand:'offhand',landed:false,outcome:'miss'}),plan);assert.equal(stacks(auras),1,'a miss still spends a swing');
    applyTalentTriggers(e,'p',swing(),plan);assert.equal(stacks(auras),0);
    assert.equal(auras.stat('p','meleeHasteFactor',1),1,'no haste after the third swing');
  }
});

test('Flurry: the swing that crits does not consume its own grant, abilities and equipment procs do not consume, a refresh resets to 3',()=>{
  const d=data('warrior'),b=newBuild('warrior');b.talents={107:5};
  const plan=talentTriggerPlan(b,d,undefined,{chargeExpiryMs:60000}),{auras,e}=rig();
  applyTalentTriggers(e,'p',{...crit,white:true},plan);assert.equal(stacks(auras),3,'the crit swing grants 3 and consumes none');
  applyTalentTriggers(e,'p',{...swing(),white:undefined},plan);assert.equal(stacks(auras),3,'an ability hit is not a swing');
  applyTalentTriggers(e,'p',swing({equipmentProc:true}),plan);assert.equal(stacks(auras),3);
  applyTalentTriggers(e,'p',swing({actorId:'pet'}),plan);assert.equal(stacks(auras),3,'only the owner swings count');
  applyTalentTriggers(e,'p',swing(),plan);assert.equal(stacks(auras),2);
  applyTalentTriggers(e,'p',{...crit,white:true},plan);assert.equal(stacks(auras),3,'a second crit consumes one then refreshes to 3');
  assert.equal(TRIGGER_EVENTS['owner-white-swing']('p',swing({hand:'ranged'})),false,'ranged shots are not melee swings');
});

test('Flurry has no stated expiry: without an explicit chargeExpiryMs the talent is reported as not modelled, never defaulted',()=>{
  const d=data('warrior'),b=newBuild('warrior');b.talents={107:3};
  const plan=talentTriggerPlan(b,d);
  assert.equal(plan.length,0);assert.equal(plan.skipped.length,1);assert.match(plan.skipped[0].reason,/chargeExpiryMs/);
  assert.equal(talentTriggerPlan(newBuild('warrior'),d).skipped.length,0,'an unselected talent is not reported');
  assert.equal(talentTriggerPlan(b,d,undefined,{chargeExpiryMs:5000})[0].swingCharges.durationMs,5000);
  const timeline=new CombatTimeline(),auras=new CombatAuras(timeline),e={auras,random:()=>0};
  applyTalentTriggers(e,'p',crit,talentTriggerPlan(b,d,undefined,{chargeExpiryMs:5000}));timeline.runUntil(5000);assert.equal(stacks(auras),0,'the supplied expiry ends the charges');
});

test('Talent 260 Flurry (shaman): published percent per rank; the description does not say melee, so only melee crits trigger it (open question recorded)',()=>{
  const d=data('shaman'),t=d.talents.find(x=>x.id===260),b=newBuild('shaman');b.talents={260:5};
  const [entry]=talentTriggerPlan(b,d,undefined,{chargeExpiryMs:60000});
  assert.equal(entry.swingCharges.value,t.rankParameters[0][4]);assert.equal(entry.swingCharges.charges,3);
});
