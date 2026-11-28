// Deterministic combat checks for talents that are read by numeric ID inside a combat module.
// Convention: every test title starts with `Talent <id> <name>:`. tools/sim/audit-talents.mjs VERIFIED_COMBAT_HOOKS may
// name this file only for ids that have such a test (guarded at the bottom). The expected values are read from the
// published rankParameters in docs/sim/data/talents/*.json, never typed in, so a change in the data or the code fails here.
// Passing proves the combat module applies the published per-rank number. It does not prove OctoWoW behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newBuild} from '../../docs/sim/core/builds.mjs';
import {buildCompanionConfig} from '../../docs/sim/core/combat-companion-reference.mjs';
import {elementalDevastationRank,applyElementalDevastation} from '../../docs/sim/core/combat-conditional-talents.mjs';
import {CombatTimeline} from '../../docs/sim/core/combat-timeline.mjs';
import {CombatAuras} from '../../docs/sim/core/combat-auras.mjs';
import {VERIFIED_COMBAT_HOOKS} from '../../tools/sim/audit-talents.mjs';
import {compile,compiledAbilities} from '../../tools/sim/combat-verification.mjs';
import {createPaladinDefenseRuntime} from '../../docs/sim/core/combat-paladin-defense.mjs';
import {CombatResources} from '../../docs/sim/core/combat-timeline.mjs';
import {createElementalShieldRuntime,compileElementalShield} from '../../docs/sim/core/combat-elemental-shield.mjs';
import {completeShardSpell,applySoulFireBuff} from '../../docs/sim/core/combat-warlock-shards.mjs';
import {compileExposeArmor} from '../../docs/sim/core/combat-rogue-cooldowns.mjs';
import {attemptFrostbite} from '../../docs/sim/core/combat-mage-icicles.mjs';
import {buildCastProcs} from '../../docs/sim/core/combat-cast-procs.mjs';
import {createExplicitClassEncounter} from '../../docs/sim/core/combat-class-runtime.mjs';
import {powershiftMana} from '../../docs/sim/core/combat-druid-feral.mjs';

const talentData=c=>JSON.parse(readFileSync(new URL(`../../docs/sim/data/talents/${c}.json`,import.meta.url)));
const hunter=talentData('hunter');
const byId=id=>{const t=hunter.talents.find(x=>x.id===id);assert.ok(t,'talent '+id);return t;};
const landed=[{name:'hit',probability:1,multiplier:1,landed:true}];
const damage={school:'physical',min:20,max:20,apCoefficient:0,spCoefficient:.5,multiplier:1,outcomes:landed,mitigation:0,flatReduction:0,threat:null,ferocityEligible:true,ferocityCriticalMultiplier:2};
const OWNER_RANGED_AP=400,BASE_AP=100,BASE_SP=20,BASE_REGEN=10,BASE_COOLDOWN=5000;
function pet(){return {name:'Cat',level:60,provenance:'synthetic explicit fixture',acceptReferenceRankUncertainty:true,health:100,initialHealth:100,attackPower:BASE_AP,spellPower:BASE_SP,damageMultiplier:1,
  resource:{max:40,current:20,regenAmount:BASE_REGEN,regenIntervalMs:1000},distanceYards:3,position:'behind',decisionIntervalMs:100,gcdMs:1000,auto:null,
  talentPolicy:{staticMode:'apply',ownerRangedAP:OWNER_RANGED_AP,ferocityMode:'normal-hit-only',frenzySwingPolicy:null},
  abilities:[{name:'Claw',rank:1,learnedConfirmed:true,cost:20,castMs:500,cooldownMs:BASE_COOLDOWN,disciplineEligible:true,minRangeYards:0,maxRangeYards:30,refreshOnlyAfterExpiry:false,damage}]};}
function config(talents){const b=newBuild('hunter');b.classOptions.pet='Cat';b.classOptions.petLevel=60;b.talents=talents;return buildCompanionConfig(b,pet(),10000);}
const base=config({});
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,`${msg}: got ${a}, expected ${b}`);

