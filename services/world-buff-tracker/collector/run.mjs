import {runCollector} from "./collector.mjs";
import {startResourceSummary} from "./resource-summary.mjs";
try{process.loadEnvFile();}catch{}
startResourceSummary({service:process.env.COLLECTOR_PROFILE??"collector"});
const controller=new AbortController();
for(const signal of ["SIGTERM","SIGINT"])process.once(signal,()=>controller.abort());
await runCollector({signal:controller.signal});
