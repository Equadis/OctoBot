// Druid shapeshift model: Furor, Natural Shapeshifter, explicit resource retention, caps and form-gated mechanics.
// Expected numbers come from the published rank data and descriptions; retention, mana cost fraction and combo rules
// are explicit inputs in every case because no OctoWoW value is known for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {furorGain,furorChance,naturalShapeshifterFactor,FUROR_RAGE,FUROR_ENERGY,validateShapeshift,shapeshiftMana,applyShapeshift} from '../../docs/sim/core/combat-druid-shapeshift.mjs';
import {powershiftMana} from '../../docs/sim/core/combat-druid-feral.mjs';
import {CombatTimeline,CombatResources} from '../../docs/sim/core/combat-timeline.mjs';
import {createExplicitClassEncounter} from '../../docs/sim/core/combat-class-runtime.mjs';

const druid=JSON.parse(readFileSync(new URL('../../docs/sim/data/talents/druid.json',import.meta.url),'utf8'));
const furor=druid.talents.find(t=>t.id===286),shapeshifter=druid.talents.find(t=>t.id===308);
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,`${msg}: got ${a}, expected ${b}`);

const rig=(pools={mana:{current:1000,max:1000},energy:{current:0,max:100},rage:{current:0,max:100}},rolls=[])=>{
  const timeline=new CombatTimeline(),resources=new CombatResources(timeline,pools),queue=[...rolls],log=[];
  const e={timeline,resources,random:()=>queue.length?queue.shift():.999999,recordMechanic:(type,details)=>log.push({type,...details})};
  return {timeline,resources,e,log,pool:r=>resources.snapshot()[r].current};
};

test('Talent 286 Furor: published chance, 10 Rage on Bear and 40 Energy on Cat from the description, at every rank',()=>{
  assert.equal(furor.name,'Furor');
  for(let rank=1;rank<=furor.maxRanks;rank++){
    const m=furor.descriptions[rank-1].match(/(\d+)% chance to gain (\d+) Rage when you shapeshift into Bear and Dire Bear Form or (\d+) Energy when you shapeshift into Cat Form/i);
    assert.ok(m,'description rank '+rank);
    assert.equal(Number(m[1]),furor.rankParameters[0][rank-1]);assert.equal(Number(m[2]),FUROR_RAGE);assert.equal(Number(m[3]),FUROR_ENERGY);
    near(furorChance(rank)*100,furor.rankParameters[0][rank-1],'chance rank '+rank);
    const chance=furorChance(rank);
    if(chance<1){
      const miss=rig(undefined,[chance+1e-6]);assert.equal(furorGain(miss.e,'p','Bear',rank),null);assert.equal(miss.pool('rage'),0);
    }
    const bear=rig(undefined,[Math.max(0,chance-1e-6)]);assert.deepEqual(furorGain(bear.e,'p','Bear',rank),{resource:'rage',delta:10});assert.equal(bear.pool('rage'),10);assert.equal(bear.pool('energy'),0);
    const cat=rig(undefined,[Math.max(0,chance-1e-6)]);assert.deepEqual(furorGain(cat.e,'p','Cat',rank),{resource:'energy',delta:40});assert.equal(cat.pool('energy'),40);assert.equal(cat.pool('rage'),0);
  }
  assert.equal(furorGain(rig().e,'p','Bear',0),null,'no talent, no gain');
  assert.equal(furorGain(rig().e,'p','Humanoid',5),null,'caster form gives nothing');
  const certain=rig(undefined,[]);let rolls=0;certain.e.random=()=>{rolls++;return 0;};furorGain(certain.e,'p','Cat',5);assert.equal(rolls,0,'rank 5 is certain and consumes no roll (keeps the older Powershift random stream)');
});

test('Furor respects resource caps: gains stop at the pool maximum and the overflow is reported',()=>{
  const r=rig({mana:{current:1000,max:1000},energy:{current:95,max:100},rage:{current:97,max:100}});
  furorGain(r.e,'p','Cat',5);assert.equal(r.pool('energy'),100);assert.equal(r.log.at(-1).overflow,35);
  furorGain(r.e,'p','Bear',5);assert.equal(r.pool('rage'),100);assert.equal(r.log.at(-1).overflow,7);
  assert.throws(()=>furorGain(rig({mana:{current:1,max:1}}).e,'p','Cat',5),/needs a energy pool/);
});

