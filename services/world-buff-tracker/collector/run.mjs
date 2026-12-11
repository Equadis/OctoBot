import {runCollector} from "./collector.mjs";
try{process.loadEnvFile();}catch{}
const controller=new AbortController();
for(const signal of ["SIGTERM","SIGINT"])process.once(signal,()=>controller.abort());
await runCollector({signal:controller.signal});
