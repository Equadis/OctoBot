// Extracts the numeric claims from an ability's published description and matches them against the structured evidence record
// the engine already holds for that ability (docs/sim/core/combat-reference-ranks.mjs, `record.fields`).
//
// Nothing is invented: a number in the description that no structured field carries is reported as `unsourced`, a number that a
// same-kind field carries with a different value is reported as `differs`, and a number that this extractor cannot place is
// reported as `unclassified`. Every number in the description ends up in exactly one claim, so nothing is silently dropped.

const SCALE_UNITS={sec:1000,min:60000};
// Ordered: the first pattern that matches a number's surrounding text decides its kind.
const KINDS=[
  ['damage-range',/(\d+) to (\d+)(?: (?:Holy|Fire|Frost|Nature|Shadow|Arcane|Physical))? damage/gi,m=>({numbers:[Number(m[1]),Number(m[2])],unit:'points'})],
  ['heal-range',/heal(?:ing|s)?[^.]*? for (\d+) to (\d+)/gi,m=>({numbers:[Number(m[1]),Number(m[2])],unit:'points'})],
  ['hot-seconds',/equal to (\d+) sec\. of (Rejuvenation|Regrowth)/gi,m=>({numbers:[Number(m[1])*1000],unit:'ms',subject:m[2]})],
  ['hot-seconds',/or (\d+) sec\. of (Rejuvenation|Regrowth)/gi,m=>({numbers:[Number(m[1])*1000],unit:'ms',subject:m[2]})],
  ['combo-table',/(\d) points? ?: (\d+)% of damage accumulated, up to (\d+)% of Attack Power/gi,m=>({numbers:[Number(m[1]),Number(m[2]),Number(m[3])],unit:'combo,percent,percent'})],
  ['cast-threshold-ms',/casting time less than (\d+) sec/gi,m=>({numbers:[Number(m[1])*1000],unit:'ms'})],
  ['crit-count',/caused (\d+) critical strikes/gi,m=>({numbers:[Number(m[1])],unit:'count'})],
  ['charges-consumed',/consuming (\d+) charge/gi,m=>({numbers:[Number(m[1])],unit:'count'})],
  ['health-threshold-pct',/less than (\d+)% health/gi,m=>({numbers:[Number(m[1])],unit:'percent'})],
  ['level-threshold',/below level (\d+)/gi,m=>({numbers:[Number(m[1])],unit:'level'})],
  ['mana-threshold-pct',/below (\d+)% maximum mana/gi,m=>({numbers:[Number(m[1])],unit:'percent'})],
  ['extra-weapon-damage-pct',/additional (\d+)% weapon damage/gi,m=>({numbers:[Number(m[1])],unit:'percent'})],
  ['weapon-damage-pct',/(\d+)% (?:additional )?weapon damage/gi,m=>({numbers:[Number(m[1])],unit:'percent'})],
  ['ap-pct',/(\d+)% of (?:its|your|melee|the hunter's)? ?(?:melee )?Attack Power/gi,m=>({numbers:[Number(m[1])],unit:'percent'})],
  ['ap-cap-pct',/up to (\d+)% of Attack Power/gi,m=>({numbers:[Number(m[1])],unit:'percent'})],
  ['absorb',/absorbing (\d+) damage/gi,m=>({numbers:[Number(m[1])],unit:'points'})],
  ['damage-over-time',/dealing (\d+) (?:Holy|Fire|Frost|Nature|Shadow|Arcane|Physical) damage over (\d+) sec/gi,m=>({numbers:[Number(m[1]),Number(m[2])*1000],unit:'points,ms'})],
  ['damage-per-interval',/dealing (\d+) (?:Holy|Fire|Frost|Nature|Shadow|Arcane|Physical) damage every (\d+) sec for (\d+) sec/gi,m=>({numbers:[Number(m[1]),Number(m[2])*1000,Number(m[3])*1000],unit:'points,ms,ms'})],
  ['health-transfer',/Transfers (\d+) Health from the target to the caster over (\d+) sec/gi,m=>({numbers:[Number(m[1]),Number(m[2])*1000],unit:'points,ms'})],
  ['flat-damage',/(?:dealing|deals|causing) (\d+) (?:Holy|Fire|Frost|Nature|Shadow|Arcane|Physical)? ?damage/gi,m=>({numbers:[Number(m[1])],unit:'points'})],
  ['flat-plus-ap',/dealing (\d+) damage plus (\d+)% of your Attack Power/gi,m=>({numbers:[Number(m[1]),Number(m[2])],unit:'points,percent'})],
  ['radius',/(\d+) yards?/gi,m=>({numbers:[Number(m[1])],unit:'yards'})],
  ['interval-ms',/every (\d+) sec/gi,m=>({numbers:[Number(m[1])*1000],unit:'ms'})],
  ['duration-ms',/(?:for|Lasts|lasts|After|after|over|up to|within|increased to) (\d+) (sec|min)(?:onds?|utes?)?/gi,m=>({numbers:[Number(m[1])*SCALE_UNITS[m[2]]],unit:'ms'})],
  ['count',/(?:next|up to|Awards|strikes up to) (\d+) (?:abilities|combo points?|enemies|charges?|times)?/gi,m=>({numbers:[Number(m[1])],unit:'count'})],
  ['percent',/(\d+)%/gi,m=>({numbers:[Number(m[1])],unit:'percent'})]
];

/** @returns {{kind:string,numbers:number[],unit:string,text:string,index:number}[]} each number in the description appears in exactly one claim */
export function extractClaims(description){
  const text=String(description??'').replace(/\s+/g,' ');
  const taken=new Array(text.length).fill(false),claims=[];
  for(const [kind,pattern,build] of KINDS){
    pattern.lastIndex=0;
    for(const m of text.matchAll(pattern)){
      const start=m.index,end=m.index+m[0].length;
      // a pattern may only claim digits that no earlier, more specific pattern already claimed
      const digits=[...m[0].matchAll(/\d+/g)].map(d=>m.index+d.index);
      if(digits.some(i=>taken[i]))continue;
      for(const i of digits)for(let j=0;j<String(text.slice(i).match(/^\d+/)[0]).length;j++)taken[i+j]=true;
      claims.push({kind,...build(m),text:m[0],index:start,end});
    }
  }
  for(const m of text.matchAll(/\d+/g))if(!taken[m.index])claims.push({kind:'unclassified',numbers:[Number(m[0])],unit:'?',text:text.slice(Math.max(0,m.index-20),m.index+20),index:m.index,end:m.index+m[0].length});
  return claims.sort((a,b)=>a.index-b.index);
}

// ---- structured facts from the evidence record ---------------------------------------------------------------------
const FIELD_KIND=[
  [/damage$|^referenceDamage|Total$|tickDamage|Absorb$|accumulatedDamage/i,['damage-range','flat-damage','absorb','damage-over-time','damage-per-interval','heal-range']],
  [/Heal$|healPct$/i,['heal-range','percent']],
  [/weaponCoefficient|WeaponCoefficient/i,['weapon-damage-pct']],
  [/APCoefficient|apCoefficient|AttackPower|attackPowerPct|apCapPct|OwnerAP/i,['ap-pct','ap-cap-pct']],
  [/CastMs$/i,['cast-ms']],
  [/(?<!Cast)Ms$|Duration|duration|Interval|Delay/i,['duration-ms','interval-ms','damage-over-time','damage-per-interval','health-transfer']],
  [/Radius|radius|Range|range/i,['radius']],
  [/Pct$|pct$|Percent|percent|Bonus|Reduction|Fraction/i,['percent','weapon-damage-pct','ap-pct']],
  [/charges|cap|critUntilConsumed|comboGain/i,['count']]
];
export function factsOf(rankRow){
  const facts=[];
  const fields=rankRow?.record?.fields??{};
  for(const [key,value] of Object.entries(fields)){
    const values=(Array.isArray(value)?value:[value]).filter(v=>typeof v==='number'&&Number.isFinite(v));
    if(!values.length)continue;
    const kinds=FIELD_KIND.filter(([re])=>re.test(key)).flatMap(([,k])=>k);
    facts.push({key,values,kinds:[...new Set(kinds)]});
  }
  if(Number.isFinite(rankRow?.referenceCooldownMs)&&rankRow.referenceCooldownMs>0)facts.push({key:'referenceCooldownMs',values:[rankRow.referenceCooldownMs],kinds:['cooldown-ms']});
  if(Number.isFinite(rankRow?.castMs))facts.push({key:'castMs',values:[rankRow.castMs],kinds:['cast-ms']});
  if(Number.isFinite(rankRow?.maxRange)&&rankRow.maxRange>0)facts.push({key:'maxRange',values:[rankRow.maxRange],kinds:['radius']});
  return facts;
}

const near=(a,b)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
// A claimed percent may be stored as a coefficient (35% -> 0.35) or as a plain percent (35).
const equalValue=(claim,fact,i)=>fact.values.some(v=>near(v,claim.numbers[i])||(claim.unit.includes('percent')&&near(v*100,claim.numbers[i])));

/**
 * @returns {{claims:object[],factsUnused:object[],summary:object}} every claim gets a status:
 *   agrees        a same-kind structured field carries exactly these numbers
 *   agrees-weak   a field of another kind carries these numbers (coincidence is possible; not counted as evidence)
 *   differs       a same-kind field exists and carries other numbers
 *   unsourced     no structured field of this kind exists
 *   unclassified  the extractor could not place the number
 */
export function ledgerFor(description,rankRow){
  const claims=extractClaims(description),facts=factsOf(rankRow),used=new Set();
  const out=claims.map(claim=>{
    if(claim.kind==='unclassified')return {...claim,status:'unclassified'};
    const sameKind=facts.filter(f=>f.kinds.includes(claim.kind));
    // A multi-number claim (e.g. 704 damage over 8 sec) may be spread over several fields: every number must be carried by a compatible field.
    const parts=claim.unit.split(',');
    const category=part=>({points:['damage-range','flat-damage','absorb','heal-range','damage-over-time','health-transfer'],ms:['duration-ms','interval-ms','cooldown-ms'],percent:['percent','weapon-damage-pct','ap-pct','ap-cap-pct']})[part]??[];
    const composite=claim.numbers.length>1&&parts.length===claim.numbers.length?claim.numbers.map((n,i)=>facts.find(f=>f.kinds.some(k=>category(parts[i]).includes(k))&&(f.values.some(v=>near(v,n))||(parts[i]==='percent'&&f.values.some(v=>near(v*100,n)))))):null;
    if(composite&&composite.every(Boolean)){for(const f of composite)used.add(f.key);return {...claim,status:'agrees',evidence:[...new Set(composite.map(f=>f.key))].join('+')};}
    const exact=sameKind.find(f=>claim.numbers.every((_,i)=>equalValue(claim,f,i)))??(claim.numbers.length>1?sameKind.find(f=>f.values.length>=claim.numbers.length&&claim.numbers.every((n,i)=>near(f.values[i],n))):null);
    if(exact){used.add(exact.key);return {...claim,status:'agrees',evidence:exact.key};}
    const loose=facts.find(f=>claim.numbers.every((_,i)=>equalValue(claim,f,i)));
    if(loose){used.add(loose.key);return {...claim,status:'agrees-weak',evidence:loose.key};}
    if(sameKind.length)return {...claim,status:'differs',evidence:sameKind.map(f=>({key:f.key,values:f.values}))};
    return {...claim,status:'unsourced'};
  });
  const count=s=>out.filter(c=>c.status===s).length;
  return {claims:out,factsUnused:facts.filter(f=>!used.has(f.key)).map(f=>({key:f.key,values:f.values})),
    summary:{claims:out.length,agrees:count('agrees'),agreesWeak:count('agrees-weak'),differs:count('differs'),unsourced:count('unsourced'),unclassified:count('unclassified')}};
}