test('Talent 381 Unleashed Fury: pet damage multiplier is 1 + rankParameters[0][rank-1] / 100 at every rank',()=>{
  const t=byId(381);near(base.priority.abilities[0].effects[0].formula.multiplier,1,'no talent');
  for(let r=1;r<=t.maxRanks;r++)near(config({381:r}).priority.abilities[0].effects[0].formula.multiplier,1+t.rankParameters[0][r-1]/100,'rank '+r);
});
test('Talent 382 Bestial Discipline: focus per tick adds rankParameters[0] and eligible special cooldown drops by rankParameters[1] percent',()=>{
  const t=byId(382);assert.equal(base.regen.amount,BASE_REGEN);assert.equal(base.priority.abilities[0].cooldownMs,BASE_COOLDOWN);
  for(let r=1;r<=t.maxRanks;r++){const c=config({382:r});
    near(c.regen.amount,BASE_REGEN+t.rankParameters[0][r-1],'focus rank '+r);
    near(c.priority.abilities[0].cooldownMs,BASE_COOLDOWN*(1-t.rankParameters[1][r-1]/100),'cooldown rank '+r);}
});
test('Talent 384 Ferocity: critical chance on eligible normal hits equals rankParameters[0][rank-1] percent',()=>{
  const t=byId(384);
  const crit=c=>c.priority.abilities[0].effects[0].outcomes.find(x=>x.critical)?.probability??0;
  near(crit(base),0,'no talent');
  for(let r=1;r<=t.maxRanks;r++)near(crit(config({384:r})),t.rankParameters[0][r-1]/100,'rank '+r);
});
test('Talent 389 Spirit Bond: pet attack power and spell power are the published percentages of owner ranged attack power',()=>{
  const t=byId(389);assert.deepEqual(base.stats,{attackPower:BASE_AP,spellPower:BASE_SP});
  for(let r=1;r<=t.maxRanks;r++){const c=config({389:r});
    near(c.stats.attackPower,BASE_AP+OWNER_RANGED_AP*t.rankParameters[0][r-1]/100,'AP rank '+r);
    near(c.stats.spellPower,BASE_SP+OWNER_RANGED_AP*t.rankParameters[1][r-1]/100,'SP rank '+r);}
});

test('Talent 222 Elemental Devastation: a landed owner melee crit grants the published spell hit for 10 seconds at every rank, and only for that event',()=>{
  const shaman=talentData('shaman'),t=shaman.talents.find(x=>x.id===222);assert.equal(t.name,'Elemental Devastation');
  for(let r=1;r<=t.maxRanks;r++){
    const timeline=new CombatTimeline(),auras=new CombatAuras(timeline),e={auras};
    const rank=elementalDevastationRank({classId:'shaman',talents:{222:r}});assert.equal(rank,r);
    const crit={actorId:'p',landed:true,critical:true,school:'physical',hand:'mainhand'};
    assert.equal(applyElementalDevastation(e,'p',{...crit,critical:false},rank),false,'non-crit');
    assert.equal(applyElementalDevastation(e,'p',{...crit,landed:false},rank),false,'miss');
    assert.equal(applyElementalDevastation(e,'p',{...crit,school:'fire'},rank),false,'spell');
    assert.equal(applyElementalDevastation(e,'p',{...crit,actorId:'other'},rank),false,'other actor');
    assert.equal(auras.stat('p','spellHitDeltaPct',0),0,'nothing before the trigger');
    assert.equal(applyElementalDevastation(e,'p',crit,rank),true);
    near(auras.stat('p','spellHitDeltaPct',0),t.rankParameters[1][r-1],'spell hit rank '+r);
    timeline.runUntil(9999);near(auras.stat('p','spellHitDeltaPct',0),t.rankParameters[1][r-1],'still active at 9.999 s');
    timeline.runUntil(10000);near(auras.stat('p','spellHitDeltaPct',0),0,'expired at 10 s');
  }
});

// Compiled-rank checks: the real rank compiler runs with the talent at every rank and the compiled action is compared with the published value.
const compiledRank=(classId,abilityName)=>{const a=compiledAbilities(classId).find(x=>x.name===abilityName);assert.ok(a,`${classId} ${abilityName} has no compiled reference rank`);return a.rank;};
test('Talent 454 Illumination: a critical Flash of Light, Holy Light or Holy Shock heal refunds the published percentage of the spell mana cost at every rank',()=>{
  const t=talentData('paladin').talents.find(x=>x.id===454);assert.equal(t.name,'Illumination');
  let checked=0;
  for(const name of ['Flash of Light','Holy Light','Holy Shock']){
    let rank;try{rank=compiledRank('paladin',name);}catch{continue;}
    let base;try{base=compile('paladin',rank,{});}catch{continue;}
    const cost=base.costs.find(c=>c.resource==='mana')?.amount;if(!(cost>0))continue;
    const refund=a=>a.effects.find(e=>e.kind==='resource'&&e.when==='critical'&&e.resource==='mana')?.delta??0;
    near(refund(base),0,name+' without talent');
    for(let r=1;r<=t.maxRanks;r++){near(refund(compile('paladin',rank,{454:r})),cost*t.rankParameters[0][r-1]/100,`${name} rank ${r}`);checked++;}
  }
  assert.ok(checked>=t.maxRanks,'at least one healing spell must compile so the talent is actually exercised');
});
test('Talent 30 Shatter: non-physical damage against frozen targets gains the published critical chance at every rank',()=>{
  const t=talentData('mage').talents.find(x=>x.id===30);assert.equal(t.name,'Shatter');
  let checked=0;
  for(const {rank,name} of compiledAbilities('mage')){
    let base;try{base=compile('mage',rank,{});}catch{continue;}
    const dmg=a=>a.effects.filter(e=>e.kind==='damage'&&e.school!=='physical');
    if(!dmg(base).length)continue;
    assert.ok(dmg(base).every(e=>e.frozenCritBonusPct===undefined),name+' without talent');
    for(let r=1;r<=t.maxRanks;r++){const a=compile('mage',rank,{30:r});assert.ok(dmg(a).every(e=>e.frozenCritBonusPct===t.rankParameters[0][r-1]),`${name} rank ${r}`);checked++;}
    break;
  }
  assert.ok(checked===t.maxRanks,'a non-physical mage damage ability must compile');
});

