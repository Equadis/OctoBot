import {test} from "node:test";
import assert from "node:assert/strict";
import {createCollectorDeathAlert} from "./death-alert.mjs";
test("one staff alert per death, no alert from absent health, both factions",async()=>{
 const sent=[],log={info(){},warn(){}};
 for(const [key,faction,npc] of [["OBPVPSW","Alliance","Cazarez"],["OBPVPAHH","Horde","Stampi"]]){
  const alert=createCollectorDeathAlert({profile:{key},token:"test-only",log,fetcher:async(url,opts)=>{sent.push([url,JSON.parse(opts.body)]);return new Response(null,{status:200});}});
  const count=sent.length;alert.health(null);alert.health(100);assert.equal(sent.length,count);
  alert.health(0);alert.health(0);assert.equal(sent.length,count+1);
  assert.equal(sent.at(-1)[0],"https://discord.com/api/v10/channels/1547542264929067038/messages");
  assert.equal(sent.at(-1)[1].content,"<@145988009324576768> "+faction+" Auction House Collector has been slain. Please log in and revive next to Auctioneer "+npc);
  assert.deepEqual(sent.at(-1)[1].allowed_mentions,{parse:[],users:["145988009324576768"]});
  alert.health(100);alert.health(0);assert.equal(sent.length,count+2);
 }
});
