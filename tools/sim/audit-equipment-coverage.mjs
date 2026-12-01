// Usage: node tools/sim/audit-equipment-coverage.mjs [--json docs/sim/data/items/equipment-runtime-coverage.json] [--md docs/sim/EQUIPMENT-COVERAGE.md]
// Measures how many equipment effect lines the combat runtime can actually execute (M6).
//
// Every effect line of every equippable item, set bonus and enchant is run through the real tooltip-to-runtime parser
// (combat-item-tooltip-runtime.mjs, `parseTimedEquipmentTooltip`) and classified by the item-effects classifier. Lines are
// grouped into recurring patterns (numbers replaced by N) so the most frequent unsupported shapes are visible.
//
// "Mapped" means the line compiles into a runtime effect. It never means the proc rate, internal cooldown or item cooldown is
// verified: for chance-on-hit lines the text gives no rate, and every mapped effect records which of those inputs the
// scenario must still supply (`openInputs`).
import fs from 'node:fs';
import {classifyEquipmentEffect,parseItemSet} from '../../docs/sim/core/item-effects.mjs';
import {parseTimedEquipmentTooltip} from '../../docs/sim/core/combat-item-tooltip-runtime.mjs';
import {equipmentListingWithDetail} from '../../docs/sim/core/items.mjs';
import {ENCHANTS} from '../../docs/sim/core/equipment-options.mjs';
import {SUPPORTED_ENCHANT_FAMILIES} from '../../docs/sim/core/combat-enchant-runtime.mjs';

const root=new URL('../../docs/sim/data/items/',import.meta.url);
const load=n=>JSON.parse(fs.readFileSync(new URL(n,root),'utf8'));

/** A line with numbers, names and quoted text replaced, so recurring shapes group together. */
export function patternOf(text){
  return String(text).replace(/\s+/g,' ').trim()
    .replace(/\b\d+(?:\.\d+)?\b/g,'N')
    .replace(/\b(Fire|Frost|Nature|Shadow|Arcane|Holy|Physical)\b/g,'SCHOOL')
    .replace(/\b(Strength|Agility|Stamina|Intellect|Spirit)\b/g,'STAT')
    .replace(/\b(mana|rage|energy)\b/gi,'POWER');
}
/** What a line is, from its trigger words: where it fires and what it does. Used to group, never to execute. */
export function traits(text){
  const t=String(text);
  const trigger=/^Use:/i.test(t)?'use':/Chance on hit|chance on melee|on a successful melee|on melee hit|your normal melee swings|chance when your melee/i.test(t)?'melee-hit':/harmful spells?|chance when you cast|spell hit|your spells/i.test(t)?'spell':/when struck|when you are (?:hit|struck)|taking damage/i.test(t)?'struck':/^Equip:/i.test(t)?'equip':/^Set|^\(\d\)/i.test(t)?'set':'other';
  const effect=/extra attacks?/i.test(t)?'extra-attack':/absorb/i.test(t)?'absorb':/restore|returning|regain|gain.+(?:mana|rage|energy)/i.test(t)?'resource':/heal/i.test(t)?'heal':/damage|blasts|strikes|drains/i.test(t)?'damage':/increases|improves|reduces|decreases|grants/i.test(t)?'stat-or-aura':'other';
  const needs=[];
  if(!/\d+% chance|chance of/i.test(t)&&trigger!=='use'&&/chance/i.test(t))needs.push('proc rate (not in the text)');
  if(trigger==='use')needs.push('item cooldown (not in the text unless the tooltip lists it)');
  if(/\bchance\b/i.test(t)&&!/internal cooldown|\bcooldown\b/i.test(t))needs.push('internal cooldown (not in the text)');
  return {trigger,effect,openInputs:needs};
}