// Paladin defence runtime with real timeline, auras and resources; only the random source and unit liveness are stubbed.
const paladin=talentData('paladin'),paladinTalent=id=>{const t=paladin.talents.find(x=>x.id===id);assert.ok(t);return t;};
function defenceRig(talents,reckoning=null,rolls=[]){
  const timeline=new CombatTimeline(),auras=new CombatAuras(timeline),resources=new CombatResources(timeline,{mana:{current:0,max:1000}});
  const queue=[...rolls],log=[];
  const e={timeline,auras,resources,random:()=>queue.length?queue.shift():.999999,unit:()=>({alive:true}),recordMechanic:(type,details)=>log.push({type,...details})};
  const runtime=createPaladinDefenseRuntime([],'p',600000,{},{hasShield:true,specializationRank:0,redoubtRank:0,reckoningRank:0,...talents},reckoning);
  const incoming=outcome=>runtime.afterIncoming(e,{targetId:'p',actorId:'boss',school:'physical',outcome},()=>{},()=>log.push({type:'extra-attack'}));
  return {timeline,auras,resources,e,runtime,log,incoming,push:(...v)=>queue.push(...v)};
}
test('Talent 468 Shield Specialization: block value factor and mana-on-block chance follow rankParameters at every rank; 2% of maximum mana; 5 second internal cooldown',()=>{
  const t=paladinTalent(468);assert.equal(t.name,'Shield Specialization');
  for(let r=1;r<=t.maxRanks;r++){
    const chance=t.rankParameters[1][r-1]/100;
    const rig=defenceRig({specializationRank:r});
    near(rig.runtime.calculatedDefence(rig.e,{targetId:'p',school:'physical'}).blockValueFactor,1+t.rankParameters[0][r-1]/100,'block value rank '+r);
    // A roll just below the chance triggers (unless the chance is 100%, where any roll below 1 does); a roll at the chance does not.
    if(chance<1){const miss=defenceRig({specializationRank:r},null,[chance]);miss.incoming('block');near(miss.resources.snapshot().mana.current,0,'roll equal to chance rank '+r);}
    const hit=defenceRig({specializationRank:r},null,[Math.max(0,chance-1e-9),0,0]);
    hit.incoming('block');near(hit.resources.snapshot().mana.current,20,'2% of 1000 mana, rank '+r);
    hit.timeline.runUntil(4999);hit.incoming('block');near(hit.resources.snapshot().mana.current,20,'internal cooldown holds until 5 s');
    hit.timeline.runUntil(5000);hit.incoming('block');near(hit.resources.snapshot().mana.current,40,'procs again at 5 s');
    const nonBlock=defenceRig({specializationRank:r},null,[0]);nonBlock.incoming('hit');near(nonBlock.resources.snapshot().mana.current,0,'only blocks restore mana');
  }
});
test('Talent 474 Reckoning: after a block the extra attack chance equals rankParameters[0][rank-1] percent, and only blocks trigger it',()=>{
  const t=paladinTalent(474);assert.equal(t.name,'Reckoning');
  const policy={kind:'immediate-mainhand',procSeals:false,maxRangeYards:5};
  for(let r=1;r<=t.maxRanks;r++){
    const chance=t.rankParameters[0][r-1]/100;
    const extra=roll=>{const rig=defenceRig({reckoningRank:r},policy,[roll]);rig.incoming('block');return rig.log.filter(x=>x.type==='extra-attack').length;};
    assert.equal(extra(chance-1e-6),1,'just below the chance, rank '+r);
    assert.equal(extra(chance+1e-6),0,'just above the chance, rank '+r);
    const noBlock=defenceRig({reckoningRank:r},policy,[0]);noBlock.incoming('hit');assert.equal(noBlock.log.filter(x=>x.type==='extra-attack').length,0,'a hit is not a block, rank '+r);
  }
});
test('Talent 462 Redoubt: melee/physical hits against the owner have the published chance to grant the published block chance for 10 seconds or 5 blocks',()=>{
  const t=paladinTalent(462);assert.equal(t.name,'Redoubt');
  for(let r=1;r<=t.maxRanks;r++){
    const chance=t.rankParameters[0][r-1]/100,bonus=t.rankParameters[1][r-1];
    const blockBonus=rig=>rig.runtime.calculatedDefence(rig.e,{targetId:'p',school:'physical'}).blockBonusPct;
    const rig=defenceRig({redoubtRank:r},null,[chance+1e-6]);rig.incoming('hit');near(blockBonus(rig),0,'a roll just above the chance does not trigger, rank '+r);
    const on=defenceRig({redoubtRank:r},null,[chance-1e-6]);on.incoming('hit');near(blockBonus(on),bonus,'block bonus rank '+r);
    const aura=on.auras.active('p','buff').find(a=>a.id==='paladin:redoubt');assert.equal(aura.stacks,5);assert.equal(aura.expiresAt-aura.appliedAt,10000);
    on.timeline.runUntil(9999);near(blockBonus(on),bonus,'active at 9.999 s');on.timeline.runUntil(10000);near(blockBonus(on),0,'expired at 10 s');
    const blocks=defenceRig({redoubtRank:r},null,[chance-1e-6,.999999,.999999,.999999,.999999,.999999]);blocks.incoming('hit');
    for(let k=1;k<=5;k++){near(blockBonus(blocks),bonus,'charge '+k);blocks.incoming('block');}
    near(blockBonus(blocks),0,'five blocks consume the aura');
  }
});

