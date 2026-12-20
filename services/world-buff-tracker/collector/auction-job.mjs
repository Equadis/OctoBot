/** One Railway cron invocation: at most three fresh game sessions, then exit. */
import {randomBytes} from "node:crypto";
import {connect} from "node:net";
import {setTimeout as sleep} from "node:timers/promises";
import {pathToFileURL} from "node:url";
import {getProfile} from "./profiles.mjs";
import {loadConfig,parseAddress} from "../dist/config.js";
import {AuthClient} from "../dist/net/auth-client.js";
import {WorldClient} from "../dist/net/world-client.js";
import {resolveBuild} from "../dist/net/client-resolver.js";
import {createLogger,prefixed} from "../dist/logger.js";
import {createAuctionSession} from "../dist/pvp-auction-session.js";
const HOUR=3600000, DURATION=59*60000;
const AUCTION_KEYS=new Set(["OBPVEAH","OBPVPSW","OBPVPAHH"]);

export function jobSlot(now,manualAllowed=false){
 const slot=Math.floor(now/HOUR)*HOUR;
 if(new Date(slot).getUTCHours()===21)return {slot,mode:"daily"};
 if(manualAllowed)return {slot,mode:"manual"};
 return null;
}
export function lastScanMessage(completedAt){
 const date=new Date(completedAt??NaN);
 const formatted=Number.isFinite(date.getTime())?new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"UTC"}).format(date)+" UTC":"No completed scan";
 return "Recent scan failed – Last scan: "+formatted;
}
function endpoint(env,profile,path){
 const url=new URL(env.AUCTION_PUSH_URL||"https://octometrics.eqvoice.workers.dev/api/auction/scan");
 if(url.protocol!=="https:"||!url.pathname.endsWith("/api/auction/scan")||url.username||url.password)throw Error("Invalid auction endpoint");
 url.pathname=url.pathname.replace(/\/scan$/,"")+path;url.searchParams.set("realm",profile.realmName);
 if(profile.key==="OBPVPAHH")url.searchParams.set("faction","horde");else url.searchParams.delete("faction");
 return url;
}
export async function summary(env,profile){
 const r=await fetch(endpoint(env,profile,"/summary"),{signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Auction summary HTTP "+r.status);
 return r.json();
}
export async function finalFailure(env,profile,job,reason,attempts){
 const r=await fetch(endpoint(env,profile,"/scan/job-failure"),{
  method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+env.AUCTION_PUSH_TOKEN},
  body:JSON.stringify({scan_id:"ahl_"+job.slot.toString(36)+"_"+randomBytes(8).toString("hex"),slot:job.slot,run_mode:job.mode,attempts,reason}),
  signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Failure status HTTP "+r.status);
}
async function openSocket(host,port,signal){
 return new Promise((resolve,reject)=>{
  const socket=connect({host,port});
  const abort=()=>{socket.destroy();finish(Error("Auction job cancelled"));};
  const timeout=setTimeout(()=>{socket.destroy();finish(Error("World TCP timeout"));},15000);
  const finish=error=>{clearTimeout(timeout);signal?.removeEventListener("abort",abort);socket.removeListener("connect",success);socket.removeListener("error",finish);error?reject(error):resolve(socket);};
  const success=()=>finish();
  socket.once("connect",success);socket.once("error",finish);
  if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});
 });
}
export async function runAuctionAttempt({env,profile,job,log,signal,build}){
 let socket=null,world=null,ah=null,readyTimer=null,deadlineTimer=null;
 let abortHandler;
 try{
  if(signal?.aborted)throw Error("Auction job cancelled");
  const cfg=loadConfig({...env,WOW_ACCOUNT:profile.account,WOW_CHARACTER:profile.character,WOW_REALM:profile.realmName,WOW_LISTENERS:"[]"});
  const auth=await new AuthClient(log).login({host:cfg.authHost,port:cfg.authPort,username:cfg.account,password:cfg.password,integrityChecksum:cfg.integrityChecksum,build:build??cfg.build});
  const realm=auth.realms.find(r=>r.name.toLowerCase()===profile.realmName.toLowerCase());
  if(!realm)throw Error("Auction realm absent");
  const target=cfg.worldHost?{host:cfg.worldHost,port:cfg.worldPort??8085}:parseAddress(realm.address);
  socket=await openSocket(target.host,target.port,signal);
  return await new Promise(resolve=>{
   const complete=result=>{clearTimeout(readyTimer);clearTimeout(deadlineTimer);resolve(result);};
   const abort=reason=>{void ah?.abort(reason).catch(error=>complete({ok:false,reason:String(error)}));};
   ah=createAuctionSession({account:profile,log,getWorld:()=>world,env,job:{...job,onClaim:()=>clearTimeout(readyTimer),onResult:complete}});
   readyTimer=setTimeout(()=>abort("Auctioneer or world login timed out"),90000);
   deadlineTimer=setTimeout(()=>abort("Auction job deadline reached"),Math.max(1,job.slot+DURATION-Date.now()));
   world=new WorldClient({socket,account:cfg.account,sessionKey:auth.sessionKey,characterName:cfg.characterName,build:cfg.worldBuild,logger:log,handlers:{
    ...ah.handlers,
    onReady(){log.info("Profile ready "+profile.key);ah.start();},
    onError(error){abort(String(error));},onClose(){abort("World connection closed");}
   }});
   abortHandler=()=>abort("Auction job cancelled");
   signal?.addEventListener("abort",abortHandler,{once:true});
   if(signal?.aborted)abortHandler();else world.start();
  });
 }finally{
  clearTimeout(readyTimer);clearTimeout(deadlineTimer);if(abortHandler)signal?.removeEventListener("abort",abortHandler);
  ah?.stop();
  if(world?.isReady){
   try{const result=await world.logout(30000);log.info("Auction character logout: "+result);}
   catch(error){log.warn("Auction logout request failed: "+String(error));}
  }
  world?.close();socket?.destroy();log.info("Auction world connection closed");
 }
}
/** Dependency injection makes retry and final-failure behaviour testable without any game connection. */
export async function runAuctionJob({env=process.env,signal=new AbortController().signal,now=Date.now,wait=ms=>sleep(ms,undefined,{signal}),attempt=runAuctionAttempt,readSummary=summary,report=finalFailure,logger}={}){
 const profile=getProfile(env);
 if(!AUCTION_KEYS.has(profile.key))throw Error("Only auction profiles may run an auction job");
 const log=logger??prefixed(createLogger("info"),profile.key);
 if(env.WOW_LOGIN_ENABLED!=="true"||env.AUCTION_COLLECTOR_ENABLED!=="true"||env.AUCTION_RULES_APPROVED!=="true"||!env.AUCTION_PUSH_TOKEN){
  log.info("Auction job disabled");return true;
 }
 const job=jobSlot(now(),env.AUCTION_JOB_MANUAL==="true"&&profile.realmName!=="N'Zoth");
 if(!job){log.info("Not the daily 21:00 UTC slot; no character login");return true;}
 let prior;try{prior=await readSummary(env,profile);}catch(error){log.warn("Auction summary unavailable: "+String(error));}
 if(Date.parse(prior?.completed_at??"")>=job.slot){log.info("Auction slot already completed; no character login");return true;}
 let attempts=0,reason="No attempt",build;
 for(let i=1;i<=3&&!signal.aborted&&now()<job.slot+DURATION;i++){
  attempts=i;log.info("Auction job "+job.mode+" attempt "+i+"/3");
  try{
   const result=await attempt({env,profile,job,log,signal,build});
   if(result?.ok){log.info("Auction job completed; character offline");return true;}
   reason=result?.reason??"Incomplete auction scan";
  }catch(error){
   reason=String(error).slice(0,200);
   if(reason.includes("VersionMismatch")||reason.includes("version"))try{const cfg=loadConfig({...env,WOW_ACCOUNT:profile.account,WOW_CHARACTER:profile.character,WOW_REALM:profile.realmName,WOW_LISTENERS:"[]"});build=await resolveBuild(cfg.clientCdn);}catch{}
  }
  log.warn("Auction attempt failed: "+reason);
  if(i<3&&!signal.aborted&&now()+10000<job.slot+DURATION)try{await wait(10000);}catch{break;}
 }
 if(signal.aborted){log.warn("Auction job interrupted; character offline");return false;}
 try{const latest=await readSummary(env,profile);prior=latest??prior;}catch{}
 if(Date.parse(prior?.completed_at??"")>=job.slot){log.info("Auction slot was published; character offline");return true;}
 log.warn(lastScanMessage(prior?.completed_at)+" – "+reason);
 try{await report(env,profile,job,reason,Math.max(1,attempts));}catch(error){log.warn("Could not publish failed-scan status: "+String(error));}
 return false;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{process.loadEnvFile();}catch{}
 const controller=new AbortController();
 for(const sig of ["SIGTERM","SIGINT"])process.once(sig,()=>controller.abort());
 try{if(!await runAuctionJob({signal:controller.signal}))process.exitCode=1;}
 catch(error){console.error("Auction job failed: "+String(error));process.exitCode=1;}
}
