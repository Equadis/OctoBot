// Rotation-driven shapeshifting: shift actions chosen by the rotation priority list and its conditions (formIs, energy, rage),
// with Furor, Natural Shapeshifter, explicit retention and combo policies, form-gated abilities and automatic attacks.
// Every number is a synthetic arithmetic input, not a game observation. No OctoWoW shift cost, retention or GCD value is assumed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplicitClassEncounter} from '../../docs/sim/core/combat-class-runtime.mjs';
import {SHIFT_ABILITIES,validateShiftAction} from '../../docs/sim/core/combat-druid-shapeshift.mjs';

const hit=[{name:'hit',probability:1,multiplier:1,landed:true}];
const dmg=n=>({kind:'damage',when:'always',formula:{min:n,max:n,terms:[],multiplier:1},outcomes:hit,mitigation:0,flatReduction:0,threat:null,school:'physical'});
const act=(abilityId,spellId,effects,other={})=>({abilityId,spellId,rank:1,learnLevel:1,source:'synthetic fixture',evidenceStatus:'synthetic',actorId:'p',kind:'instant',castMs:0,gcdMs:1000,cooldownMs:1000,sharedCooldown:null,costs:[],targets:['enemy'],minRangeYards:0,maxRangeYards:5,position:null,comboRequired:null,requiredContext:null,effects,...other});
const model=(toForm,extra={})=>({toForm,baseMana:1000,costFraction:.35,furorRank:5,shapeshifterRank:3,resourcePolicy:{energy:'reset',rage:'reset'},comboPolicy:'preserve',...extra});
const shift=(abilityId,toForm,extra={},modelExtra={})=>act(abilityId,null,[],{rank:null,targets:['self'],gcdMs:1000,cooldownMs:0,shapeshiftModel:model(toForm,modelExtra),...extra});
const cond=(metric,operator,value,aura)=>({metric,operator,value,...(aura?{aura}:{})});
const scene=(extra={})=>({mode:'research',provenance:'synthetic arithmetic inputs, not game observations',classId:'druid',level:60,seed:7,durationMs:12000,decisionIntervalMs:100,
  pools:{mana:{current:1000,max:1000},energy:{current:100,max:100},rage:{current:0,max:100}},units:[{id:'p',maxHealth:1000},{id:'boss',maxHealth:1e7}],playerId:'p',primaryId:'boss',targetIds:['boss'],allyIds:[],stats:{p:{}},
  classContext:{form:'Cat'},geometry:{p:{boss:{distance:3,position:'behind'}}},nearbyTargets:{boss:[]},regeneration:[],
  autos:[{id:'cat-paw',actorId:'p',source:'Cat paw',intervalMs:1000,firstAtMs:1000,castPolicy:'continue',minRangeYards:0,maxRangeYards:5,requiredForm:'Cat',effects:[dmg(5)]},
         {id:'bear-paw',actorId:'p',source:'Bear paw',intervalMs:1000,firstAtMs:1000,castPolicy:'continue',minRangeYards:0,maxRangeYards:5,requiredForm:'Bear',effects:[dmg(7)]}],
  actions:[act('druid:claw',9850,[dmg(100)],{requiredForm:'Cat',costs:[{resource:'energy',amount:40}]}),act('druid:maul',9881,[dmg(200)],{requiredForm:'Bear',costs:[{resource:'rage',amount:5}]}),
           shift('druid:shift-to-bear','Bear'),shift('druid:shift-to-cat','Cat')],
  rows:[
    {ability:'Shift to Bear Form',abilityId:'druid:shift-to-bear',target:'self',conditions:[cond('formIs','=',1,'Cat'),cond('energy','<',40)]},
    {ability:'Shift to Cat Form',abilityId:'druid:shift-to-cat',target:'self',conditions:[cond('formIs','=',1,'Bear'),cond('rage','<',5)]},
    {ability:'Claw',abilityId:'druid:claw',target:'primary',conditions:[]},{ability:'Maul',abilityId:'druid:maul',target:'primary',conditions:[]}],
  ...extra});
const changes=r=>r.events.filter(x=>x.type==='class-state-change'&&x.source==='Shapeshift').map(x=>[x.time,x.before,x.after]);
const sources=r=>r.events.filter(x=>x.type==='attack-result').map(x=>[x.time,x.source]);

test('the rotation shifts form by priority and conditions: Cat until energy is low, Bear until rage is low, then back',()=>{
  const r=createExplicitClassEncounter(scene()).run();
  const c=changes(r);
  assert.ok(c.length>=2,'the rotation shifted more than once: '+JSON.stringify(c));
  assert.deepEqual(c.slice(0,2).map(([,from,to])=>[from,to]),[['Cat','Bear'],['Bear','Cat']]);
  for(let i=1;i<c.length;i++)assert.equal(c[i][1],c[i-1][2],'every shift starts from the form the previous one ended in');
  // walk the events in order so a swing and a shift at the same timestamp are judged by which came first
  let form='Cat';
  for(const x of r.events){
    if(x.type==='class-state-change'&&x.source==='Shapeshift')form=x.after;
    if(x.type!=='attack-result')continue;
    if(['Claw','Cat paw'].includes(x.source))assert.equal(form,'Cat',`${x.source} at ${x.time} ran in ${form}`);
    if(['Maul','Bear paw'].includes(x.source))assert.equal(form,'Bear',`${x.source} at ${x.time} ran in ${form}`);
  }
  const ran=new Set(sources(r).map(([,s])=>s));
  for(const s of ['Claw','Maul','Cat paw','Bear paw'])assert.ok(ran.has(s),s+' ran: both forms attacked, with abilities and automatic attacks');
});