// Feral ranks need an explicit paw model; these are synthetic verification inputs, not observations.
const pawModel=form=>({form,provenance:'synthetic verification input',min:30,max:50,speedSeconds:1,intervalSeconds:1,skill:300,critPct:20,hitPct:100,targetDodgePct:5,glanceMultiplier:.9,glanceChancePct:20});
test('Talent 272 Open Wounds: Rip damage and the Claw bonus per active owned bleed follow rankParameters at every rank',()=>{
  const t=talentData('druid').talents.find(x=>x.id===272);assert.equal(t.name,'Open Wounds');
  const feral=name=>compiledAbilities('druid').find(x=>x.name===name).rank;
  const cat=(rank,talents)=>compile('druid',rank,talents,{form:'Cat'},{feralModel:pawModel('Cat')});
  const rip=feral('Rip'),claw=feral('Claw');
  const base={rip:cat(rip,{}),claw:cat(claw,{})};
  near(base.rip.effects[0].formula.multiplier,1,'Rip without talent');assert.equal(base.claw.effects[0].ownedBleedBonus,undefined);
  for(let r=1;r<=t.maxRanks;r++){
    near(cat(rip,{272:r}).effects[0].formula.multiplier,1+t.rankParameters[0][r-1]/100,'Rip rank '+r);
    const bonus=cat(claw,{272:r}).effects[0].ownedBleedBonus;
    near(bonus.fraction,t.rankParameters[1][r-1]/100,'Claw per bleed rank '+r);
    assert.deepEqual(bonus.names,['Rake','Rip','Pounce']);
  }
});

