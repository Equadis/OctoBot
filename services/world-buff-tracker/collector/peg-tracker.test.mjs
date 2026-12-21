import test from "node:test";
import assert from "node:assert/strict";
import {createPegTracker} from "./peg-tracker.mjs";

const flush=()=>new Promise(r=>setImmediate(r));
function harness(ok=()=>true){
 let time=Date.parse("2026-12-21T10:00:00Z");const posted=[],calls=[];
 const tracker=createPegTracker({character:"Elfpegger",account:"OBPVPSW",url:"https://x/api/peg/observe",token:"t",log:{info(){},warn(){}},now:()=>time,
  fetchImpl:async(_u,o)=>{if(!ok())return {ok:false,status:503};posted.push(JSON.parse(o.body));return {ok:true,status:202};}});
 const world={isReady:true,addFriend:n=>calls.push("add "+n),requestFriendList:()=>calls.push("list")};
 tracker.connected(world);
 return {tracker,posted,calls,advance:ms=>{time+=ms;}};
}

test("reports only changes, plus a confirmation every five minutes",async()=>{
 const h=harness();
 h.tracker.status({result:6,guid:7n,areaId:141,level:12,classId:4});await flush();
 h.tracker.list({friends:[{guid:7n,online:true,areaId:141}]});await flush();
 assert.equal(h.posted.length,1);
 h.tracker.list({friends:[{guid:7n,online:true,areaId:148}]});await flush();
 h.advance(5*60_000);h.tracker.list({friends:[{guid:7n,online:true,areaId:148}]});await flush();
 h.tracker.status({result:3,guid:7n});await flush();
 assert.deepEqual(h.posted.map(p=>[p.online,p.area]),[[true,141],[true,148],[true,148],[false,null]]);
});

test("ignores other friends and keeps unsent changes in order",async()=>{
 let up=false;const h=harness(()=>up);
 h.tracker.status({result:7,guid:7n});await flush();
 h.tracker.status({result:2,guid:9n,areaId:1});
 h.tracker.status({result:2,guid:7n,areaId:141});await flush();
 up=true;h.tracker.poll();await flush();
 assert.deepEqual(h.posted.map(p=>p.online),[false,true]);
});

test("an existing friend entry is read from the list",async()=>{
 const h=harness();
 h.tracker.status({result:8,guid:7n});
 assert.deepEqual(h.calls,["add Elfpegger","list"]);
});
