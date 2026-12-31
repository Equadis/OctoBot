/**
 * One JSON line a minute saying where this process's memory is. rss rising while heap_used and
 * external stay flat points at the allocator; a rising gauge names the cache that is growing.
 * RESOURCE_SUMMARY_SECONDS=0 turns it off.
 */
import {readFileSync} from "node:fs";
import {monitorEventLoopDelay} from "node:perf_hooks";

const gauges=new Map();
/** Report `read()` under `key` in every summary until the returned function is called. */
export function addGauges(key,read){gauges.set(key,read);return ()=>{if(gauges.get(key)===read)gauges.delete(key);};}

/**
 * Time spent inside each feature's synchronous handlers. They run on the main thread and do not
 * wait, so elapsed time is CPU time. `take()` returns the totals since the last call and resets.
 */
export function createMeter(clock=()=>process.hrtime.bigint()){
 const totals=new Map();
 return {
  wrap(feature,fn){return (...args)=>{const started=clock();try{return fn(...args);}finally{const t=totals.get(feature)??{calls:0,ns:0n};t.calls++;t.ns+=clock()-started;totals.set(feature,t);}};},
  take(){const out={};for(const [feature,t] of totals)out[feature]={calls:t.calls,cpu_ms:Math.round(Number(t.ns)/1e5)/10};totals.clear();return out;},
 };
}

const mib=bytes=>Math.round(bytes/104857.6)/10;
/** Size of glibc's main heap. Growth here with a flat heap_used is native memory, not a JS cache. */
export function mallocHeapMib(maps){
 try{const range=/^([0-9a-f]+)-([0-9a-f]+) .*\[heap\]$/m.exec(maps??readFileSync("/proc/self/maps","utf8"));
  return range?mib(Number.parseInt(range[2],16)-Number.parseInt(range[1],16)):null;
 }catch{return null;}
}
export function summarize({service,memory=process.memoryUsage(),uptime=process.uptime(),cpu=process.cpuUsage(),loopDelayMs=0,handles=process.getActiveResourcesInfo()}){
 const features={};
 for(const [key,read] of gauges){try{features[key]=read();}catch(error){features[key]={error:String(error).slice(0,80)};}}
 return {type:"resource_summary",service,node:process.version,uptime_seconds:Math.round(uptime),
  process:{rss_mib:mib(memory.rss),heap_used_mib:mib(memory.heapUsed),heap_total_mib:mib(memory.heapTotal),external_mib:mib(memory.external),array_buffers_mib:mib(memory.arrayBuffers),malloc_heap_mib:mallocHeapMib(),
   cpu_seconds:Math.round((cpu.user+cpu.system)/1e5)/10,event_loop_delay_p99_ms:Math.round(loopDelayMs),active_resources:handles.length},
  features};
}

export function startResourceSummary({service,env=process.env,log=console.log}={}){
 const seconds=Number(env.RESOURCE_SUMMARY_SECONDS??60);
 if(!(seconds>0))return ()=>{};
 const delay=monitorEventLoopDelay({resolution:100});delay.enable();
 const timer=setInterval(()=>{log(JSON.stringify(summarize({service,loopDelayMs:delay.percentile(99)/1e6})));delay.reset();},seconds*1000);
 timer.unref();
 return ()=>{clearInterval(timer);delay.disable();};
}