function collect(){
  const details={...load('details-supplement.json'),...load('details.json')};
  const items=load('equipment.json').map(x=>equipmentListingWithDetail(x,details[x.id])).filter(Boolean);
  const rows=[];
  for(const item of items){
    const d=details[item.id];if(!d)continue;
    for(const text of d.effects??[])rows.push({source:'item',id:item.id,name:item.name,slot:item.slot??null,weapon:item.classs===2,text});
    const set=parseItemSet({...item,...d});
    if(set)for(const bonus of set.bonuses??[])rows.push({source:'set',id:item.id,name:set.name??item.name,text:bonus.text??bonus.effect??String(bonus)});
  }
  for(const enchant of ENCHANTS)for(const text of [enchant.effect,enchant.tooltip,enchant.description].filter(t=>typeof t==='string'&&t.trim())){rows.push({source:'enchant',id:enchant.id,name:enchant.name,text});break;}
  return rows;
}

/** Event enchants carry structured status, not tooltip text: count them by the families the enchant runtime compiles. */
export function enchantCoverage(){
  const event=ENCHANTS.filter(e=>e.effectStatus==='event');
  const family=e=>e.id.replace(/_(mh|oh)$/,'');
  const supported=event.filter(e=>SUPPORTED_ENCHANT_FAMILIES.includes(family(e)));
  return {total:ENCHANTS.length,passive:ENCHANTS.filter(e=>e.effectStatus!=='event').length,event:event.length,runtimeSupported:supported.length,
    unsupported:event.filter(e=>!supported.includes(e)).map(e=>e.id),families:[...new Set(event.map(family))],
    note:'every supported enchant still needs an explicit rate (chance or PPM with its basis), magnitude and provenance; none is live verified'};
}

export function measure(rows=collect()){
  const seen=new Set(),unique=[];
  for(const r of rows){const key=r.source+'|'+r.text;if(seen.has(key))continue;seen.add(key);unique.push(r);}
  const out=unique.map(r=>{
    const classification=classifyEquipmentEffect(r.text).status,mapping=parseTimedEquipmentTooltip(r.text);
    return {...r,classification,mapped:Boolean(mapping),runtimeKind:mapping?mapping.effect.kind:null,...traits(r.text),pattern:patternOf(r.text)};
  });
  // the audited population: event, conditional or unmapped lines (the ones that are not plain passive stats)
  const eligible=out.filter(r=>['event','conditional','unmapped'].includes(r.classification));
  const count=(list,f)=>list.reduce((o,x)=>{const k=f(x);o[k]=(o[k]||0)+1;return o;},{});
  const patterns=new Map();
  for(const r of eligible){const p=patterns.get(r.pattern)??{pattern:r.pattern,count:0,mapped:0,trigger:r.trigger,effect:r.effect,samples:[]};p.count++;if(r.mapped)p.mapped++;if(p.samples.length<3)p.samples.push({source:r.source,id:r.id,text:r.text});patterns.set(r.pattern,p);}
  const ranked=[...patterns.values()].sort((a,b)=>b.count-a.count||a.pattern.localeCompare(b.pattern));
  return {
    population:{uniqueLines:out.length,bySource:count(out,r=>r.source),eventConditionalUnmapped:eligible.length,eligibleBySource:count(eligible,r=>r.source)},
    coverage:{mapped:eligible.filter(r=>r.mapped).length,unmapped:eligible.filter(r=>!r.mapped).length,mappedByRuntimeKind:count(eligible.filter(r=>r.mapped),r=>r.runtimeKind),
      mappedBySource:count(eligible.filter(r=>r.mapped),r=>r.source),unmappedBySource:count(eligible.filter(r=>!r.mapped),r=>r.source),
      unmappedByTrigger:count(eligible.filter(r=>!r.mapped),r=>r.trigger),unmappedByEffect:count(eligible.filter(r=>!r.mapped),r=>r.effect)},
    patterns:{distinct:ranked.length,singletons:ranked.filter(p=>p.count===1).length,recurring:ranked.filter(p=>p.count>1).length,
      linesInRecurring:ranked.filter(p=>p.count>1).reduce((n,p)=>n+p.count,0),top:ranked.slice(0,40)},
    openInputsOfMapped:count(eligible.filter(r=>r.mapped).flatMap(r=>r.openInputs.map(i=>({i}))),x=>x.i),
    enchants:enchantCoverage(),
    liveVerified:0,
    rows:out
  };
}

