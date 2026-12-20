import {test} from "node:test";
import assert from "node:assert/strict";
import {jobSlot,runAuctionJob,lastScanMessage} from "./auction-job.mjs";
const env={COLLECTOR_PROFILE:"OBPVPAHH",WOW_ACCOUNT:"PBPVPAHH",WOW_CHARACTER:"OBPVPAHH",WOW_LOGIN_ENABLED:"true",AUCTION_COLLECTOR_ENABLED:"true",AUCTION_RULES_APPROVED:"true",AUCTION_PUSH_TOKEN:"test-token"};
const now=()=>Date.parse("2026-12-20T21:00:10Z");
const logger={info(){},warn(){},error(){},debug(){}};
test("daily job slot is 21 UTC and manual starts must explicitly be allowed",()=>{
 assert.deepEqual(jobSlot(now()),{slot:Date.parse("2026-12-20T21:00:00Z"),mode:"daily"});
 assert.equal(jobSlot(now()-3600000),null);
 assert.equal(jobSlot(now()-3600000,true).mode,"manual");
});
test("retry relogs until success and stops without marking failed",async()=>{
 let n=0,reports=0;
 const ok=await runAuctionJob({env,logger,now,wait:async()=>{},readSummary:async()=>({completed_at:null}),attempt:async()=>({ok:++n===2,reason:"timeout"}),report:async()=>{reports++;}});
 assert.equal(ok,true);assert.equal(n,2);assert.equal(reports,0);
});
test("three failed attempts preserve last scan and publish a failure once",async()=>{
 let n=0,record;
 const prior="2026-12-19T23:03:00Z";
 const ok=await runAuctionJob({env,logger,now,wait:async()=>{},readSummary:async()=>({completed_at:prior}),attempt:async()=>{n++;return {ok:false,reason:"timeout"};},report:async(...args)=>record=args});
 assert.equal(ok,false);assert.equal(n,3);assert.equal(record.at(-1),3);assert.match(lastScanMessage(prior),/Recent scan failed – Last scan: 19 Dec 2026.*23:03 UTC/);
});
test("already published and non-scheduled slots never log in",async()=>{
 const attempt=async()=>assert.fail("must not log in");
 assert.equal(await runAuctionJob({env,logger,now,readSummary:async()=>({completed_at:"2026-12-20T21:02:00Z"}),attempt}),true);
 assert.equal(await runAuctionJob({env,logger,now:()=>now()-3600000,attempt}),true);
});