// Elemental shield runtime with real timeline, auras and resources; only the random source and unit liveness are stubbed.
const shaman=talentData('shaman'),shamanTalent=id=>{const t=shaman.talents.find(x=>x.id===id);assert.ok(t);return t;};
const shieldModel=(kind,extra={})=>({durationMs:600000,charges:3,internalCooldownMs:1000,triggerSchools:['physical','fire'],damageBasis:'effective',chance:1,amount:100,apCoefficient:0,spellPowerCoefficient:0,mitigation:0,flatReduction:0,threat:null,consume:'activation',kind,outcomes:kind==='water'?null:[{name:'hit',probability:1,multiplier:1,landed:true}],...extra});
function shieldRig(talents,extra={},rolls=[]){
  const timeline=new CombatTimeline(),auras=new CombatAuras(timeline),resources=new CombatResources(timeline,{mana:{current:0,max:100000}});
  const queue=[...rolls],log=[];
  const e={timeline,auras,resources,random:()=>queue.length?queue.shift():.999999,unit:()=>({alive:true}),recordMechanic:(type,details)=>log.push({type,...details})};
  const compiled=compileElementalShield({talents},{abilityId:'shaman:water-shield'},shieldModel('water',extra));
  const runtime=createElementalShieldRuntime(new Map([['water',compiled]]),'p',{attackPower:100,healingPower:100,nature:100},['boss'],600000);
  const aura=()=>auras.active('p','buff').find(a=>a.id==='water');
  return {timeline,auras,resources,e,log,runtime,compiled,aura,mana:()=>resources.snapshot().mana.current,push:(...v)=>queue.push(...v)};
}
test('Talent 255 Stable Shields: shield charges rise by the published amount and the cooldown between activations by the published seconds, at every rank, for every shield',()=>{
  const t=shamanTalent(255);assert.equal(t.name,'Stable Shields');
  for(let r=1;r<=t.maxRanks;r++){
    const m=t.descriptions[r-1].match(/number of charges of your shield spells by (\d+), but increases the cooldown between activations by (\d+) sec/i);
    assert.ok(m,'description rank '+r);assert.equal(Number(m[1]),t.rankParameters[0][r-1]);
    for(const kind of ['water','lightning']){
      const base=compileElementalShield({talents:{}},{abilityId:`shaman:${kind}-shield`},shieldModel(kind)),withTalent=compileElementalShield({talents:{255:r}},{abilityId:`shaman:${kind}-shield`},shieldModel(kind));
      assert.equal(withTalent.charges-base.charges,t.rankParameters[0][r-1],`${kind} charges rank ${r}`);
      assert.equal(withTalent.internalCooldownMs-base.internalCooldownMs,Number(m[2])*1000,`${kind} cooldown rank ${r}`);
    }
    const earth=compileElementalShield({talents:{255:r}},{abilityId:'shaman:earth-shield'},shieldModel('earth'));
    assert.equal(earth.charges,3+t.rankParameters[0][r-1],'Earth Shield gets the same bonus');
  }
});
test('Talent 245 Improved Water Shield: mana every 5 seconds and the regeneration bonus per active charge equal the published values at every rank',()=>{
  const t=shamanTalent(245);assert.equal(t.name,'Improved Water Shield');
  for(let r=1;r<=t.maxRanks;r++){
    const m=t.descriptions[r-1].match(/restore (\d+) Mana every (\d+) sec.*regeneration is increased by ([\d.]+)% for each active Water Shield globe/i);
    assert.ok(m,'description rank '+r);assert.equal(Number(m[1]),t.rankParameters[0][r-1]);assert.equal(Number(m[3]),t.rankParameters[1][r-1]);assert.equal(Number(m[2]),5);
    const rig=shieldRig({245:r});rig.runtime.activate(rig.e,'water');
    rig.timeline.runUntil(4999);assert.equal(rig.mana(),0,'nothing before 5 s');
    rig.timeline.runUntil(5000);assert.equal(rig.mana(),t.rankParameters[0][r-1],'first tick rank '+r);
    rig.timeline.runUntil(10000);assert.equal(rig.mana(),2*t.rankParameters[0][r-1],'second tick');
    const before=rig.mana();rig.runtime.manaRegen(rig.e,50);
    near(rig.mana()-before,50*t.rankParameters[1][r-1]/100*3,`regeneration bonus with 3 charges rank ${r}`);
    const none=shieldRig({});none.runtime.activate(none.e,'water');none.timeline.runUntil(10000);none.runtime.manaRegen(none.e,50);assert.equal(none.mana(),0,'no talent: no mana, no bonus');
  }
});
test('Talent 248 Undertow: Healing Wave and Lesser Healing Wave have the published chance to restore a charge, or consume one at maximum charges',()=>{
  const t=shamanTalent(248);assert.equal(t.name,'Undertow');
  for(let r=1;r<=t.maxRanks;r++){
    const chance=t.rankParameters[0][r-1]/100,key={id:'water',targetId:'p',ownerId:'p',kind:'buff'};
    const fresh=(roll)=>{const rig=shieldRig({248:r},{undertowPolicy:'consume-only'},[roll]);rig.runtime.activate(rig.e,'water');rig.auras.consume(key,1);return rig;};
    const hit=fresh(chance-1e-6);hit.runtime.onAction(hit.e,'shaman:healing-wave',[],true);assert.equal(hit.aura().stacks,3,'a charge is restored, rank '+r);
    const miss=fresh(chance+1e-6);miss.runtime.onAction(miss.e,'shaman:healing-wave',[],true);assert.equal(miss.aura().stacks,2,'no restore above the chance');
    const lesser=fresh(chance-1e-6);lesser.runtime.onAction(lesser.e,'shaman:lesser-healing-wave',[],true);assert.equal(lesser.aura().stacks,3,'Lesser Healing Wave too');
    const other=fresh(0);other.runtime.onAction(other.e,'shaman:chain-heal',[],true);assert.equal(other.aura().stacks,2,'other spells do nothing');
    const missed=fresh(0);missed.runtime.onAction(missed.e,'shaman:healing-wave',[],false);assert.equal(missed.aura().stacks,2,'a spell that did not land does nothing');
    const full=shieldRig({248:r},{undertowPolicy:'consume-only'},[chance-1e-6]);full.runtime.activate(full.e,'water');full.runtime.onAction(full.e,'shaman:healing-wave',[],true);
    assert.equal(full.aura().stacks,2,'at maximum charges the effect consumes one instead');
  }
});
test('Talent 308 Natural Shapeshifter: Powershift mana cost is reduced by the published percentage at every rank (Powershift is the only shapeshift the engine casts)',()=>{
  const t=talentData('druid').talents.find(x=>x.id===308);assert.equal(t.name,'Natural Shapeshifter');
  const base=powershiftMana({baseMana:1000,shapeshifterRank:0});
  for(let r=1;r<=t.maxRanks;r++)near(powershiftMana({baseMana:1000,shapeshifterRank:r}),base*(1-t.rankParameters[0][r-1]/100),'rank '+r);
});

