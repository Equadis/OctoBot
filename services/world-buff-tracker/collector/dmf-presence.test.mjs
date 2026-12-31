import {test} from "node:test";
import assert from "node:assert/strict";
import {createDmfPresence} from "./dmf-presence.mjs";
const faire=name=>name==="Sayge";

test("a Faire NPC is found whether it is named before or after it is seen",()=>{
 const late=createDmfPresence(faire);late.see({guid:1n,entry:10});
 assert.equal(late.faireNpc(),null);late.named(10,"Sayge");assert.equal(late.faireNpc(),"Sayge");
 const early=createDmfPresence(faire);early.named(10,"Sayge");early.see({guid:1n,entry:10});
 assert.equal(early.faireNpc(),"Sayge");
});

test("creatures known not to be Faire staff are not retained",()=>{
 const p=createDmfPresence(faire);
 p.see({guid:1n,entry:20});p.see({guid:2n,entry:20});p.see({guid:3n,entry:10});
 p.named(20,"Stormwind Guard");
 assert.equal(p.sizes().dmf_tracked,1);
 p.see({guid:4n,entry:20});
 assert.equal(p.sizes().dmf_tracked,1);
});

test("the Faire is gone once its last NPC leaves view",()=>{
 const p=createDmfPresence(faire);p.named(10,"Sayge");p.see({guid:1n,entry:10});p.see({guid:2n,entry:10});
 p.gone(1n);assert.equal(p.faireNpc(),"Sayge");p.gone(2n);assert.equal(p.faireNpc(),null);
});
