import {test} from "node:test";
import assert from "node:assert/strict";
import {addGauges,createMeter,mallocHeapMib,startResourceSummary,summarize} from "./resource-summary.mjs";

test("a summary carries process memory and every live gauge",()=>{
 const remove=addGauges("a",()=>({queue:2})),broken=addGauges("b",()=>{throw Error("gone");});
 const out=summarize({service:"s",memory:{rss:104857600,heapUsed:0,heapTotal:0,external:0,arrayBuffers:0}});
 assert.equal(out.process.rss_mib,100);
 assert.deepEqual(out.features.a,{queue:2});
 assert.match(out.features.b.error,/gone/);
 remove();broken();
 assert.deepEqual(summarize({service:"s"}).features,{});
});

test("zero seconds turns it off",async()=>{
 const lines=[];const stop=startResourceSummary({env:{RESOURCE_SUMMARY_SECONDS:"0"},log:l=>lines.push(l)});
 await new Promise(r=>setTimeout(r,20));stop();assert.deepEqual(lines,[]);
});

test("a meter totals each feature, passes results through, and resets",()=>{
 let now=0n;const meter=createMeter(()=>now);
 const work=meter.wrap("chat",ms=>{now+=BigInt(ms)*1000000n;return ms;});
 assert.equal(work(3),3);work(2);
 assert.throws(()=>meter.wrap("buffs",()=>{throw Error("bad");})());
 assert.deepEqual(meter.take(),{chat:{calls:2,cpu_ms:5},buffs:{calls:1,cpu_ms:0}});
 assert.deepEqual(meter.take(),{});
});

test("the malloc heap size is read from the process map",()=>{
 assert.equal(mallocHeapMib("00100000-00300000 rw-p 00000000 00:00 0    [heap]\n"),2);
 assert.equal(mallocHeapMib("00100000-00300000 rw-p 00000000 00:00 0\n"),null);
});
