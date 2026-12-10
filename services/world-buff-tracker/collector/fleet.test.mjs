import test from "node:test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {PROFILES} from "./profiles.mjs";
import {collectorEnv,fleetKeys} from "./fleet-config.mjs";
import {createSupervisor} from "./supervisor.mjs";
import {runCollector} from "./collector.mjs";
import {startFakeRealm} from "./testing/fake-realm.mjs";

const keys=Object.keys(PROFILES);
const accounts=keys.map(key=>PROFILES[key].account).sort();
const until=async(check,ms=30_000)=>{const end=Date.now()+ms;while(!check()){if(Date.now()>end)throw Error("timed out");await new Promise(r=>setTimeout(r,50));}};
const shared={WOW_PASSWORD:"synthetic-only",WOW_LOGIN_ENABLED:"true",WOW_AUTH_HOST:"127.0.0.1",WOW_LISTENERS:"[]",WORLD_CHAT_ENABLED:"true",
 METRICS_PUSH_TOKEN:"synthetic-token",METRICS_PUSH_URL:"https://test.invalid/api/ingest",RAID_STATE_KEY:"synthetic-raid-state-key",
 AUCTION_PUSH_TOKEN:"synthetic-auction",AUCTION_PUSH_URL:"https://test.invalid/api/auction/scan"};

test("shared variables never carry one account's identity or auction permission to another",()=>{
 const env={...shared,WOW_ACCOUNT:"OBPVEAH",COLLECTOR_PROFILE:"OBPVEAH",AUCTION_COLLECTOR_ENABLED:"true",AUCTION_RULES_APPROVED:"true",
  OBPVEAH__AUCTION_COLLECTOR_ENABLED:"true",OBPVEAH__AUCTION_RULES_APPROVED:"true"};
 for(const key of keys){
  const own=collectorEnv(key,env);
  assert.equal(own.COLLECTOR_PROFILE,key);
  assert.equal(own.WOW_ACCOUNT,PROFILES[key].account);
  assert.equal(own.WOW_REALM,PROFILES[key].realmName);
  assert.equal(own.AUCTION_COLLECTOR_ENABLED,key==="OBPVEAH"?"true":"false");
  assert.equal(own.AUCTION_RULES_APPROVED,key==="OBPVEAH"?"true":undefined);
 }
 assert.throws(()=>fleetKeys({}),/required/);
 assert.throws(()=>fleetKeys({FLEET_PROFILES:"OBPVESW,obpvesw"}),/twice/);
 assert.throws(()=>fleetKeys({FLEET_PROFILES:"NOBODY"}),/Unknown/);
});

test("seven real collectors share a process with one session each and reconnect independently",async t=>{
 const realm=await startFakeRealm({password:shared.WOW_PASSWORD});
 const posted=[];
 const realFetch=globalThis.fetch;
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(input);
  assert.equal(url.hostname,"test.invalid","no request may leave the test");
  if(url.pathname==="/api/ingest")posted.push(JSON.parse(init.body));
  const missing=url.pathname.startsWith("/api/raid/")&&(init.method??"GET")==="GET";
  return new Response("{}",{status:missing?404:200});
 };
 const env={...shared,WOW_AUTH_PORT:String(realm.authPort)};
 const supervisor=createSupervisor({keys,run:runCollector,envFor:key=>collectorEnv(key,env),staggerMs:20,fatal:error=>{throw error;},log:{error(){}}});
 const done=supervisor.start();
 t.after(async()=>{await supervisor.stop();await done;await realm.close();globalThis.fetch=realFetch;});

 await until(()=>supervisor.health().every(c=>c.ready));
 assert.deepEqual(realm.online(),accounts);
 await until(()=>accounts.every(account=>posted.some(e=>e.type==="session_online"&&e.account===account)));

 realm.drop("OBPVEDMFA");
 await until(()=>realm.logins("OBPVEDMFA")===2&&supervisor.health().every(c=>c.ready));
 for(const account of accounts){
  assert.equal(realm.logins(account),account==="OBPVEDMFA"?2:1,account+" logins");
  assert.equal(realm.peak(account),1,account+" never held two sessions");
 }
 const health=Object.fromEntries(supervisor.health().map(c=>[c.key,c]));
 assert.equal(health.OBPVEDMFA.reconnects,1);
 assert.equal(health.OBPVESW.reconnects,0);

 await supervisor.stop();
 await until(()=>realm.online().length===0);
});

test("a crash in one collector's callback restarts only that collector",async()=>{
 const script=`
  import {createServer,connect} from "node:net";
  import {createSupervisor} from "./supervisor.mjs";
  const starts={A:0,B:0,C:0};
  const server=createServer(s=>s.end("x"));await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const run=({key,signal})=>new Promise(resolve=>{
   starts[key]++;
   const keep=setInterval(()=>{},1000);
   signal.addEventListener("abort",()=>{clearInterval(keep);resolve();});
   if(starts[key]>1)return;
   if(key==="A")setTimeout(()=>{throw Error("timer bug")},20);
   if(key==="B")connect(server.address().port,"127.0.0.1").on("data",()=>{Promise.reject(Error("socket bug"))});
  });
  const supervisor=createSupervisor({keys:["A","B","C"],run,envFor:()=>({}),staggerMs:0,restartMs:20,fatal:e=>{console.log("fatal",e.message);process.exit(1)},log:{error(){}}});
  process.on("uncaughtException",supervisor.uncaught);process.on("unhandledRejection",supervisor.uncaught);
  supervisor.start();
  setTimeout(async()=>{console.log(JSON.stringify(starts));await supervisor.stop();server.close();},600);
 `;
 const {stdout}=await promisify(execFile)(process.execPath,["--input-type=module","-e",script],{cwd:new URL(".",import.meta.url),timeout:20_000});
 assert.deepEqual(JSON.parse(stdout),{A:2,B:2,C:1});
});
