// Parses one English Vanilla 1.12 combat message into a structured line, or returns null.
//
// The patterns follow the standard 1.12 client message formats. They have NOT been checked against an OctoWoW capture
// yet: until the first real capture, every line this file does not recognise is kept verbatim in the normalizer's
// `rejected` list and the log is marked incomplete. Nothing is guessed and no unrecognised line becomes a zero.
// Other locales are not supported.

const MODIFIERS=/\((glancing|crushing)\)|\((\d+) (resisted|absorbed|blocked)\)/g;
function modifiers(text){
  const out={glancing:false,crushing:false,resisted:0,absorbed:0,blocked:0};
  for(const m of text.matchAll(MODIFIERS)){
    if(m[1])out[m[1]]=true;else out[m[3]]+=Number(m[2]);
  }
  return out;
}
const tail='(?: \\(.*\\))?'; // trailing "(glancing)", "(25 resisted)" ...

const RULES=[
  // ---- power and aura changes -------------------------------------------------------------------------------
  [/^You gain (\d+) (Mana|Rage|Energy|Focus|Happiness) from (.+)\.$/,m=>({kind:'power-gain',resource:m[2].toLowerCase(),amount:Number(m[1]),source:m[3]})],
  [/^You gain (.+?)(?: \((\d+)\))?\.$/,m=>({kind:'aura-gain',name:m[1],stacks:m[2]?Number(m[2]):1})],
  [/^(.+) fades from you\.$/,m=>({kind:'aura-fade',name:m[1]})],
  // ---- outgoing white attacks --------------------------------------------------------------------------------
  [new RegExp(`^You hit (.+) for (\\d+)\\.${tail}$`),(m,t)=>({kind:'damage',who:'self',source:'Auto Attack',target:m[1],amount:Number(m[2]),critical:false,school:'physical',periodic:false,...modifiers(t)})],
  [new RegExp(`^You crit (.+) for (\\d+)\\.${tail}$`),(m,t)=>({kind:'damage',who:'self',source:'Auto Attack',target:m[1],amount:Number(m[2]),critical:true,school:'physical',periodic:false,...modifiers(t)})],
  [/^You miss (.+)\.$/,m=>({kind:'avoid',who:'self',source:'Auto Attack',target:m[1],outcome:'miss'})],
  [/^You attack\. (.+) dodges\.$/,m=>({kind:'avoid',who:'self',source:'Auto Attack',target:m[1],outcome:'dodge'})],
  [/^You attack\. (.+) parries\.$/,m=>({kind:'avoid',who:'self',source:'Auto Attack',target:m[1],outcome:'parry'})],
  [/^You attack\. (.+) blocks\.$/,m=>({kind:'avoid',who:'self',source:'Auto Attack',target:m[1],outcome:'block'})],
  // ---- outgoing spells and abilities ------------------------------------------------------------------------
  [new RegExp(`^Your (.+) hits (.+) for (\\d+)(?: (\\w+) damage)?\\.${tail}$`),(m,t)=>({kind:'damage',who:'self',source:m[1],target:m[2],amount:Number(m[3]),critical:false,school:(m[4]||'physical').toLowerCase(),periodic:false,...modifiers(t)})],
  [new RegExp(`^Your (.+) crits (.+) for (\\d+)(?: (\\w+) damage)?\\.${tail}$`),(m,t)=>({kind:'damage',who:'self',source:m[1],target:m[2],amount:Number(m[3]),critical:true,school:(m[4]||'physical').toLowerCase(),periodic:false,...modifiers(t)})],
  [new RegExp(`^Your (.+) heals (.+) for (\\d+)\\.$`),m=>({kind:'heal',who:'self',source:m[1],target:m[2],amount:Number(m[3]),critical:false})],
  [new RegExp(`^Your (.+) critically heals (.+) for (\\d+)\\.$`),m=>({kind:'heal',who:'self',source:m[1],target:m[2],amount:Number(m[3]),critical:true})],
  [/^Your (.+) missed (.+)\.$/,m=>({kind:'avoid',who:'self',source:m[1],target:m[2],outcome:'miss'})],
  [/^Your (.+) was dodged by (.+)\.$/,m=>({kind:'avoid',who:'self',source:m[1],target:m[2],outcome:'dodge'})],
  [/^Your (.+) is parried by (.+)\.$/,m=>({kind:'avoid',who:'self',source:m[1],target:m[2],outcome:'parry'})],
  [/^Your (.+) was blocked by (.+)\.$/,m=>({kind:'avoid',who:'self',source:m[1],target:m[2],outcome:'block'})],
  [/^Your (.+) was resisted by (.+)\.$/,m=>({kind:'avoid',who:'self',source:m[1],target:m[2],outcome:'resist'})],
  [/^Your (.+) failed\. (.+) is immune\.$/,m=>({kind:'avoid',who:'self',source:m[1],target:m[2],outcome:'immune'})],
  // ---- periodic damage from the player's own effects --------------------------------------------------------
  [/^(.+) suffers (\d+) (\w+) damage from your (.+)\.$/,m=>({kind:'damage',who:'self',source:m[4],target:m[1],amount:Number(m[2]),critical:false,school:m[3].toLowerCase(),periodic:true,glancing:false,crushing:false,resisted:0,absorbed:0,blocked:0})],
  // ---- incoming ---------------------------------------------------------------------------------------------
  [/^(.+)'s (.+) hits you for (\d+)(?: (\w+) damage)?\.(?: \(.*\))?$/,m=>({kind:'damage',who:'other',source:m[2],attacker:m[1],amount:Number(m[3]),critical:false,school:(m[4]||'physical').toLowerCase(),periodic:false,glancing:false,crushing:false,resisted:0,absorbed:0,blocked:0})],
  [/^(.+)'s (.+) crits you for (\d+)(?: (\w+) damage)?\.(?: \(.*\))?$/,m=>({kind:'damage',who:'other',source:m[2],attacker:m[1],amount:Number(m[3]),critical:true,school:(m[4]||'physical').toLowerCase(),periodic:false,glancing:false,crushing:false,resisted:0,absorbed:0,blocked:0})],
  [/^(.+)'s (.+) missed you\.$/,m=>({kind:'avoid',who:'other',source:m[2],attacker:m[1],outcome:'miss'})],
  [new RegExp(`^(.+) hits you for (\\d+)\\.${tail}$`),(m,t)=>({kind:'damage',who:'other',source:'Auto Attack',attacker:m[1],amount:Number(m[2]),critical:false,school:'physical',periodic:false,...modifiers(t)})],
  [new RegExp(`^(.+) crits you for (\\d+)\\.${tail}$`),(m,t)=>({kind:'damage',who:'other',source:'Auto Attack',attacker:m[1],amount:Number(m[2]),critical:true,school:'physical',periodic:false,...modifiers(t)})],
  [/^(.+) misses you\.$/,m=>({kind:'avoid',who:'other',source:'Auto Attack',attacker:m[1],outcome:'miss'})],
  [/^(.+) attacks\. You dodge\.$/,m=>({kind:'avoid',who:'other',source:'Auto Attack',attacker:m[1],outcome:'dodge'})],
  [/^(.+) attacks\. You parry\.$/,m=>({kind:'avoid',who:'other',source:'Auto Attack',attacker:m[1],outcome:'parry'})],
  [/^(.+) attacks\. You block\.$/,m=>({kind:'avoid',who:'other',source:'Auto Attack',attacker:m[1],outcome:'block'})],
  // ---- deaths -----------------------------------------------------------------------------------------------
  [/^You die\.$/,()=>({kind:'death',who:'self'})],
  [/^(.+) dies\.$/,m=>({kind:'death',who:'other',name:m[1]})]
];

/** @returns {object|null} a structured line, or null when the line is not recognised */
export function parseCombatText(text){
  if(typeof text!=='string')return null;
  const line=text.trim();
  for(const [pattern,build] of RULES){
    const m=line.match(pattern);
    if(m)return build(m,line);
  }
  return null;
}
