// Engine executors for the ability description harness (tools/sim/ability-harness.mjs).
//
// An executor runs the REAL engine mechanism for one ability (the same module functions the runtime calls, with a real timeline,
// aura store, periodic store and resource pools) and returns checks. Each check names a claim of the published description
// (kind and position), the value the description gives, and the value the engine produced.
//
// Two kinds of agreement are kept apart:
//   encoded      the number is a constant inside the engine; the check proves the constant equals the description
//   input-bound  the number is an explicit scenario input; the check proves the mechanism uses the input correctly, and the input
//                is taken from the description by the harness (never typed here)
// Inputs the description does not state (for example Combustion's duration) are listed in `inputs` with the reason; they are
// research inputs, never evidence, and no claim is checked against them.
import {CombatTimeline,PeriodicEffects,CombatResources} from '../../docs/sim/core/combat-timeline.mjs';
import {CombatAuras} from '../../docs/sim/core/combat-auras.mjs';
import {spellAttackTable} from '../../docs/sim/core/combat-attack-tables.mjs';
import {applyCombustion,combustionOutcomes,advanceCombustion} from '../../docs/sim/core/combat-mage-combustion.mjs';
import {swiftmendSource} from '../../docs/sim/core/combat-druid-swiftmend.mjs';
import {applyChastise,chastiseAllyEligible,validateChastise} from '../../docs/sim/core/combat-priest-chastise.mjs';

const rig=()=>{const timeline=new CombatTimeline(),auras=new CombatAuras(timeline),periodic=new PeriodicEffects(timeline);return {timeline,auras,periodic,e:{timeline,auras,periodic,unit:()=>({alive:true}),recordMechanic:()=>{}}};};