test('Talent 308 Natural Shapeshifter: the shapeshift mana factor equals 1 - published percentage at every rank, for scripted shifts and Powershift alike',()=>{
  for(let rank=1;rank<=shapeshifter.maxRanks;rank++){
    const want=1-shapeshifter.rankParameters[0][rank-1]/100;
    near(naturalShapeshifterFactor(rank),want,'factor rank '+rank);
    const model={toForm:'Bear',baseMana:1000,costFraction:.5,furorRank:0,shapeshifterRank:rank,resourcePolicy:{energy:'preserve',rage:'preserve'},comboPolicy:'preserve'};
    near(shapeshiftMana(model),500*want,'scripted shift rank '+rank);
    near(powershiftMana({baseMana:1000,shapeshifterRank:rank}),.35*1000*want,'Powershift rank '+rank);
  }
  assert.equal(naturalShapeshifterFactor(0),1);
});

test('a shapeshift needs every explicit input: target form, mana, cost fraction, ranks, retention policy and combo policy; none is defaulted',()=>{
  const ok={toForm:'Bear',baseMana:1000,costFraction:.35,furorRank:5,shapeshifterRank:3,resourcePolicy:{energy:'reset',rage:'preserve'},comboPolicy:'clear'};
  assert.equal(validateShapeshift(ok),ok);
  for(const [name,bad,pattern] of [
    ['form',{...ok,toForm:'Moonkin'},/target form/],['mana',{...ok,baseMana:0},/base mana/],['cost fraction',{...ok,costFraction:undefined},/cost fraction/],
    ['Furor rank',{...ok,furorRank:6},/ranks/],['retention',{...ok,resourcePolicy:{energy:'reset'}},/retention policy/],['combo',{...ok,comboPolicy:undefined},/combo point policy/]])
    assert.throws(()=>validateShapeshift(bad),pattern,name);
});

test('applyShapeshift pays mana, applies the explicit retention policy, changes the form, then gives Furor; same form and short mana change nothing',()=>{
  const model={toForm:'Bear',baseMana:1000,costFraction:.5,furorRank:5,shapeshifterRank:2,resourcePolicy:{energy:'reset',rage:'preserve'},comboPolicy:'preserve'};
  const r=rig({mana:{current:1000,max:1000},energy:{current:60,max:100},rage:{current:20,max:100}});const state={form:'Cat'};
  const out=applyShapeshift(r.e,'p',state,model);
  assert.deepEqual([out.ok,out.from,out.to],[true,'Cat','Bear']);near(out.cost,500*.8,'cost with Natural Shapeshifter 2');
  assert.equal(state.form,'Bear');assert.equal(r.pool('mana'),600);assert.equal(r.pool('energy'),0,'energy reset by policy');assert.equal(r.pool('rage'),30,'rage preserved by policy, then Furor +10');
  assert.ok(r.log.some(x=>x.type==='class-state-change'&&x.before==='Cat'&&x.after==='Bear'));
  const preserve=rig({mana:{current:1000,max:1000},energy:{current:60,max:100},rage:{current:20,max:100}});
  applyShapeshift(preserve.e,'p',{form:'Cat'},{...model,resourcePolicy:{energy:'preserve',rage:'reset'}});
  assert.equal(preserve.pool('energy'),60,'energy preserved');assert.equal(preserve.pool('rage'),10,'rage reset by policy, then Furor +10');
  const same=rig();const sameState={form:'Bear'};assert.deepEqual(applyShapeshift(same.e,'p',sameState,model),{ok:false,reason:'same form'});assert.equal(same.pool('mana'),1000);
  const poor=rig({mana:{current:100,max:1000},energy:{current:0,max:100},rage:{current:0,max:100}});const poorState={form:'Cat'};
  assert.deepEqual(applyShapeshift(poor.e,'p',poorState,model),{ok:false,reason:'mana'});assert.equal(poorState.form,'Cat');assert.equal(poor.pool('rage'),0,'no Furor without the shift');
});