// ---- batch 2 sweeps: Improved Soul Fire, Improved Expose Armor, Frostbite -------------------------------------------
const warlockData=talentData('warlock'),rogueData=talentData('rogue'),mageData=talentData('mage');
test('Talent 332 Improved Soul Fire: Soul Shard refund chance per rank, +10% Fire damage for 30 seconds from the description, only after Soul Fire',()=>{
  const t=warlockData.talents.find(x=>x.id===332);assert.equal(t.name,'Improved Soul Fire');
  for(let rank=1;rank<=t.maxRanks;rank++){
    const m=t.descriptions[rank-1].match(/has a (\d+)% chance to refund a Soul Shard and increase your Fire damage by (\d+)% for (\d+) sec/i);
    assert.ok(m,'description rank '+rank);assert.equal(Number(m[1]),t.rankParameters[0][rank-1]);
    const chance=t.rankParameters[0][rank-1]/100,model={bagChance:0,payment:'cast-start',min:1,max:1,improvedSoulFireRank:rank,fireBuffTiming:'after-damage',refundOverlap:'independent-refunds'};
    const make=roll=>{const timeline=new CombatTimeline(),auras=new CombatAuras(timeline),resources=new CombatResources(timeline,{soulShards:{current:0,max:32}});const log=[];return {timeline,auras,resources,log,e:{timeline,auras,resources,random:()=>roll,recordMechanic:(type,d)=>log.push({type,...d})}};};
    const fire=roll=>{const r=make(roll);const improved=completeShardSpell(r.e,'p',model,'warlock:soul-fire');if(improved)applySoulFireBuff(r.e,'p');return {r,improved};};
    if(chance<1){const miss=fire(chance+1e-6);assert.equal(miss.improved,false);assert.equal(miss.r.resources.snapshot().soulShards.current,0);}
    const hit=fire(Math.max(0,chance-1e-6));assert.equal(hit.improved,true,'rank '+rank);assert.equal(hit.r.resources.snapshot().soulShards.current,1,'one Soul Shard refunded');
    near(hit.r.auras.stat('p','improvedSoulFireDamageFactor',1),1+Number(m[2])/100,'+10% Fire damage');
    hit.r.timeline.runUntil(Number(m[3])*1000-1);near(hit.r.auras.stat('p','improvedSoulFireDamageFactor',1),1+Number(m[2])/100,'active until 30 s');
    hit.r.timeline.runUntil(Number(m[3])*1000);near(hit.r.auras.stat('p','improvedSoulFireDamageFactor',1),1,'expired at 30 s');
    const other=make(0);assert.equal(completeShardSpell(other.e,'p',model,'warlock:shadowburn'),false,'only Soul Fire');
  }
});
test('Talent 147 Improved Expose Armor: the armour reduction of every combo point value rises by the published percentage at every rank',()=>{
  const t=rogueData.talents.find(x=>x.id===147);assert.equal(t.name,'Improved Expose Armor');
  const armour=[80,160,240,320,400],policy={exposeModel:{outcomes:[{name:'hit',probability:1,multiplier:1,landed:true}],armourByCombo:armour,durationMs:30000}};
  const compileWith=rank=>{const b=newBuild('rogue');b.talents=rank?{147:rank}:{};return compileExposeArmor(b,{},policy);};
  assert.deepEqual(compileWith(0).armourByCombo,armour);
  for(let rank=1;rank<=t.maxRanks;rank++){
    const m=t.descriptions[rank-1].match(/Increases the armor reduced by your Expose Armor ability by (\d+)%/i);assert.ok(m,'description rank '+rank);assert.equal(Number(m[1]),t.rankParameters[0][rank-1]);
    compileWith(rank).armourByCombo.forEach((v,i)=>near(v,armour[i]*(1+t.rankParameters[0][rank-1]/100),`combo ${i+1} rank ${rank}`));
  }
});
test('Talent 22 Frostbite: Chill abilities that land freeze the target for 5 seconds with the published chance at every rank, and nothing else does',()=>{
  const t=mageData.talents.find(x=>x.id===22);assert.equal(t.name,'Frostbite');
  const base={baseHealth:100,tickDamage:10,coefficient:0,shatterChancePct:0,shatterMitigation:0,shatterBasis:'effective',interruptOnShatter:false,rootDuration:'effective-channel',recastDuringRoot:false,flashFreezeDurationMs:1000,flashRank:0,chillAbilityIds:['mage:frostbolt'],frostbiteBreakChancePct:0,permanentImmuneTargets:[],temporaryImmuneTargets:[]};
  for(let rank=1;rank<=t.maxRanks;rank++){
    const m=t.descriptions[rank-1].match(/Chill effects a (\d+)% chance to freeze the target for (\d+) sec/i);assert.ok(m,'description rank '+rank);assert.equal(Number(m[1]),t.rankParameters[0][rank-1]);
    const chance=t.rankParameters[0][rank-1]/100;
    const run=(roll,ability='mage:frostbolt',hit={landed:true},alive=true)=>{const timeline=new CombatTimeline(),auras=new CombatAuras(timeline);attemptFrostbite({timeline,auras,random:()=>roll,unit:()=>({alive}),recordMechanic:()=>{}},'p','boss',{...base,frostbiteRank:rank},ability,hit);return {timeline,auras,frozen:()=>auras.stat('boss','frozen',0)};};
    const hit=run(chance-1e-6);assert.equal(hit.frozen(),1,'frozen, rank '+rank);hit.timeline.runUntil(Number(m[2])*1000-1);assert.equal(hit.frozen(),1);hit.timeline.runUntil(Number(m[2])*1000);assert.equal(hit.frozen(),0,'thaws at 5 s');
    assert.equal(run(chance+1e-6).frozen(),0,'roll above the chance');
    assert.equal(run(0,'mage:fireball').frozen(),0,'not a Chill ability');assert.equal(run(0,'mage:frostbolt',{landed:false}).frozen(),0,'a miss does not freeze');assert.equal(run(0,'mage:frostbolt',{landed:true},false).frozen(),0,'a dead target');
  }
});