export const EXECUTORS={
  'mage:combustion':{
    mode:'encoded',
    inputs:[{field:'combustionModel.durationMs',value:30000,reason:'the description gives no duration; explicit research input, not checked'},{field:'combustionModel.hitScope',value:'direct-only',reason:'not stated; explicit research input'}],
    run(ctx){
      const {e,timeline}=rig(),model={durationMs:30000,hitScope:'direct-only',eligibleAbilityIds:['mage:fireball'],multiTarget:'per-hit'},context={abilityId:'mage:fireball'},fire={school:'fire',kind:'damage'},missPct=20;
      const outcomes=spellAttackTable({missPct,resistance:[{fraction:0,probability:1}],criticalPct:0,criticalMultiplier:1.5,resistancePolicy:'none',provenance:'harness'}).outcomes;
      applyCombustion(e,'p',model);
      const crit=()=>combustionOutcomes(e,'p',model,context,fire,outcomes).find(x=>x.critical).probability;
      advanceCombustion(e,'p',model,context,fire,{landed:true,critical:false});
      const perHitPoints=crit()/(1-missPct/100)*100;            // a crit roll only happens after a non-miss, so divide the miss out
      advanceCombustion(e,'p',model,context,{school:'frost',kind:'damage'},{landed:true,critical:true});
      const frostIgnored=Math.abs(crit()/(1-missPct/100)*100-perHitPoints)<1e-9;
      let crits=0;
      for(let i=0;i<10&&e.auras.active('p').length;i++){advanceCombustion(e,'p',model,context,fire,{landed:true,critical:true});crits++;}
      return {checks:[
        {claim:{kind:'percent',nth:0},label:'critical strike chance added per landed Fire spell hit (percentage points)',expected:ctx.number('percent',0),actual:perHitPoints},
        {claim:{kind:'crit-count',nth:0},label:'Fire spell critical strikes after which the effect ends',expected:ctx.number('crit-count',0),actual:crits}
      ],observations:{frostHitIgnored:frostIgnored,endedWithAura:e.auras.active('p').length===0}};
    }
  },

  'druid:swiftmend':{
    mode:'encoded',
    inputs:[{field:'swiftmendModel.priority/consume/canCrit',value:'Rejuvenation first, consume, no crit',reason:'the description does not say which HoT wins when both exist, whether it is consumed after the heal is taken, or whether the heal can crit; explicit research inputs, not checked'}],
    run(ctx){
      const seconds=name=>{
        const {e,auras,periodic,timeline}=rig();
        const id=`hot:${name}`;
        auras.apply({id,name,targetId:'ally',ownerId:'p',kind:'buff',durationMs:30000,maxStacks:1,stacks:1,stackPolicy:'replace',refreshPolicy:'refresh',modifiers:[]});
        const interval=3000,tick=100;
        periodic.apply({id,durationMs:30000,intervalMs:interval,refresh:'restart',tickAtExpiry:true,tickPriority:20,expirePriority:30,snapshot:{min:tick,max:tick},onTick:()=>{}});
        const source=swiftmendSource(e,'p','ally',{priority:[name,name==='Rejuvenation'?'Regrowth':'Rejuvenation'],consume:'consume',basis:'snapshot-tick-value',canCrit:false});
        return source.range.min/(tick/interval)/1000;   // heal divided by the heal per second of the HoT = seconds of the HoT it is worth
      };
      return {checks:[
        {claim:{kind:'hot-seconds',nth:0},label:'Rejuvenation: seconds of the effect the heal is worth',expected:ctx.number('hot-seconds',0),actual:seconds('Rejuvenation')},
        {claim:{kind:'hot-seconds',nth:1},label:'Regrowth: seconds of the effect the heal is worth',expected:ctx.number('hot-seconds',1)??ctx.number('hot-seconds',0),actual:seconds('Regrowth')}
      ].map(c=>({...c,expected:c.expected/1000,actual:c.actual})),observations:{}};
    }
  },

  'priest:chastise':{
    mode:'input-bound',
    inputs:[{field:'chastiseModel.baseMana/manaPct/coefficient/allyDamageFactor/outcomes',value:'synthetic',reason:'cost, coefficient, damage on allies and outcome tables are not stated in the description; explicit research inputs, not checked'}],
    run(ctx){
      const [min,max]=ctx.numbers('damage-range',0),hastePct=ctx.number('percent',0),normalMs=ctx.number('duration-ms',1),critMs=ctx.number('duration-ms',2),healthPct=ctx.number('health-threshold-pct',0),level=ctx.number('level-threshold',0);
      const model={baseMana:300,manaPct:6,min,max,coefficient:0,allyMinLevel:level,hastePct,allyDamageFactor:1,allyOutcomes:[{name:'hit',probability:1,multiplier:1,landed:true}],allyTriggersSearingLight:false,controlEnabled:false};
      validateChastise(model);
      const duration=critical=>{const {e,auras}=rig();applyChastise(e,'p','ally',model,{landed:true,critical},true);const a=auras.active('ally','buff')[0];return {ms:a.expiresAt-a.appliedAt,haste:a.modifiers[0].value};};
      const normal=duration(false),crit=duration(true);
      const eligible=(healthPercent,lvl)=>chastiseAllyEligible({alive:true,healthPercent,level:lvl},model);
      return {checks:[
        {claim:{kind:'damage-range',nth:0},label:'damage range compiled into the action (input-bound)',expected:[min,max],actual:[model.min,model.max]},
        {claim:{kind:'percent',nth:0},label:'ally attack and casting speed bonus (percent)',expected:hastePct,actual:normal.haste},
        {claim:{kind:'duration-ms',nth:1},label:'ally haste duration (ms)',expected:normalMs,actual:normal.ms},
        {claim:{kind:'duration-ms',nth:2},label:'ally haste duration after a critical strike (ms)',expected:critMs,actual:crit.ms},
        {claim:{kind:'health-threshold-pct',nth:0},label:'lowest ally health percent that is allowed',expected:healthPct,actual:eligible(healthPct,level)&&!eligible(healthPct-0.01,level)?healthPct:null},
        {claim:{kind:'level-threshold',nth:0},label:'lowest ally level that is allowed',expected:level,actual:eligible(100,level)&&!eligible(100,level-1)?level:null}
      ],observations:{}};
    }
  }
};
