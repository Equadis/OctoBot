import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import {pegRoute} from "../peg-tracker.mjs";

async function harness(){
 const db=new DatabaseSync(":memory:");
 db.exec(await readFile(new URL("../migrations/0016_peg_tracker.sql",import.meta.url),"utf8"));
 const statement=(sql,args=[])=>({bind:(...a)=>statement(sql,a),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)});
 const env={METRICS_PUSH_TOKEN:"t",DB:{prepare:sql=>statement(sql),batch:async list=>{for(const s of list)await s.run();}}};
 const call=async(path,body,token="t")=>{
  const url=new URL("https://x"+path);
  const request=new Request(url,body?{method:"POST",headers:{authorization:"Bearer "+token},body:JSON.stringify(body)}:{});
  return pegRoute(request,url,env,(b,status=200)=>({status,body:b}));
 };
 const start=Date.now()-3000_000;
 const see=(minutes,online,area)=>call("/api/peg/observe",{character:"Elfpegger",account:"PBPVPAHH",at:new Date(start+minutes*60_000).toISOString(),online,area,level:10,classId:4});
 return {call,see,start,rows:async(query="")=>(await call("/api/peg/history"+query)).body.history.reverse()};
}
const minutes=(h,iso)=>iso&&(Date.parse(iso)-h.start)/60_000;

test("stores one row per change and closes the previous one",async()=>{
 const h=await harness();
 await h.see(0,true,141);await h.see(5,true,141);await h.see(7,true,148);await h.see(8,false,null);
 assert.deepEqual((await h.rows()).map(r=>[r.area,r.online,minutes(h,r.from),minutes(h,r.to)]),[[141,true,0,7],[148,true,7,8],[null,false,8,null]]);
 const me=(await h.call("/api/peg/state")).body.characters.find(c=>c.name==="Elfpegger");
 assert.equal(me.online,false);assert.equal(minutes(h,me.lastSeenAt),8);
});

test("unobserved time is never counted, and late reports are ignored",async()=>{
 const h=await harness();
 await h.see(0,true,141);await h.see(5,true,141);await h.see(30,true,141);await h.see(20,true,999);
 assert.deepEqual((await h.rows()).map(r=>[r.area,minutes(h,r.from),minutes(h,r.to),r.afterGap]),[[141,0,5,false],[141,30,null,true]]);
});

test("rejects bad writers and unknown names",async()=>{
 const h=await harness();
 assert.equal((await h.call("/api/peg/observe",{},"wrong")).status,401);
 assert.equal((await h.call("/api/peg/observe",{character:"Someone",account:"PBPVPAHH",at:new Date().toISOString(),online:true,area:1,level:1,classId:1})).status,400);
 assert.equal((await h.call("/api/peg/history?character=Someone")).status,400);
});
