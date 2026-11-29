// Raw OctoCombatCapture session -> the normalized log schema 'octosim-combat-log-v1' that
// docs/sim/core/combat-log-verification.mjs (importNormalizedCombatLog) already validates.
//
// Nothing is guessed. A line that parseCombatText does not recognise goes to `rejected` verbatim and the log is not complete.
// The combat text carries only what the client prints: amounts are damage after resist, absorb and block, so raw equals
// effective and overkill is 0; the mitigation parts the client prints are kept as extra fields. Unit names are replaced by
// unit-1, unit-2 ... unless keepNames is set, so a log can be shared without exposing names.
import {parseCombatText} from './combat-text.mjs';

const CONTEXT_KEYS=['addon','race','class','level','client','talents','items','buffs','target'];
export function parseKeyValues(text){
  const out={};
  for(const line of String(text).split('\n')){const i=line.indexOf('=');if(i>0)out[line.slice(0,i)]=line.slice(i+1);}
  return out;
}
export function parseContext(text){
  const kv=parseKeyValues(text);
  const pairs=value=>value?value.split(';').filter(Boolean).map(x=>{const [k,v]=x.split('=');return [k,v];}):[];
  const [clientVersion,clientBuild,clientDate]=(kv.client??'').split('/');
  const [targetLevel,targetClass,targetType]=(kv.target&&kv.target!=='none'?kv.target:'').split('/');
  return {
    addon:kv.addon??null,race:kv.race??null,classId:kv.class?kv.class.toLowerCase():null,level:kv.level?Number(kv.level):null,
    clientVersion:clientVersion??null,clientBuild:clientBuild??null,clientDate:clientDate??null,
    talents:Object.fromEntries(pairs(kv.talents).map(([k,v])=>[k,Number(v)])),            // "tab.index" -> rank
    items:Object.fromEntries(pairs(kv.items).map(([k,v])=>[k,Number(v)])),                // inventory slot -> item id
    buffs:kv.buffs?kv.buffs.split(';').filter(Boolean):[],
    target:kv.target==='none'||!kv.target?null:{level:Number(targetLevel),classification:targetClass,creatureType:targetType},
    unknownKeys:Object.keys(kv).filter(k=>!CONTEXT_KEYS.includes(k))
  };
}
const num=x=>x==='?'||x===undefined?null:Number(x);
export function parseSnapshot(text){
  const kv=parseKeyValues(text),list=key=>String(kv[key]??'?').split(',').map(num);
  const stats=[1,2,3,4,5].map(i=>list('stat'+i));
  return {
    stats:{strength:stats[0],agility:stats[1],stamina:stats[2],intellect:stats[3],spirit:stats[4]},  // [base,effective,positive,negative]
    attackPower:list('attackPower'),rangedAttackPower:list('rangedAttackPower'),
    meleeCritPct:num(String(kv.meleeCrit).split(',')[0]),rangedCritPct:num(String(kv.rangedCrit).split(',')[0]),spellCritPct:num(String(kv.spellCrit).split(',')[0]),
    dodgePct:num(String(kv.dodge).split(',')[0]),parryPct:num(String(kv.parry).split(',')[0]),blockPct:num(String(kv.block).split(',')[0]),
    damage:list('damage'),speed:list('speed'),skill:list('skill'),armor:list('armor'),maxHealth:num(String(kv.health).split(',')[0]),maxPower:num(String(kv.power).split(',')[0]),powerType:num(String(kv.powerType).split(',')[0])
  };
}
export function parseSample(text){
  const [power,powerType,comboPoints,health,targetHealthPct]=String(text).split(',');
  return {power:Number(power),powerType:Number(powerType),comboPoints:Number(comboPoints),health:Number(health),targetHealthPct:targetHealthPct==='-'?null:Number(targetHealthPct)};
}

/**
 * @param session one entry of parseCombatCaptures(raw).sessions
 * @returns {{log:object,meta:object}}
 */