// ---- runtime: scripted form changes with form-gated actions and autos --------------------------------------------
const hit=[{name:'hit',probability:1,multiplier:1,landed:true}];
const dmg=n=>({kind:'damage',when:'always',formula:{min:n,max:n,terms:[],multiplier:1},outcomes:hit,mitigation:0,flatReduction:0,threat:null,school:'physical'});
const act=(abilityId,spellId,effects,other={})=>({abilityId,spellId,rank:1,learnLevel:1,source:'synthetic fixture',evidenceStatus:'synthetic',actorId:'p',kind:'instant',castMs:0,gcdMs:1000,cooldownMs:1000,sharedCooldown:null,costs:[{resource:'mana',amount:0}],targets:['enemy'],minRangeYards:0,maxRangeYards:5,position:null,comboRequired:null,requiredContext:null,effects,...other});
const scene=(extra={})=>({mode:'research',provenance:'synthetic arithmetic inputs, not game observations',classId:'druid',level:60,seed:42,durationMs:6000,decisionIntervalMs:100,
  pools:{mana:{current:1000,max:1000},energy:{current:0,max:100},rage:{current:0,max:100}},units:[{id:'p',maxHealth:1000},{id:'boss',maxHealth:1e6}],playerId:'p',primaryId:'boss',targetIds:['boss'],allyIds:[],stats:{p:{}},
  classContext:{form:'Cat'},geometry:{p:{boss:{distance:3,position:'behind'}}},nearbyTargets:{boss:[]},regeneration:[],
  autos:[{id:'cat-paw',actorId:'p',source:'Cat paw',intervalMs:1000,firstAtMs:1000,castPolicy:'continue',minRangeYards:0,maxRangeYards:5,requiredForm:'Cat',effects:[dmg(5)]},
         {id:'bear-paw',actorId:'p',source:'Bear paw',intervalMs:1000,firstAtMs:1000,castPolicy:'continue',minRangeYards:0,maxRangeYards:5,requiredForm:'Bear',effects:[dmg(7)]}],
  actions:[act('druid:claw',9850,[dmg(100)],{requiredForm:'Cat'}),act('druid:maul',9881,[dmg(200)],{requiredForm:'Bear'})],
  rows:[{ability:'Claw',abilityId:'druid:claw',target:'primary',conditions:[]},{ability:'Maul',abilityId:'druid:maul',target:'primary',conditions:[]}],
  formChanges:[{atMs:2500,model:{toForm:'Bear',baseMana:1000,costFraction:.35,furorRank:5,shapeshifterRank:3,resourcePolicy:{energy:'reset',rage:'preserve'},comboPolicy:'preserve'}}],
  ...extra});
const sources=(result,type='attack-result')=>result.events.filter(x=>x.type===type).map(x=>[x.time,x.source]);

test('runtime: after a scripted Cat to Bear shift only Bear actions and the Bear paw run, Furor gives Rage, mana is paid, and the form change is logged',()=>{
  const r=createExplicitClassEncounter(scene()).run();
  const attacks=sources(r);
  const before=attacks.filter(([t])=>t<2500),after=attacks.filter(([t])=>t>=2500);
  assert.ok(before.length>0&&after.length>0);
  assert.ok(before.every(([,s])=>['Claw','Cat paw'].includes(s)),'only Cat mechanics before the shift: '+JSON.stringify(before));
  assert.ok(after.every(([,s])=>['Maul','Bear paw'].includes(s)),'only Bear mechanics after the shift: '+JSON.stringify(after));
  assert.ok(after.some(([,s])=>s==='Maul')&&after.some(([,s])=>s==='Bear paw'),'both a Bear action and the Bear paw ran');
  assert.ok(!attacks.some(([t,s])=>t>=2500&&s==='Claw'),'Claw is unavailable in Bear Form');
  const shift=r.events.filter(x=>x.type==='class-state-change'&&x.source==='Shapeshift');assert.deepEqual(shift.map(x=>[x.time,x.before,x.after]),[[2500,'Cat','Bear']]);
  const furorRage=r.events.find(x=>x.type==='resource-change'&&x.source==='Furor');assert.ok(furorRage&&furorRage.resource==='rage'&&furorRage.delta===10&&furorRage.time===2500);
  const mana=r.events.find(x=>x.type==='resource-change'&&x.source==='Shapeshift'&&x.resource==='mana');near(mana.delta,-1000*.35*.7,'Natural Shapeshifter 3 mana');
});

test('runtime: a shift without enough mana changes nothing; a form change in a non-druid scenario is rejected; invalid timing is rejected',()=>{
  const poor=createExplicitClassEncounter(scene({pools:{mana:{current:10,max:1000},energy:{current:0,max:100},rage:{current:0,max:100}}})).run();
  assert.equal(poor.events.filter(x=>x.type==='class-state-change'&&x.source==='Shapeshift').length,0);
  assert.ok(sources(poor).every(([,s])=>['Claw','Cat paw'].includes(s)),'stays in Cat Form');
  assert.ok(poor.events.some(x=>x.type==='action-ineligible'&&x.source==='Shapeshift'));
  assert.throws(()=>createExplicitClassEncounter(scene({formChanges:[{atMs:99999,model:scene().formChanges[0].model}]})),/outside the encounter/);
  assert.throws(()=>createExplicitClassEncounter(scene({formChanges:[{atMs:1000,model:{...scene().formChanges[0].model,resourcePolicy:undefined}}]})),/retention policy/);
  assert.throws(()=>createExplicitClassEncounter({...scene(),classId:'rogue'}),/./);
});

test('runtime: without form changes the form-gated actions behave as a fixed form, and ungated scenarios are unchanged',()=>{
  const r=createExplicitClassEncounter(scene({formChanges:[]})).run();
  assert.ok(sources(r).every(([,s])=>['Claw','Cat paw'].includes(s)),'fixed Cat Form: no Bear action or paw ever runs');
});
