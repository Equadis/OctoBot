// Targeted deployment and recovery for the existing production Population Worker.
// Never changes the source Worker, collector services, auction settings or existing rows.
import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {SOURCE_SQL,INSERT_SQL} from './recovery-sql.mjs';

const token=process.env.CLOUDFLARE_API_TOKEN;
const account=process.env.CLOUDFLARE_ACCOUNT_ID||'823592d7e68e3220a2b75f3f9c72515e';
if(!token||!account||!/^[a-f0-9]{32}$/.test(account))throw Error('Existing Cloudflare credentials not configured');
const base='/accounts/'+account;
const worker=base+'/workers/scripts/octobot-population';
const targetId='43515153-c667-4599-8a73-24824fa5f399';
const sourceId='da0b3776-63c8-41b0-8e7a-756fe20b33b0';
const target=base+'/d1/database/'+targetId,source=base+'/d1/database/'+sourceId;
const MIN=60000,START=Date.parse('2026-12-17T11:14:00.000Z');
const realms=['nzoth','yshaarj','cthun'];
const endpoint='https://octobot-population.eqvoice.workers.dev';
const iso=ms=>new Date(ms).toISOString();
const minute=ms=>Math.floor(ms/MIN)*MIN;
async function api(path,method='GET',body){
 const res=await fetch('https://api.cloudflare.com/client/v4'+path,{
  method,headers:{Authorization:'Bearer '+token,...(body instanceof FormData?{}:{'Content-Type':'application/json'})},
  ...(body===undefined?{}:{body:body instanceof FormData?body:JSON.stringify(body)}),signal:AbortSignal.timeout(90000)
 });
 const data=await res.json();
 if(!res.ok||!data.success){const error=Error(method+' '+path+' HTTP '+res.status+' codes '+(data.errors??[]).map(e=>e.code).join(',')+' '+(data.errors??[]).map(e=>String(e.message).replaceAll(token,'[redacted]').slice(0,250)).join('; '));error.status=res.status;throw error;}
 return data.result;
}
async function query(db,sql,params=[]){
 for(let attempt=0;;attempt++){
  try{
   const result=await api(db+'/query','POST',{sql,params});
   if(!Array.isArray(result)||result.some(r=>!r.success))throw Error('D1 query failed');
   return result[0];
  }catch(error){
   if(error.status!==429||attempt>=5)throw error;
   const delay=[5000,10000,20000,40000,60000][attempt];
   console.warn('D1 temporarily overloaded; backing off for '+delay/1000+' s');
   await sleep(delay);
  }
 }
}
const [popDb,metricsDb,settings]=await Promise.all([api(target),api(source),api(worker+'/settings')]);
if(popDb.name!=='octobot-population'||metricsDb.name!=='octometrics')throw Error('Database identity mismatch');
if(settings.bindings?.find(b=>b.name==='DB'&&b.type==='d1')?.id!==targetId&&
   settings.bindings?.find(b=>b.name==='DB'&&b.type==='d1')?.database_id!==targetId)throw Error('Production DB binding mismatch');
