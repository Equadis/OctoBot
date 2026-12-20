import {test} from "node:test";
import assert from "node:assert/strict";
import {PROFILES,getProfile,nextSlotMs,validateLiveProfile} from "./profiles.mjs";
test("eight distinct accounts and exact job periods",()=>{assert.equal(Object.keys(PROFILES).length,8);assert.equal(new Set(Object.values(PROFILES).map(p=>p.account)).size,8);assert.equal(PROFILES.OBPVESW.raid.period,30);assert.equal(PROFILES.OBPVEORG.raid.period,30);for(const k of ["OBPVEDMFA","OBPVEDMFH"]){assert.equal(PROFILES[k].info.period,20);assert.equal(PROFILES[k].chat.period,5);}for(const k of ["OBPVEAH","OBPVPSW","OVHCSW"])assert.equal(PROFILES[k].info.period,10);});
test("population and chat jobs have distinct global slots over a minute",()=>{
  const slots = new Map();
  for (const [profile, config] of Object.entries(PROFILES)) {
    for (const kind of ["info", "chat"]) {
      const job = config[kind] ?? (kind === "chat" ? config.optionalChat : undefined);
      if (!job) continue;
      const label = `${profile}.${kind}`;
      for (let second = job.offset; second < 60; second += job.period) {
        assert.ok(!slots.has(second), `${label} overlaps ${slots.get(second)} at second ${second}`);
        slots.set(second, label);
      }
    }
  }
});
test("profile fails closed on wrong account or realm",()=>{assert.throws(()=>getProfile({COLLECTOR_PROFILE:"OBPVESW",WOW_ACCOUNT:"OBPVEORG"}));assert.throws(()=>getProfile({COLLECTOR_PROFILE:"OBPVPSW",WOW_REALM:"N'Zoth"}));assert.equal(getProfile({COLLECTOR_PROFILE:"OVHCSW"}).account,"OBHCSW");});
test("clock slots do not drift",()=>{assert.equal(nextSlotMs(10001,10,2),12000);assert.equal(nextSlotMs(12000,10,2),22000);});

test("live jobs fail closed if their enablement or private variables are missing",()=>{for(const key of Object.keys(PROFILES)){const p=getProfile({COLLECTOR_PROFILE:key});assert.throws(()=>validateLiveProfile(p,{}),/METRICS_PUSH_TOKEN/);assert.doesNotThrow(()=>validateLiveProfile(p,{METRICS_PUSH_TOKEN:"test-only",RAID_STATE_KEY:"synthetic-key-for-test",WORLD_CHAT_ENABLED:"true",AUCTION_PUSH_TOKEN:"test-only",AUCTION_COLLECTOR_ENABLED:"true",AUCTION_RULES_APPROVED:"true"}));}assert.throws(()=>validateLiveProfile(getProfile({COLLECTOR_PROFILE:"OBPVEAH"}),{METRICS_PUSH_TOKEN:"test-only"}),/AUCTION_PUSH_TOKEN/);});

test("PvP and Hardcore World Chat can be enabled without changing their other jobs",()=>{
 for(const key of ["OBPVPSW","OBPVPAHH","OVHCSW"]){
  const off=getProfile({COLLECTOR_PROFILE:key});
  const on=getProfile({COLLECTOR_PROFILE:key,WORLD_CHAT_ENABLED:"true"});
  assert.equal(off.chat,undefined);
  assert.equal(on.chat.period,key==="OVHCSW"?10:20);
  assert.deepEqual({...on,chat:undefined},off);
 }
 assert.equal(getProfile({COLLECTOR_PROFILE:"OBPVEAH",WORLD_CHAT_ENABLED:"true"}).chat,undefined);
});

test("Horde AH profile uses its own login and character and faction chat without duplicate population polling",()=>{
 const p=getProfile({COLLECTOR_PROFILE:"OBPVPAHH",WOW_ACCOUNT:"PBPVPAHH",WOW_CHARACTER:"OBPVPAHH",WOW_REALM:"Y'Shaarj",WORLD_CHAT_ENABLED:"true"});
 assert.equal(p.account,"PBPVPAHH");assert.equal(p.character,"OBPVPAHH");assert.equal(p.auction,true);assert.equal(p.role,"ah");assert.equal(p.info,undefined);assert.equal(p.chat.period,20);
 assert.throws(()=>getProfile({COLLECTOR_PROFILE:"OBPVPAHH",WOW_ACCOUNT:"OBPVPSW"}));
});
