// Carnage: Swipe and Savage Bite return damage as healing (compiled), Ferocious Bite refreshes Rake and Rip and adds a combo point.
// The refresh policy is an explicit scenario input because no source states how a refreshed bleed treats its tick phase.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newBuild} from '../../docs/sim/core/builds.mjs';
import {carnagePlan,applyCarnage,ownedBleeds} from '../../docs/sim/core/combat-druid-carnage.mjs';
import {CombatTimeline,PeriodicEffects} from '../../docs/sim/core/combat-timeline.mjs';
import {ComboPointBank} from '../../docs/sim/core/combat-class-state.mjs';
import {createExplicitClassEncounter} from '../../docs/sim/core/combat-class-runtime.mjs';
import {compile,compiledAbilities} from '../../tools/sim/combat-verification.mjs';

const druid=JSON.parse(readFileSync(new URL('../../docs/sim/data/talents/druid.json',import.meta.url),'utf8'));
const carnage=druid.talents.find(t=>t.id===283);
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,`${msg}: got ${a}, expected ${b}`);
const bearBuild=rank=>{const b=newBuild('druid');b.talents=rank?{283:rank}:{};return b;};
const POLICY={refreshPolicy:'restart'};
const pawModel=form=>({form,provenance:'synthetic verification input',min:30,max:50,speedSeconds:1,intervalSeconds:1,skill:300,critPct:20,hitPct:100,targetDodgePct:5,glanceMultiplier:.9,glanceChancePct:20});

const rig=(roll=0)=>{
  const timeline=new CombatTimeline(),periodic=new PeriodicEffects(timeline),comboPoints=new ComboPointBank({cap:5,initialTarget:'boss',initialPoints:0,validateTarget:()=>true});
  const log=[],ticks={Rake:[],Rip:[]};
  const e={timeline,periodic,comboPoints,random:()=>roll,recordMechanic:(type,details)=>log.push({type,time:timeline.now,...details})};
  const bleed=(name,durationMs,intervalMs,refresh='restart',target='boss',actor='p')=>periodic.apply({id:JSON.stringify([actor,target,name,0,0]),durationMs,intervalMs,refresh,tickAtExpiry:true,tickPriority:20,expirePriority:30,snapshot:{},onTick:()=>ticks[name]?.push(timeline.now)});
  return {timeline,periodic,comboPoints,e,log,ticks,bleed};
};
const bite=(points,extra={})=>({actorId:'p',targetId:'boss',source:'Ferocious Bite',landed:true,critical:false,comboPointsBefore:points,...extra});

test('Talent 283 Carnage: published healing fraction (Swipe, Savage Bite) and Ferocious Bite refresh chance per combo point at every rank',()=>{
  assert.equal(carnage.name,'Carnage');
  const bear=name=>compiledAbilities('druid').find(x=>x.name===name).rank;
  for(let rank=1;rank<=carnage.maxRanks;rank++){
    const m=carnage.descriptions[rank-1].match(/return (\d+)% of their damage as healing to you.*gives your Ferocious Bite a (\d+)% chance per combo point spent to refresh your active Rake and Rip effects and to add an additional combo point/i);
    assert.ok(m,'description rank '+rank);
    assert.equal(Number(m[1]),carnage.rankParameters[0][rank-1]);assert.equal(Number(m[2]),carnage.rankParameters[1][rank-1]);
    // healing half (compiled with the Bear abilities)
    for(const name of ['Swipe','Savage Bite']){
      const action=compile('druid',bear(name),{283:rank},{form:'Bear'},{feralModel:pawModel('Bear'),targetPolicy:'ordered-nearby'});
      near(action.effects[0].leech.fraction,carnage.rankParameters[0][rank-1]/100,`${name} healing rank ${rank}`);
      assert.equal(action.effects[0].leech.basis,'effective');
    }
    // Ferocious Bite half: plan
    const plan=carnagePlan(bearBuild(rank),druid,POLICY);
    near(plan.chancePerPoint,carnage.rankParameters[1][rank-1]/100,'chance per point rank '+rank);assert.equal(plan.refreshPolicy,'restart');
  }
  assert.equal(carnagePlan(bearBuild(0),druid,undefined),null,'no talent, no plan, no policy needed');
  const rogue=newBuild('rogue');assert.equal(carnagePlan(rogue,druid,POLICY),null);
  assert.throws(()=>carnagePlan(bearBuild(1),druid,undefined),/Explicit Carnage refresh policy/);
  assert.throws(()=>carnagePlan(bearBuild(1),druid,{refreshPolicy:'guess'}),/Explicit Carnage refresh policy/);
});