if(!settings.bindings.some(b=>b.name==='MODELS'&&b.type==='r2_bucket'))throw Error('Missing existing model binding');
const metricsSettings=await api(base+'/workers/scripts/octometrics/settings');
if(!metricsSettings.bindings?.some(b=>b.name==='DB'&&b.type==='d1'&&(b.id===sourceId||b.database_id===sourceId)))throw Error('Source DB binding mismatch');
const existing= settings.bindings.find(b=>b.name==='OCTOMETRICS');
if(existing&&(existing.type!=='service'||existing.service!=='octometrics'))throw Error('Conflicting existing OCTOMETRICS binding');
if(!settings.compatibility_date)throw Error('Missing production compatibility date');
const expectedNames=[...new Set([...settings.bindings.map(b=>b.name),'OCTOMETRICS'])].sort();
let deployAt=Date.now();
if(process.env.REPAIR_BACKFILL_ONLY==='true')deployAt-=120000;
if(process.env.REPAIR_BACKFILL_ONLY!=='true'){
 const metadata={main_module:'index.js',compatibility_date:settings.compatibility_date,compatibility_flags:settings.compatibility_flags??[],
  bindings:settings.bindings.map(b=>({type:'inherit',name:b.name})),
  annotations:{'workers/message':'Population service binding '+(process.env.GITHUB_SHA??'manual').slice(0,12)}};
 if(!existing)metadata.bindings.push({type:'service',name:'OCTOMETRICS',service:'octometrics',environment:'production'});
 for(const k of ['limits','logpush','observability','placement','tags','tail_consumers','usage_model','cache_options'])
  if(settings[k]!=null)metadata[k]=settings[k];
 const form=new FormData();
 form.append('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}),'metadata.json');
 for(const name of ['index.js','outfitter.js','status.js','snapshot.js']){
  const content=await readFile(new URL('./src/'+name,import.meta.url),'utf8');
  form.append(name,new Blob([content],{type:'application/javascript+module'}),name);
 }
 // Keep all existing settings/bindings, add exactly one service binding. Existing cron is not changed.
 await api(worker+'?bindings_inherit=strict','PUT',form);
 deployAt=Date.now();
 const after=await api(worker+'/settings');
 if(JSON.stringify(after.bindings.map(b=>b.name).sort())!==JSON.stringify(expectedNames)||
  !after.bindings.some(b=>b.name==='OCTOMETRICS'&&b.type==='service'&&b.service==='octometrics'))throw Error('Post-deploy binding check failed');
 console.log('Population Worker deployed; existing bindings preserved and OCTOMETRICS verified.');
}
async function latest(){
 const response=await fetch(endpoint+'/api/latest',{cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Latest HTTP '+response.status);
 return await response.json();
}
// The first actual complete live cycle is needed before filling any history.
async function waitLive(){
 for(let i=0;i<36;i++){
  try{
   const data=await latest();
   if(realms.every(r=>Number.isSafeInteger(data[r]?.online)&&Date.parse(data[r].timestamp)>=deployAt-20000)){
    console.log('First fresh realm readings:',JSON.stringify(Object.fromEntries(realms.map(r=>[r,data[r]]))));
    return data;
   }
  }catch(e){console.warn('Waiting for fresh readings:',e.message);}
  await sleep(10000);
 }
 throw Error('No fresh observations for all realms after deployment');
}
async function backfill(end,begin=START){
 let sourceCount=0,written=0,rowsRead=0,rowsWritten=0;
 const covered={nzoth:0,yshaarj:0,cthun:0};
 for(let start=begin;start<end;start+=15*MIN){
  const stop=Math.min(end,start+15*MIN);
  await sleep(1500);
  const result=await query(source,SOURCE_SQL,[iso(start),iso(stop)]);
  rowsRead+=result.meta?.rows_read??0;
  const candidates=[];
  for(const r of result.results??[]){
   const t=Date.parse(r.observed_at);
   if(!realms.includes(r.realm_id)||!Number.isSafeInteger(r.online)||r.online<0||!Number.isSafeInteger(t)||t<start||t>=stop)throw Error('Invalid source reading');
   candidates.push({realm:r.realm_id,t,minute:minute(t),online:r.online});
   covered[r.realm_id]++;
  }
  sourceCount+=candidates.length;
  if(candidates.length){
   const write=await query(target,INSERT_SQL,[JSON.stringify(candidates)]);
   written+=write.meta?.changes??0;
   rowsRead+=write.meta?.rows_read??0;
   rowsWritten+=write.meta?.rows_written??0;
  }
 }
 const verification=await query(target,`SELECT realm,COUNT(DISTINCT CAST(timestamp_ms/60000 AS INTEGER)) AS minutes
 FROM readings WHERE realm IN ('nzoth','cthun','yshaarj') AND timestamp_ms>=? AND timestamp_ms<? GROUP BY realm`,[begin,end]);
 console.log('Recovery:',JSON.stringify({from:iso(begin),before:iso(end),sourceCount,written,sourceMinutes:covered,storedMinutes:verification.results,expectedMinutes:(end-begin)/MIN,rowsRead,rowsWritten}));
}
const first=await waitLive();
// Recover all completed minutes before the first resumed reading, then recheck boundary later.
const firstEnd=Math.min(...realms.map(r=>minute(Date.parse(first[r].timestamp))));
async function verifyCycles(){
let consecutive=1,previous=first;
for(let i=0;i<60&&consecutive<5;i++){
 await sleep(10000);
 let data;
 try{data=await latest();}catch(e){console.warn('Temporary latest failure:',e.message);continue;}
 if(!realms.every(r=>Number.isSafeInteger(data[r]?.online)&&Date.parse(data[r].timestamp)>Date.parse(previous[r].timestamp)))continue;
 const adjacent=realms.every(r=>Date.parse(data[r].timestamp)-Date.parse(previous[r].timestamp)<=90000);
 consecutive=adjacent?consecutive+1:1;
 previous=data;
 console.log('Consecutive live cycles',consecutive,JSON.stringify(Object.fromEntries(realms.map(r=>[r,data[r]]))));
}
if(consecutive<5)throw Error('Five consecutive successful cycles not observed');
return previous;
}
const [_,previous]=await Promise.all([backfill(firstEnd),verifyCycles()]);
await backfill(Math.min(...realms.map(r=>minute(Date.parse(previous[r].timestamp)))),firstEnd);
const final=await latest();
if(!final.all||Date.now()-Date.parse(final.all.timestamp)>180000)throw Error('Official census not fresh after repair');
console.log('Verified five consecutive fresh realm collections plus official census.');
