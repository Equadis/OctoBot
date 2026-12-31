/** All listed collectors in one process: node --max-old-space-size=192 collector/fleet.mjs */
import {runCollector} from "./collector.mjs";
import {collectorEnv,fleetKeys} from "./fleet-config.mjs";
import {createSupervisor} from "./supervisor.mjs";
import {startResourceSummary} from "./resource-summary.mjs";

try{process.loadEnvFile();}catch{}
const keys=fleetKeys(process.env);
startResourceSummary({service:"fleet"});
const maxRssMb=Number(process.env.FLEET_MAX_RSS_MB||350);
const supervisor=createSupervisor({
 keys,
 run:runCollector,
 envFor:key=>collectorEnv(key,process.env),
 fatal:error=>{console.error("FLEET unowned error; exiting for restart: "+(error?.stack??error));process.exit(1);},
});
process.on("uncaughtException",error=>supervisor.uncaught(error));
process.on("unhandledRejection",error=>supervisor.uncaught(error));

let overLimit=0;
function report(){
 const rssMb=Math.round(process.memoryUsage.rss()/1048576);
 console.log("FLEET "+JSON.stringify({time:new Date().toISOString(),rssMb,collectors:supervisor.health()}));
 // A leak must restart the service before it becomes a bill. Three readings in a row, so one auction upload cannot trip it.
 overLimit=rssMb>maxRssMb?overLimit+1:0;
 if(overLimit>=3){console.error("FLEET memory "+rssMb+" MB stayed above "+maxRssMb+" MB; exiting for restart");process.exit(1);}
}
const timer=setInterval(report,60_000);

let stopping=false;
for(const signal of ["SIGTERM","SIGINT"])process.on(signal,async()=>{
 if(stopping)return;
 stopping=true;
 clearInterval(timer);
 setTimeout(()=>process.exit(0),15_000).unref();
 await supervisor.stop();
 process.exit(0);
});
console.log("FLEET starting "+keys.join(", "));
await supervisor.start();
