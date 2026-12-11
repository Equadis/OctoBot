/** Compare ways of running the seven collectors against the fake realm. Memory and CPU are read from /proc (Linux).
 *  node collector/testing/bench.mjs [seconds] */
import {execFileSync,spawn} from "node:child_process";
import {createServer} from "node:https";
import {mkdtempSync,readdirSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {Worker} from "node:worker_threads";
import {startFakeRealm} from "./fake-realm.mjs";
import {PROFILES} from "../profiles.mjs";
import {collectorEnv} from "../fleet-config.mjs";
import {PacketWriter} from "../../dist/net/byte-buffer.js";
import {ChatType,WorldOpcode} from "../../dist/protocol/opcodes.js";

const here=name=>fileURLToPath(new URL(name,import.meta.url));
const seconds=Number(process.argv[2]||300);
const keys=Object.keys(PROFILES);

// "threads" runs this file as the host: one process, one worker thread per collector.
if(process.env.BENCH_HOST==="threads"){
 for(const key of keys)new Worker(here("bench-worker.mjs"),{workerData:collectorEnv(key,process.env),env:collectorEnv(key,process.env),resourceLimits:{maxOldGenerationSizeMb:96}});
}else await main();

function yell(){
 const name=Buffer.from("Town Crier"),text=Buffer.from("The citizens of Stormwind are reminded to keep the streets clean.");
 return new PacketWriter().u8(ChatType.MonsterYell).u32LE(0).u64LE(7n).u32LE(name.length+1).bytes(name).u8(0).u64LE(0n).u32LE(text.length+1).bytes(text).u8(0).u8(0).toBuffer();
}

function tree(root){
 if(process.platform!=="linux")return [root];
 const parents=new Map();
 for(const pid of readdirSync("/proc").filter(n=>/^\d+$/.test(n))){
  try{const stat=readFileSync("/proc/"+pid+"/stat","utf8");parents.set(Number(pid),Number(stat.slice(stat.lastIndexOf(")")+2).split(" ")[1]));}catch{}
 }
 const found=[root];
 for(let i=0;i<found.length;i++)for(const [pid,parent] of parents)if(parent===found[i])found.push(pid);
 return found;
}
function sample(roots){
 let pssKb=0,ticks=0,processes=0;
 for(const pid of roots.flatMap(tree)){
  try{
   pssKb+=Number(/^Pss:\s+(\d+)/m.exec(readFileSync("/proc/"+pid+"/smaps_rollup","utf8"))[1]);
   const stat=readFileSync("/proc/"+pid+"/stat","utf8"),fields=stat.slice(stat.lastIndexOf(")")+2).split(" ");
   ticks+=Number(fields[11])+Number(fields[12]);processes++;
  }catch{}
 }
 return {mb:pssKb/1024,cpuSeconds:ticks/100,processes};
}

async function main(){
 const dir=mkdtempSync(join(tmpdir(),"fleet-bench-"));
 const cert=join(dir,"cert.pem"),key=join(dir,"key.pem");
 execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-keyout",key,"-out",cert,"-subj","/CN=localhost","-addext","subjectAltName=DNS:localhost,IP:127.0.0.1"],{stdio:"ignore"});
 let requests=0;const sockets=new Set();let closedBytes=0;
 const ingest=createServer({cert:readFileSync(cert),key:readFileSync(key)},(req,res)=>{
  requests++;req.resume();req.on("end",()=>{const missing=req.method==="GET"&&req.url.startsWith("/api/raid/");res.writeHead(missing?404:200,{"content-type":"application/json"});res.end("{}");});
 });
 ingest.on("connection",socket=>{sockets.add(socket);socket.on("close",()=>{sockets.delete(socket);closedBytes+=socket.bytesRead;});});
 await new Promise(r=>ingest.listen(0,"127.0.0.1",r));
 const received=()=>closedBytes+[...sockets].reduce((sum,s)=>sum+s.bytesRead,0);
 const realm=await startFakeRealm({password:"synthetic-only"});
 const base="https://localhost:"+ingest.address().port;
 const env={PATH:process.env.PATH,HOME:process.env.HOME,SystemRoot:process.env.SystemRoot,MALLOC_ARENA_MAX:"2",NODE_EXTRA_CA_CERTS:cert,
  WOW_PASSWORD:"synthetic-only",WOW_LOGIN_ENABLED:"true",WOW_AUTH_HOST:"127.0.0.1",WOW_AUTH_PORT:String(realm.authPort),WOW_LISTENERS:"[]",WORLD_CHAT_ENABLED:"true",
  METRICS_PUSH_TOKEN:"synthetic-token",METRICS_PUSH_URL:base+"/api/ingest",RAID_STATE_KEY:"synthetic-raid-state-key",AUCTION_PUSH_TOKEN:"synthetic",AUCTION_PUSH_URL:base+"/api/auction/scan"};
 const node=(args,extra)=>spawn(process.execPath,args,{env:{...env,...extra},stdio:"ignore"});
 const modes={
  "one process":()=>[node(["--max-old-space-size=192",here("../fleet.mjs")],{FLEET_PROFILES:keys.join(",")})],
  "one process, seven threads":()=>[node([here("bench.mjs")],{BENCH_HOST:"threads"})],
  "seven processes":()=>keys.map(k=>node(["--max-old-space-size=128",here("../run.mjs")],collectorEnv(k,env))),
  "seven processes under npm (today)":()=>keys.map(k=>spawn("npm",["run","--silent","start:collector"],{cwd:here("../.."),env:{...env,...collectorEnv(k,env)},stdio:"ignore",shell:process.platform==="win32"})),
 };
 const results=[];
 for(const [mode,start] of Object.entries(modes)){
  const children=start();
  const traffic=setInterval(()=>realm.broadcast(WorldOpcode.SMSG_MESSAGECHAT,yell()),200);
  const wait=s=>new Promise(r=>setTimeout(r,s*1000));
  await wait(Math.min(60,seconds/3));
  const online=realm.online().length,from=sample(children.map(c=>c.pid)),bytes=received(),count=requests,started=Date.now();
  const readings=[];
  while(Date.now()-started<seconds*1000){await wait(5);readings.push(sample(children.map(c=>c.pid)).mb);}
  const to=sample(children.map(c=>c.pid)),elapsed=(Date.now()-started)/1000;
  clearInterval(traffic);
  results.push({mode,online,processes:to.processes,avgMb:+(readings.reduce((a,b)=>a+b,0)/readings.length).toFixed(1),peakMb:+Math.max(...readings).toFixed(1),
   cpuPercent:+(100*(to.cpuSeconds-from.cpuSeconds)/elapsed).toFixed(2),uploadKbPerMin:+((received()-bytes)/1024/elapsed*60).toFixed(1),requests:requests-count});
  console.log("BENCH "+JSON.stringify(results.at(-1)));
  for(const child of children)child.kill("SIGTERM");
  await Promise.all(children.map(c=>c.exitCode===null&&c.signalCode===null?new Promise(r=>{const force=setTimeout(()=>{for(const pid of tree(c.pid))try{process.kill(pid,"SIGKILL");}catch{}},20_000);c.once("exit",()=>{clearTimeout(force);r();});}):null));
  await wait(5);
 }
 console.table(results);
 await realm.close();ingest.closeAllConnections();ingest.close();
}
