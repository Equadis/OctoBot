-- OctoCombatCapture 0.2.0. Vanilla 1.12 client (Lua 5.0). Local only: no network, no automatic upload, no character names.
-- Records combat message events, plus the context a test needs to be reproducible:
--   CONTEXT   once at the start: race, class, level, client build, talents, equipped item ids, active buffs, target level/class
--   MARK      a label you type (/octocombat mark T01) so one capture can hold several tests
--   SNAPSHOT  your combat stats at that moment (/octocombat snap), for comparing with the planner sheet
--   SAMPLE    power, combo points and health twice a second, so resource ticks and costs can be measured
--   CHAT_MSG_* the combat text itself
-- Every record is  OCTOCOMBAT1|session|sequence|milliseconds|KIND|hex(payload)  so the file can be parsed without executing Lua.
local events={
 "CHAT_MSG_COMBAT_SELF_HITS","CHAT_MSG_COMBAT_SELF_MISSES",
 "CHAT_MSG_SPELL_SELF_DAMAGE","CHAT_MSG_SPELL_SELF_BUFF",
 "CHAT_MSG_SPELL_PERIODIC_SELF_DAMAGE","CHAT_MSG_SPELL_PERIODIC_SELF_BUFFS",
 "CHAT_MSG_SPELL_AURA_GONE_SELF","CHAT_MSG_SPELL_BREAK_AURA",
 "CHAT_MSG_COMBAT_PET_HITS","CHAT_MSG_COMBAT_PET_MISSES",
 "CHAT_MSG_SPELL_PET_DAMAGE","CHAT_MSG_SPELL_PET_BUFF",
 "CHAT_MSG_COMBAT_CREATURE_VS_SELF_HITS","CHAT_MSG_COMBAT_CREATURE_VS_SELF_MISSES",
 "CHAT_MSG_SPELL_CREATURE_VS_SELF_DAMAGE","CHAT_MSG_SPELL_CREATURE_VS_SELF_BUFF",
 "CHAT_MSG_SPELL_PERIODIC_CREATURE_DAMAGE","CHAT_MSG_SPELL_PERIODIC_CREATURE_BUFFS",
 "CHAT_MSG_COMBAT_HOSTILE_DEATH","CHAT_MSG_COMBAT_FRIENDLY_DEATH"
}
local frame=CreateFrame("Frame")
local started,session,n=nil,nil,0
local cap=60000
local sampleEvery,sinceSample=0.5,0
local function say(s) DEFAULT_CHAT_FRAME:AddMessage("OctoCombatCapture: "..s) end
local function hex(s)
 local out={}
 for i=1,string.len(s) do out[i]=string.format("%02x",string.byte(s,i)) end
 return table.concat(out)
end
local function append(kind,payload)
 if not started then return end
 local ms=math.floor((GetTime()-started)*1000+.5)
 n=n+1
 table.insert(OctoCombatCaptures,table.concat({"OCTOCOMBAT1",session,n,ms,kind,hex(payload or "")},"|"))
end
-- Reads a value that may not exist in this client; returns "?" instead of failing.
local function safe(fn,a,b)
 if type(fn)~="function" then return "?" end
 local ok,r1,r2,r3,r4,r5,r6,r7=pcall(fn,a,b)
 if not ok or r1==nil then return "?" end
 local parts={tostring(r1)}
 if r2~=nil then table.insert(parts,tostring(r2)) end
 if r3~=nil then table.insert(parts,tostring(r3)) end
 if r4~=nil then table.insert(parts,tostring(r4)) end
 if r5~=nil then table.insert(parts,tostring(r5)) end
 if r6~=nil then table.insert(parts,tostring(r6)) end
 if r7~=nil then table.insert(parts,tostring(r7)) end
 return table.concat(parts,",")
end
local function context()
 local _,class=UnitClass("player")
 local _,race=UnitRace("player")
 local version,build,date=GetBuildInfo()
 local lines={}
 table.insert(lines,"addon=0.2.0")
 table.insert(lines,"race="..tostring(race))
 table.insert(lines,"class="..tostring(class))
 table.insert(lines,"level="..tostring(UnitLevel("player")))
 table.insert(lines,"client="..tostring(version).."/"..tostring(build).."/"..tostring(date))
 local talents={}
 for tab=1,GetNumTalentTabs() do
  for i=1,GetNumTalents(tab) do
   local _,_,_,_,rank=GetTalentInfo(tab,i)
   if type(rank)=="number" and rank>0 then table.insert(talents,tab.."."..i.."="..rank) end
  end
 end
 table.insert(lines,"talents="..table.concat(talents,";"))
 local items={}
 for slot=1,19 do
  local link=GetInventoryItemLink("player",slot)
  if link then
   local _,_,id=string.find(link,"item:(%d+)")
   if id then table.insert(items,slot.."="..id) end
  end
 end
 table.insert(lines,"items="..table.concat(items,";"))
 local buffs={}
 for i=1,32 do
  local texture=UnitBuff("player",i)
  if texture then table.insert(buffs,texture) end
 end
 table.insert(lines,"buffs="..table.concat(buffs,";"))
 if UnitExists("target") then
  table.insert(lines,"target="..tostring(UnitLevel("target")).."/"..tostring(UnitClassification("target")).."/"..tostring(UnitCreatureType("target")))
 else
  table.insert(lines,"target=none")
 end
 return table.concat(lines,"\n")