// ---- cast procs: Hot Streak and Nightfall (plan per rank from the description, runtime consumption with the chance forced to 1) ----
const procHit=[{name:'hit',probability:1,multiplier:1,landed:true}],procCrit=[{name:'crit',probability:1,multiplier:2,landed:true,critical:true}];
const procEffect=(outcomes,school)=>({kind:'damage',when:'always',school,formula:{min:100,max:100,terms:[],multiplier:1},outcomes,mitigation:0,flatReduction:0,threat:null});
const procAction=(abilityId,spellId,effects,other={})=>({abilityId,spellId,rank:1,learnLevel:1,source:'fixture',evidenceStatus:'synthetic',actorId:'p',kind:'cast',castMs:2500,gcdMs:1500,cooldownMs:0,sharedCooldown:null,costs:[{resource:'mana',amount:100}],targets:['enemy'],minRangeYards:0,maxRangeYards:30,position:null,comboRequired:null,requiredContext:null,effects,...other});
const procScene={mode:'research',provenance:'synthetic cast proc fixture',level:60,seed:1,durationMs:6000,decisionIntervalMs:100,pools:{mana:{current:100,max:100}},units:[{id:'p',maxHealth:1000},{id:'boss',maxHealth:100000}],playerId:'p',primaryId:'boss',targetIds:['boss'],allyIds:[],stats:{p:{}},classContext:{},geometry:{p:{boss:{distance:10,position:'behind'}}},autos:[],regeneration:[]};

test('Talent 15 Hot Streak: Fireball and Fire Blast crits grant stacks at the published chance, 1 second per stack off the next Pyroblast, five stacks, 3 minutes',()=>{
  const t=mageData.talents.find(x=>x.id===15);assert.equal(t.name,'Hot Streak');
  const fireBlast=procAction('mage:fire-blast',10199,[procEffect(procCrit,'fire')],{kind:'instant',castMs:0,gcdMs:1000,costs:[{resource:'mana',amount:0}]});
  const fireball=procAction('mage:fireball',10151,[procEffect(procHit,'fire')],{costs:[{resource:'mana',amount:0}]});
  const pyroblast=procAction('mage:pyroblast',18809,[procEffect(procHit,'fire')],{castMs:6000,costs:[{resource:'mana',amount:0}]});
  for(let rank=1;rank<=t.maxRanks;rank++){
    const m=t.descriptions[rank-1].match(/Fireball and Fire Blast critical strikes a (\d+)% chance to grant Hot Streak, reducing the cast time of your next Pyroblast by (\d+) sec per stack for (\d+) min\. Stacks up to (\d+) times/i);
    assert.ok(m,'description rank '+rank);assert.equal(Number(m[1]),t.rankParameters[0][rank-1]);
    const [proc,...extra]=buildCastProcs({classId:'mage',talents:{15:rank}},[fireBlast,fireball,pyroblast]).procs;
    assert.equal(extra.length,0);
    near(proc.chance,t.rankParameters[0][rank-1]/100,'chance rank '+rank);
    assert.deepEqual([proc.castReductionMsPerStack,proc.durationMs,proc.maxStacks],[Number(m[2])*1000,Number(m[3])*60000,Number(m[4])]);
    assert.deepEqual([proc.trigger,proc.consumerId,[...proc.triggerAbilityIds].sort()],['critical','mage:pyroblast',['mage:fire-blast','mage:fireball']]);
    // runtime with a certain chance: Fire Blast crits stack the aura and the next Pyroblast starts 1 s shorter per stack, capped at 5
    const certain=buildCastProcs({classId:'mage',talents:{15:rank}},[fireBlast,pyroblast]).procs.map(p=>({...p,chance:1}));
    const r=createExplicitClassEncounter({...procScene,classId:'mage',durationMs:8500,actions:[fireBlast,pyroblast],castProcs:certain,rows:[{ability:'Pyroblast',target:'primary',conditions:[{metric:'buffStacks',operator:'>=',value:5,aura:'Hot Streak'},{metric:'combatTime',operator:'>=',value:6}]},{ability:'Fire Blast',target:'primary',conditions:[]}]}).run();
    assert.equal(r.events.find(e=>e.type==='action-start'&&e.ability==='Pyroblast').castMs,6000-5*Number(m[2])*1000,'five stacks cut 5 s from 6 s, rank '+rank);
  }
});