export function normalizeSession(session,{keepNames=false}={}){
  const ids=new Map(),unitId=name=>{
    if(name==='you'||name==='You')return 'player';
    if(keepNames)return 'unit:'+name;
    if(!ids.has(name))ids.set(name,'unit-'+(ids.size+1));return ids.get(name);
  };
  const events=[],rejected=[],actors=new Set(['player']),targets=new Set(['player']);
  const meta={context:null,marks:[],snapshots:[],samples:[],deaths:[],unknownRecords:[]};
  let durationMs=0;
  for(const r of session.records){
    durationMs=Math.max(durationMs,r.ms);
    if(r.kind==='START'||r.kind==='END')continue;
    if(r.kind==='CONTEXT'){meta.context=parseContext(r.text);continue;}
    if(r.kind==='MARK'){meta.marks.push({ms:r.ms,label:r.text});continue;}
    if(r.kind==='SNAPSHOT'){meta.snapshots.push({ms:r.ms,...parseSnapshot(r.text)});continue;}
    if(r.kind==='SAMPLE'){meta.samples.push({ms:r.ms,...parseSample(r.text)});continue;}
    if(!r.kind.startsWith('CHAT_MSG_')){meta.unknownRecords.push({ms:r.ms,kind:r.kind});continue;}
    const line=parseCombatText(r.text);
    if(!line){rejected.push({ms:r.ms,kind:r.kind,reason:'unrecognised combat text',text:r.text});continue;}
    const time=r.ms;
    if(line.kind==='death'){meta.deaths.push({ms:time,who:line.who,unit:line.who==='self'?'player':unitId(line.name)});continue;}
    if(line.kind==='aura-gain'||line.kind==='aura-fade'){
      events.push({type:'proc',time,actorId:'player',targetId:'player',source:line.name,procId:(line.kind==='aura-gain'?'aura-gain:':'aura-fade:')+line.name,...(line.kind==='aura-gain'?{stacks:line.stacks}:{})});
      continue;
    }
    if(line.kind==='power-gain'){events.push({type:'resource-change',time,actorId:'player',source:line.source,resource:line.resource,delta:line.amount,overflow:0});continue;}
    const self=line.who==='self',actor=self?'player':unitId(line.attacker),target=self?unitId(line.target??'you'):'player';
    actors.add(actor);targets.add(target);
    if(line.kind==='avoid'){
      events.push({type:'attack-result',time,actorId:actor,targetId:target,source:line.source,outcome:line.outcome,landed:false,critical:false});
      continue;
    }
    if(line.kind==='heal'){
      events.push({type:'heal',time,actorId:actor,targetId:target,source:line.source,raw:line.amount,effective:line.amount,overheal:0,critical:line.critical});
      continue;
    }
    if(line.kind==='damage'){
      if(!line.periodic){
        const outcome=line.critical?'crit':line.glancing?'glancing':line.crushing?'crushing':'hit';
        events.push({type:'attack-result',time,actorId:actor,targetId:target,source:line.source,outcome,landed:true,critical:line.critical,school:line.school});
      }
      events.push({type:'damage',time,actorId:actor,targetId:target,source:line.source,raw:line.amount,effective:line.amount,overkill:0,school:line.school,periodic:line.periodic,critical:line.critical,
        mitigation:{resisted:line.resisted,absorbed:line.absorbed,blocked:line.blocked}});
      continue;
    }
    rejected.push({ms:r.ms,kind:r.kind,reason:'parsed line kind not mapped: '+line.kind,text:r.text});
  }
  const log={schema:'octosim-combat-log-v1',source:'octocombat-capture:session-'+session.session,durationMs:Math.max(1,durationMs),actorIds:[...actors],targetIds:[...targets],events,rejected};
  return {log,meta,captureComplete:session.complete===true,nameMap:keepNames?null:Object.fromEntries([...ids.entries()].map(([name,id])=>[id,name]))};
}