end
-- Combat stats as the client reports them; the planner sheet is compared with these.
local function snapshot()
 local lines={}
 for i=1,5 do table.insert(lines,"stat"..i.."="..safe(UnitStat,"player",i)) end
 table.insert(lines,"attackPower="..safe(UnitAttackPower,"player"))
 table.insert(lines,"rangedAttackPower="..safe(UnitRangedAttackPower,"player"))
 table.insert(lines,"meleeCrit="..safe(GetCritChance))
 table.insert(lines,"rangedCrit="..safe(GetRangedCritChance))
 table.insert(lines,"spellCrit="..safe(GetSpellCritChance))
 table.insert(lines,"dodge="..safe(GetDodgeChance))
 table.insert(lines,"parry="..safe(GetParryChance))
 table.insert(lines,"block="..safe(GetBlockChance))
 table.insert(lines,"damage="..safe(UnitDamage,"player"))
 table.insert(lines,"speed="..safe(UnitAttackSpeed,"player"))
 table.insert(lines,"skill="..safe(UnitAttackBothHands,"player"))
 table.insert(lines,"armor="..safe(UnitArmor,"player"))
 table.insert(lines,"health="..safe(UnitHealthMax,"player"))
 table.insert(lines,"power="..safe(UnitManaMax,"player"))
 table.insert(lines,"powerType="..safe(UnitPowerType,"player"))
 return table.concat(lines,"\n")
end
local function sample()
 local targetHealth="-"
 if UnitExists("target") then
  local max=UnitHealthMax("target")
  if max and max>0 then targetHealth=math.floor(UnitHealth("target")*100/max+.5) end
 end
 append("SAMPLE",UnitMana("player")..","..UnitPowerType("player")..","..GetComboPoints()..","..UnitHealth("player")..","..tostring(targetHealth))
end
local function stop(reason)
 if not started then say("No active capture.");return end
 append("END",reason)
 started=nil
 frame:SetScript("OnUpdate",nil)
 for i=1,table.getn(events) do frame:UnregisterEvent(events[i]) end
 say("Capture stopped. Log out or /reload to save the local file.")
end
local function start()
 if started then say("Already recording.");return end
 if type(OctoCombatCaptures)~="table" then OctoCombatCaptures={} end
 if table.getn(OctoCombatCaptures)>200000 then say("Saved capture limit reached. Export then clear.");return end
 session=tostring(table.getn(OctoCombatCaptures)+1)
 started=GetTime();n=0;sinceSample=0
 append("START","")
 append("CONTEXT",context())
 for i=1,table.getn(events) do frame:RegisterEvent(events[i]) end
 frame:SetScript("OnUpdate",function()
  sinceSample=sinceSample+arg1
  if sinceSample>=sampleEvery then
   sinceSample=0
   if n>=cap then stop("limit");return end
   sample()
  end
 end)
 say("Recording combat text locally. Other players' names can appear in combat lines. /octocombat stop to finish.")
end
frame:SetScript("OnEvent",function()
 if not started or type(arg1)~="string" then return end
 if n>=cap then stop("limit");return end
 append(event,arg1)
end)
SLASH_OCTOCOMBATCAPTURE1="/octocombat"
SlashCmdList["OCTOCOMBATCAPTURE"]=function(msg)
 local _,_,command,rest=string.find(msg or "","^(%S*)%s*(.-)$")
 if command=="start" then start()
 elseif command=="stop" then stop("manual")
 elseif command=="mark" then
  if not started then say("Start a capture first.") elseif rest=="" then say("Usage: /octocombat mark LABEL") else append("MARK",rest);say("Marked: "..rest) end
 elseif command=="snap" then
  if not started then say("Start a capture first.") else append("SNAPSHOT",snapshot());say("Stats snapshot recorded.") end
 elseif command=="status" then
  if started then say("Recording, "..n.." records in this session.") else say("Not recording.") end
 elseif command=="clear" and not started then OctoCombatCaptures={};say("Saved captures cleared.")
 else say("Commands: start, stop, mark LABEL, snap, status, clear (irreversible).") end
end
