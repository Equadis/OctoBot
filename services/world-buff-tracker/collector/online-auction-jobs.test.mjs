import {test} from "node:test";
import assert from "node:assert/strict";
import {createOnlineAuctionJobs} from "./online-auction-jobs.mjs";
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test("online daily schedule retries on fresh sessions, keeps success online, allows next day",async()=>{
 let time=Date.parse("2026-12-20T20:59:50Z"),retry=0,success=0,failed=0;
 const queue=createOnlineAuctionJobs({now:()=>time,readSummary:async()=>({}),reportFailure:()=>failed++,onSuccess:()=>success++});
 const take=()=>queue.take({retry:()=>retry++});
 assert.equal(take(),null);time+=20000;assert.equal(take(),null);await tick();
 const first=take();assert.ok(first);assert.equal(take(),null);first.onResult({ok:false});assert.equal(retry,1);
 take().onResult({ok:true});assert.equal(success,1);assert.equal(take(),null);assert.equal(failed,0);
 time+=86400000;assert.equal(take(),null);await tick();assert.ok(take());
});
test("three failed attempts report a single failure; no extra relog",async()=>{
 const time=Date.parse("2026-12-20T21:00:10Z");let retry=0,reported=[];
 const queue=createOnlineAuctionJobs({now:()=>time,readSummary:async()=>({}),reportFailure:(...args)=>reported.push(args)});
 const take=()=>queue.take({retry:()=>retry++});
 assert.equal(take(),null);await tick();
 for(let i=0;i<3;i++)take().onResult({ok:false,reason:"timeout"});
 await tick();assert.equal(retry,2);assert.equal(reported.length,1);assert.equal(reported[0][2],3);assert.equal(take(),null);
});
test("restart after stored success does not repeat the scan",async()=>{
 const time=Date.parse("2026-12-20T21:05:00Z");
 const queue=createOnlineAuctionJobs({now:()=>time,readSummary:async()=>({completed_at:"2026-12-20T21:03:00Z"}),reportFailure:()=>assert.fail()});
 assert.equal(queue.take({}),null);await tick();assert.equal(queue.take({}),null);
});

test("opt-in manual scan is limited to one specified hour and leaves the session online",async()=>{
 let time=Date.parse("2026-12-20T01:05:00Z"),success=0;
 const manualSlot=Date.parse("2026-12-20T01:00:00Z");
 const queue=createOnlineAuctionJobs({now:()=>time,manualSlot,readSummary:async()=>({}),reportFailure:()=>assert.fail(),onSuccess:()=>success++});
 const take=()=>queue.take({retry:()=>assert.fail()});
 assert.equal(take(),null);await tick();const job=take();assert.equal(job.mode,"manual");job.onResult({ok:true});assert.equal(success,1);assert.equal(take(),null);
 time+=3600000;assert.equal(take(),null);
});