test('chance is chancePerPoint times the combo points spent (capped at 1), rolled once per landed Ferocious Bite',()=>{
  for(let rank=1;rank<=carnage.maxRanks;rank++){
    const plan=carnagePlan(bearBuild(rank),druid,POLICY);
    for(const points of [1,2,3,4,5]){
      const chance=Math.min(1,plan.chancePerPoint*points);
      for(const [roll,fires] of chance<1?[[chance-1e-6,true],[chance+1e-6,false]]:[[.999999,true]]){
        const r=rig(roll);r.bleed('Rake',9000,3000);
        const out=applyCarnage(r.e,'p',bite(points),plan);
        assert.equal(out!==null,fires,`rank ${rank}, ${points} points, roll ${roll}`);
      }
    }
  }
  const plan=carnagePlan(bearBuild(1),druid,POLICY);
  for(const [label,ev] of [['not Ferocious Bite',bite(5,{source:'Claw'})],['missed',bite(5,{landed:false})],['someone else',bite(5,{actorId:'boss'})],['no points spent',bite(0)],['equipment proc',bite(5,{equipmentProc:true})]]){
    let rolls=0;const r=rig(0);r.e.random=()=>{rolls++;return 0;};r.bleed('Rake',9000,3000);
    assert.equal(applyCarnage(r.e,'p',ev,plan),null,label);assert.equal(rolls,0,label+' consumes no roll');
  }
});

test('a proc refreshes only the owner\'s Rake and Rip on that target to their full duration, with the explicit tick policy, and adds one combo point afterwards',()=>{
  for(const policy of ['restart','preserve-next-tick']){
    const plan=carnagePlan(bearBuild(2),druid,{refreshPolicy:policy});
    const r=rig(0);
    r.bleed('Rake',9000,3000,policy);r.bleed('Rip',12000,2000,policy);r.bleed('Pounce',18000,3000,policy,'boss');
    r.bleed('Rake',9000,3000,policy,'other');r.bleed('Rake',9000,3000,policy,'boss','someone-else');
    r.timeline.runUntil(5000);
    const rakeBefore=r.periodic.get(JSON.stringify(['p','boss','Rake',0,0])),ripBefore=r.periodic.get(JSON.stringify(['p','boss','Rip',0,0]));
    assert.deepEqual(ownedBleeds(r.e,'p','boss').map(b=>b.source).sort(),['Rake','Rip']);
    const out=applyCarnage(r.e,'p',bite(3),plan);assert.deepEqual(out.sort(),['Rake','Rip']);
    const rakeAfter=r.periodic.get(JSON.stringify(['p','boss','Rake',0,0])),ripAfter=r.periodic.get(JSON.stringify(['p','boss','Rip',0,0]));
    assert.equal(rakeAfter.expiresAt,5000+9000,'Rake is back to its full 9 s');assert.equal(ripAfter.expiresAt,5000+12000,'Rip is back to its full 12 s');
    assert.ok(rakeBefore.expiresAt<rakeAfter.expiresAt&&ripBefore.expiresAt<ripAfter.expiresAt);
    assert.equal(r.periodic.get(JSON.stringify(['p','boss','Pounce',0,0])).expiresAt,18000,'other bleeds are untouched');
    assert.equal(r.periodic.get(JSON.stringify(['p','other','Rake',0,0])).expiresAt,9000,'another target is untouched');
    assert.equal(r.periodic.get(JSON.stringify(['someone-else','boss','Rake',0,0])).expiresAt,9000,'another caster is untouched');
    if(policy==='restart')assert.equal(rakeAfter.nextTick,8000,'restart: the next tick is a full interval after the refresh');
    else assert.equal(rakeAfter.nextTick,6000,'preserve-next-tick keeps the existing tick phase');
    assert.equal(r.comboPoints.points('boss'),0,'the extra point is added after the Bite finishes spending, not inside the same event');
    r.timeline.runUntil(5000);
    assert.equal(r.comboPoints.points('boss'),1,'the added point arrives at the same instant once the current event is done');
  }
});

test('the extra combo point is added at the same instant, after the event that spent the points',()=>{
  const plan=carnagePlan(bearBuild(2),druid,POLICY),r=rig(0);r.bleed('Rake',9000,3000);
  r.comboPoints.gain('boss',5);r.timeline.runUntil(1000);
  applyCarnage(r.e,'p',bite(5),plan);
  r.comboPoints.spend('boss','all'); // what Ferocious Bite does while the event is processed
  assert.equal(r.comboPoints.points('boss'),0);
  r.timeline.runUntil(1000);
  assert.equal(r.comboPoints.points('boss'),1,'one point after the spend');
  assert.ok(r.log.some(x=>x.type==='combo-change'&&x.source==='Carnage'&&x.delta===1&&x.time===1000));
});