test('Talent 347 Nightfall: Corruption, Dark Harvest and Drain ticks have the published chance to make the next Shadow Bolt instant and guaranteed, at every rank',()=>{
  const t=talentData('warlock').talents.find(x=>x.id===347);assert.equal(t.name,'Nightfall');
  const dot={...procEffect(procHit,'shadow'),kind:'periodic-damage',durationMs:6000,intervalMs:2000,refresh:'restart',tickAtExpiry:true,snapshot:'snapshot',applicationOutcomes:procHit,auraName:'Corruption'};
  const corruption=procAction('warlock:corruption',11672,[dot],{kind:'instant',castMs:0,costs:[{resource:'mana',amount:10}],cooldownMs:60000});
  const bolt=procAction('warlock:shadow-bolt',11661,[{...procEffect([{name:'miss',probability:.999,multiplier:0,landed:false},{name:'hit',probability:.001,multiplier:1,landed:true}],'shadow')}],{castMs:3000,costs:[{resource:'mana',amount:10}]});
  const everyTrigger=['warlock:dark-harvest','warlock:drain-life','warlock:drain-soul','warlock:drain-mana'].map((id,i)=>procAction(id,1000+i,[procEffect(procHit,'shadow')],{kind:'instant',castMs:0}));
  for(let rank=1;rank<=t.maxRanks;rank++){
    const m=t.descriptions[rank-1].match(/Corruption, Dark Harvest and Drain spells a (\d+)% chance to cause you to enter a Shadow Trance state after damaging the opponent\.\s+The Shadow Trance state reduces the casting time of your next Shadow Bolt spell by (\d+)% and makes it guaranteed to land/i);
    assert.ok(m,'description rank '+rank);assert.equal(Number(m[1]),t.rankParameters[0][rank-1]);
    const policy=buildCastProcs({classId:'warlock',talents:{347:rank}},[corruption,bolt,...everyTrigger],{nightfall:{durationMs:10000}}).procs;
    assert.equal(policy.length,1);const proc=policy[0];
    near(proc.chance,t.rankParameters[0][rank-1]/100,'chance rank '+rank);
    assert.deepEqual([proc.instant,Number(m[2]),proc.guaranteeHit,proc.consumerId,proc.trigger],[true,100,true,'warlock:shadow-bolt','landed'],'100% cast time reduction is an instant, guaranteed Shadow Bolt');
    assert.deepEqual([...proc.triggerAbilityIds].sort(),['warlock:corruption','warlock:dark-harvest','warlock:drain-life','warlock:drain-mana','warlock:drain-soul'],'Corruption, Dark Harvest and the Drain spells');
    assert.deepEqual(proc.triggerKinds,['damage','periodic-damage']);
    assert.equal(proc.durationMs,10000,'the duration is an explicit policy input: the description states none');
    // without the explicit duration the proc is omitted, not guessed
    assert.deepEqual(buildCastProcs({classId:'warlock',talents:{347:rank}},[corruption,bolt]).procs,[]);
    assert.throws(()=>buildCastProcs({classId:'warlock',talents:{347:rank}},[corruption,bolt],{},{requireComplete:true}),/explicit Shadow Trance duration/);
    // runtime with a certain chance: Corruption ticks grant Shadow Trance; the next two Shadow Bolts are instant
    const r=createExplicitClassEncounter({...procScene,classId:'warlock',actions:[corruption,bolt],castProcs:buildCastProcs({classId:'warlock',talents:{347:rank}},[corruption,bolt],{nightfall:{durationMs:10000}}).procs.map(p=>({...p,chance:1})),rows:[{ability:'Shadow Bolt',target:'primary',conditions:[{metric:'selfBuffActive',operator:'=',value:1,aura:'Shadow Trance'}]},{ability:'Corruption',target:'primary',conditions:[]}]}).run();
    assert.deepEqual(r.events.filter(e=>e.type==='action-start'&&e.ability==='Shadow Bolt').map(e=>[e.time,e.castMs]),[[2000,0],[4000,0]],'instant bolts, rank '+rank);
    assert.equal(r.events.filter(e=>e.type==='damage'&&e.source==='Shadow Bolt').length,2,'a guaranteed hit despite a 99.9% miss table');
  }
});

test('every VERIFIED_COMBAT_HOOKS entry names an existing test file that contains a test titled "Talent <id> <name>:"',()=>{
  const classTalents=['warrior','paladin','hunter','rogue','priest','shaman','mage','warlock','druid'].flatMap(c=>talentData(c).talents.map(t=>({id:t.id,name:t.name})));
  for(const [id,why] of Object.entries(VERIFIED_COMBAT_HOOKS)){
    const file=why.match(/^(tests\/[^\s]+\.test\.mjs)/)?.[1];assert.ok(file,`talent ${id} must start its entry with a test path`);
    const source=readFileSync(new URL('../../'+file,import.meta.url),'utf8');
    const talent=classTalents.find(t=>String(t.id)===id);assert.ok(talent,'unknown talent '+id);
    assert.ok(source.includes(`Talent ${id} ${talent.name}:`),`${file} has no test titled "Talent ${id} ${talent.name}:"`);
  }
});