export function markdown(report){
  const c=report.coverage,p=report.population;
  const out=['# Equipment effect runtime coverage (M6)','',
    'Generated by `tools/sim/audit-equipment-coverage.mjs`. Every unique effect line of every equippable item, set bonus and enchant is run through the real tooltip-to-runtime parser. "Mapped" means the line compiles into a runtime effect; it is **not** a claim about proc rates, internal cooldowns or item cooldowns, which no tooltip states and which stay explicit scenario inputs. Nothing here is live verified.','',
    `Unique lines ${p.uniqueLines} (${Object.entries(p.bySource).map(([k,v])=>k+' '+v).join(', ')}). Event, conditional or unmapped lines (the population that is not a plain passive stat): **${p.eventConditionalUnmapped}** (${Object.entries(p.eligibleBySource).map(([k,v])=>k+' '+v).join(', ')}).`,'',
    `Runtime coverage of that population: **${c.mapped} mapped, ${c.unmapped} unmapped** (${(100*c.mapped/p.eventConditionalUnmapped).toFixed(1)}% mapped). Mapped by kind: ${Object.entries(c.mappedByRuntimeKind).map(([k,v])=>k+' '+v).join(', ')}. Mapped by source: ${Object.entries(c.mappedBySource).map(([k,v])=>k+' '+v).join(', ')}.`,'',
    `Unmapped by trigger: ${Object.entries(c.unmappedByTrigger).map(([k,v])=>k+' '+v).join(', ')}. Unmapped by effect: ${Object.entries(c.unmappedByEffect).map(([k,v])=>k+' '+v).join(', ')}.`,'',
    `Patterns: ${report.patterns.distinct} distinct shapes, ${report.patterns.singletons} appear once, ${report.patterns.recurring} recur (${report.patterns.linesInRecurring} lines).`,'',
    `Enchants: ${report.enchants.event} of ${report.enchants.total} are event enchants; ${report.enchants.runtimeSupported} are compiled by the enchant runtime (families: ${report.enchants.families.join(', ')}). ${report.enchants.note}.`,'',
    '## Inputs a mapped effect still needs','',...Object.entries(report.openInputsOfMapped).map(([k,v])=>`- ${k}: ${v} mapped lines`),'',
    '## Most frequent shapes (event, conditional or unmapped lines)','','| Lines | Mapped | Trigger | Effect | Shape | Example |','|---|---|---|---|---|---|',
    ...report.patterns.top.map(x=>`| ${x.count} | ${x.mapped} | ${x.trigger} | ${x.effect} | ${x.pattern.replace(/\|/g,'/').slice(0,110)} | ${x.samples[0].source} ${x.samples[0].id} |`)];
  return out.join('\n')+'\n';
}

if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].replace(/\\/g,'/').split('/').slice(-3).join('/'))){
  const args=process.argv.slice(2),get=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null;};
  const report=measure();
  const {rows,...summary}=report;
  if(get('--json'))fs.writeFileSync(get('--json'),JSON.stringify({schema:'octosim-equipment-coverage-v1',...summary,unmappedSample:rows.filter(r=>!r.mapped&&['event','conditional','unmapped'].includes(r.classification)).slice(0,300).map(({source,id,text,trigger,effect,pattern})=>({source,id,text,trigger,effect,pattern}))},null,1)+'\n');
  if(get('--md'))fs.writeFileSync(get('--md'),markdown(report));
  console.log(JSON.stringify({population:summary.population,coverage:{mapped:summary.coverage.mapped,unmapped:summary.coverage.unmapped},patterns:{distinct:summary.patterns.distinct,recurring:summary.patterns.recurring}}));
}