// ---- runtime: a real Rake and Ferocious Bite rotation -----------------------------------------------------------
const hit=[{name:'hit',probability:1,multiplier:1,landed:true}];
const damage=(n=100)=>({kind:'damage',when:'always',formula:{min:n,max:n,terms:[],multiplier:1},outcomes:hit,mitigation:0,flatReduction:0,threat:null,school:'physical'});
const act=(abilityId,spellId,effects,other={})=>({abilityId,spellId,rank:1,learnLevel:1,source:'synthetic fixture',evidenceStatus:'synthetic',actorId:'p',kind:'instant',castMs:0,gcdMs:1000,cooldownMs:60000,sharedCooldown:null,costs:[{resource:'energy',amount:0}],targets:['enemy'],minRangeYards:0,maxRangeYards:5,position:null,comboRequired:null,requiredContext:null,effects,...other});
const scene=(carnagePlanForRun,extra={})=>({mode:'research',provenance:'synthetic arithmetic inputs, not game observations',classId:'druid',level:60,seed:42,durationMs:16000,decisionIntervalMs:100,
  pools:{mana:{current:1000,max:1000},energy:{current:100,max:100}},units:[{id:'p',maxHealth:1000},{id:'boss',maxHealth:1e6}],playerId:'p',primaryId:'boss',targetIds:['boss'],allyIds:[],stats:{p:{}},
  classContext:{form:'Cat'},geometry:{p:{boss:{distance:3,position:'behind'}}},nearbyTargets:{boss:[]},autos:[],regeneration:[],comboPoints:{cap:5,initialTarget:'boss',initialPoints:0},
  actions:[
    act('druid:rake',9904,[{...damage(10),kind:'periodic-damage',durationMs:9000,intervalMs:3000,refresh:'restart',tickAtExpiry:true,snapshot:'snapshot',applicationOutcomes:hit,auraName:'Rake'},{kind:'combo-gain',when:'landed',points:5}],{requiredContext:{form:'Cat'}}),
    act('druid:ferocious-bite',22829,[{...damage(),formula:{comboRanges:[[100,100],[200,200],[300,300],[400,400],[500,500]],terms:[],multiplier:1}},{kind:'combo-spend',when:'landed',points:'all'}],{comboRequired:1,requiredContext:{form:'Cat'}})],
  rows:[{ability:'Rake',target:'primary',conditions:[]},{ability:'Ferocious Bite',target:'primary',conditions:[{metric:'combatTime',operator:'>=',value:5}]}],
  ...(carnagePlanForRun?{carnage:carnagePlanForRun}:{}),...extra});
test('runtime: a certain Carnage proc on a real Ferocious Bite refreshes the live Rake, adds a combo point, and is logged; without the plan nothing changes',()=>{
  const rakeTicks=result=>result.events.filter(x=>x.type==='damage'&&x.source==='Rake').map(x=>x.time);
  const biteAt=result=>result.events.find(x=>x.type==='attack-result'&&x.source==='Ferocious Bite').time;
  const base=createExplicitClassEncounter(scene(null)).run();
  assert.ok(!base.events.some(x=>x.type==='proc'&&x.source==='Carnage'));
  assert.deepEqual(rakeTicks(base),[3000,6000,9000],'Rake runs its own 9 s and nothing refreshes it');
  for(const [policy,expected] of [['restart',t=>[3000,t+3000,t+6000,t+9000]],['preserve-next-tick',t=>[3000,6000,9000,12000]]]){
    const r=createExplicitClassEncounter(scene({rank:2,chancePerPoint:.2,refreshPolicy:policy})).run(),t=biteAt(r);
    assert.ok(t>=5000&&t<6000,'the Bite fires once combat time reaches 5 s');
    const proc=r.events.find(x=>x.type==='proc'&&x.source==='Carnage');assert.deepEqual([proc.time,proc.refreshed],[t,['Rake']]);
    assert.deepEqual(rakeTicks(r),expected(t),policy+' tick times after the refresh');
    const combo=r.events.find(x=>x.type==='combo-change'&&x.source==='Carnage');assert.ok(combo&&combo.delta===1&&combo.time===t);
  }
});

test('the adapter refuses a Ferocious Bite rotation with Carnage trained and no explicit refresh policy',()=>{
  assert.throws(()=>carnagePlan(bearBuild(2),druid,{}),/Explicit Carnage refresh policy/);
});