test('resource transitions: Furor gives its published Rage or Energy after the retention policy, Natural Shapeshifter reduces the mana paid',()=>{
  const r=createExplicitClassEncounter(scene()).run(),c=changes(r);
  const at=(time,source,resource)=>r.events.filter(x=>x.time===time&&x.type==='resource-change'&&x.source===source&&x.resource===resource);
  const [t1]=c[0],[t2]=c[1];
  const furorRage=at(t1,'Furor','rage');assert.equal(furorRage.length,1);assert.equal(furorRage[0].delta,10,'Furor rank 5 gives 10 Rage on entering Bear');
  const furorEnergy=at(t2,'Furor','energy');assert.equal(furorEnergy.length,1);assert.equal(furorEnergy[0].delta,40,'Furor rank 5 gives 40 Energy on entering Cat');
  const paid=at(t1,'Shapeshift','mana')[0];assert.ok(Math.abs(paid.delta+1000*.35*.7)<1e-9,'35% of base mana reduced 30% by Natural Shapeshifter rank 3');
  const resetEnergy=at(t1,'Shapeshift (reset)','energy')[0];assert.ok(resetEnergy&&resetEnergy.delta<0,'the explicit reset policy cleared energy on leaving Cat');
});

test('retention policy is respected: with energy preserved it is never reset, and Furor still adds on re-entering Cat',()=>{
  const keep={resourcePolicy:{energy:'preserve',rage:'reset'}};
  const sc=scene({actions:scene().actions.map(a=>a.shapeshiftModel?{...a,shapeshiftModel:{...a.shapeshiftModel,...keep}}:a)});
  const r=createExplicitClassEncounter(sc).run();
  assert.ok(changes(r).length>=1);
  assert.equal(r.events.filter(x=>x.source==='Shapeshift (reset)'&&x.resource==='energy').length,0,'energy is never reset when preserved');
});

test('a shift into the current form is not available, so nothing is spent',()=>{
  const sc=scene({rows:[{ability:'Shift to Cat Form',abilityId:'druid:shift-to-cat',target:'self',conditions:[]},{ability:'Claw',abilityId:'druid:claw',target:'primary',conditions:[]}]});
  const r=createExplicitClassEncounter(sc).run();
  assert.equal(changes(r).length,0);
  assert.equal(r.events.filter(x=>x.source==='Shapeshift'&&x.resource==='mana').length,0);
});

test('a shift needs mana: without enough nothing changes and the rotation falls through to the next row',()=>{
  const sc=scene({pools:{mana:{current:100,max:1000},energy:{current:100,max:100},rage:{current:0,max:100}}});
  const r=createExplicitClassEncounter(sc).run();
  assert.equal(changes(r).length,0);
  assert.ok(sources(r).every(([,s])=>['Claw','Cat paw'].includes(s)),'stayed a Cat and used the remaining rows');
});

test('the global cooldown is explicit (0 is allowed, missing or negative is rejected), as is every shift input',()=>{
  const base=shift('druid:shift-to-bear','Bear');
  assert.doesNotThrow(()=>validateShiftAction({...base,gcdMs:0},'p'));
  for(const bad of [{gcdMs:undefined},{gcdMs:-1},{gcdMs:1.5},{shapeshiftModel:undefined},{shapeshiftModel:model('Cat')},{rank:1},{effects:[dmg(1)]},{costs:[{resource:'mana',amount:1}]},{targets:['enemy']}])
    assert.throws(()=>validateShiftAction({...base,...bad},'p'),/gcd|shapeshiftModel|Invalid rotation shift|Explicit/i,JSON.stringify(Object.keys(bad)));
  assert.throws(()=>createExplicitClassEncounter(scene({actions:scene().actions.map(a=>a.shapeshiftModel?{...a,shapeshiftModel:{...a.shapeshiftModel,costFraction:undefined}}:a)})),/cost fraction/);
  assert.deepEqual(Object.keys(SHIFT_ABILITIES).sort(),['druid:shift-to-bear','druid:shift-to-cat']);
});

test('the combo point policy applies on a rotation shift: clear removes points, preserve keeps them',()=>{
  const comboScene=comboPolicy=>scene({comboPoints:{cap:5,initialTarget:'boss',initialPoints:3},pools:{mana:{current:1000,max:1000},energy:{current:30,max:100},rage:{current:0,max:100}},
    actions:scene().actions.map(a=>a.shapeshiftModel?{...a,shapeshiftModel:{...a.shapeshiftModel,comboPolicy}}:a),durationMs:3000});
  const cleared=createExplicitClassEncounter(comboScene('clear')).run(),kept=createExplicitClassEncounter(comboScene('preserve')).run();
  assert.ok(cleared.events.some(x=>x.type==='combo-change'&&x.source==='Shapeshift'&&x.points===0));
  assert.ok(!kept.events.some(x=>x.type==='combo-change'&&x.source==='Shapeshift'));
});
