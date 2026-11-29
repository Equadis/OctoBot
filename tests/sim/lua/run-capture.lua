-- Runs tools/sim/OctoCombatCapture/OctoCombatCapture.lua under LuaJIT against a scripted mock of the 1.12 client, then prints the
-- saved variable the way WTF/Account/.../SavedVariables/OctoCombatCapture.lua would contain it.
-- EVERYTHING HERE IS SYNTHETIC: the combat lines are invented to exercise the addon and the importer. They are not observations of OctoWoW.
-- Usage: luajit tests/sim/lua/run-capture.lua
local now=0
function GetTime() return now end
local frames={}
function CreateFrame()
 local f={scripts={},events={}}
 function f:SetScript(name,fn) self.scripts[name]=fn end
 function f:RegisterEvent(e) self.events[e]=true end
 function f:UnregisterEvent(e) self.events[e]=nil end
 table.insert(frames,f)
 return f
end
DEFAULT_CHAT_FRAME={AddMessage=function(_,m) io.stderr:write(m.."\n") end}
SlashCmdList={}

-- ---- scripted player state ------------------------------------------------------------------------------------
local power,combo,health,targetHealth=100,0,3000,100
function UnitClass() return "Rogue","ROGUE" end
function UnitRace() return "Human","Human" end
function GetBuildInfo() return "1.12.1","5875","Sep 19 2006" end
function UnitLevel(unit) if unit=="target" then return 63 end return 60 end
function GetNumTalentTabs() return 3 end
function GetNumTalents(tab) return 3 end
local ranks={[1]={0,2,0},[2]={5,0,0},[3]={0,0,0}}
function GetTalentInfo(tab,i) return "Talent","icon",1,1,ranks[tab][i] end
local items={[16]="|cff1eff00|Hitem:12345:0:0:0|h[Synthetic Dagger]|h|r"}
function GetInventoryItemLink(unit,slot) return items[slot] end
function UnitBuff(unit,i) if i==1 then return "Interface\\Icons\\Spell_Nature_Sprint" end return nil end
function UnitExists(unit) return unit=="target" or unit=="player" end
function UnitClassification() return "worldboss" end
function UnitCreatureType() return "Humanoid" end
function UnitStat(unit,i) return 100+i,100+i,0,0 end
function UnitAttackPower() return 100,50,0 end
function UnitRangedAttackPower() return 0,0,0 end
function GetCritChance() return 7.5 end
function GetRangedCritChance() return 3.2 end
function GetSpellCritChance() return 1.1 end
function GetDodgeChance() return 4.2 end
function GetParryChance() return 5.0 end
function GetBlockChance() return 0 end
function UnitDamage() return 40,60,20,30,0,0,1 end
function UnitAttackSpeed() return 1.8,1.4 end
function UnitAttackBothHands() return 300,0,300,0 end
function UnitArmor() return 900,900,0,0 end
function UnitHealthMax(unit) if unit=="target" then return 100000 end return 3000 end
function UnitHealth(unit) if unit=="target" then return targetHealth*1000 end return health end
function UnitManaMax() return 100 end
function UnitPowerType() return 3 end
function UnitMana() return power end
function GetComboPoints() return combo end

dofile("tools/sim/OctoCombatCapture/OctoCombatCapture.lua")
local frame=frames[1]
local function fire(ms,eventName,text)
 now=ms/1000
 event=eventName;arg1=text
 frame.scripts.OnEvent()
end
local function tick(ms)
 local elapsed=ms/1000-now
 now=ms/1000
 arg1=elapsed
 if frame.scripts.OnUpdate then frame.scripts.OnUpdate() end
end
local function slash(ms,msg) now=ms/1000;SlashCmdList["OCTOCOMBATCAPTURE"](msg) end

-- ---- the scripted session -------------------------------------------------------------------------------------
slash(0,"start")
slash(100,"snap")
slash(200,"mark T01-attack-table")
local swing={
 {1500,"CHAT_MSG_COMBAT_SELF_HITS","You hit Synthetic Dummy for 52."},
 {3300,"CHAT_MSG_COMBAT_SELF_HITS","You crit Synthetic Dummy for 104."},
 {5100,"CHAT_MSG_COMBAT_SELF_MISSES","You miss Synthetic Dummy."},
 {6900,"CHAT_MSG_COMBAT_SELF_MISSES","You attack. Synthetic Dummy dodges."},
 {8700,"CHAT_MSG_COMBAT_SELF_HITS","You hit Synthetic Dummy for 41. (glancing)"},
 {10500,"CHAT_MSG_COMBAT_SELF_HITS","You hit Synthetic Dummy for 55."},
 {11000,"CHAT_MSG_SPELL_SELF_DAMAGE","Your Sinister Strike hits Synthetic Dummy for 90."},
 {12500,"CHAT_MSG_SPELL_SELF_DAMAGE","Your Eviscerate was dodged by Synthetic Dummy."},
 {13000,"CHAT_MSG_SPELL_SELF_DAMAGE","Your Eviscerate crits Synthetic Dummy for 640."},
 {14000,"CHAT_MSG_SPELL_PERIODIC_CREATURE_DAMAGE","Synthetic Dummy suffers 30 Bleed damage from your Rupture."},
 {16000,"CHAT_MSG_SPELL_PERIODIC_CREATURE_DAMAGE","Synthetic Dummy suffers 30 Bleed damage from your Rupture."},
 {17000,"CHAT_MSG_COMBAT_CREATURE_VS_SELF_HITS","Synthetic Dummy hits you for 120."},
 {17500,"CHAT_MSG_COMBAT_CREATURE_VS_SELF_MISSES","Synthetic Dummy attacks. You dodge."}
}
local si=1
for ms=500,18000,500 do
 while si<=table.getn(swing) and swing[si][1]<=ms do fire(swing[si][1],swing[si][2],swing[si][3]);si=si+1 end
 if ms==2000 or ms==4000 or ms==6000 then power=power+20 end   -- synthetic energy ticks
 if ms==11000 then combo=1 end
 if ms==13000 then combo=0 end
 tick(ms)
end
slash(18100,"mark T02-aura")
fire(18500,"CHAT_MSG_SPELL_PERIODIC_SELF_BUFFS","You gain Flurry.")
fire(19000,"CHAT_MSG_SPELL_PERIODIC_SELF_BUFFS","You gain 20 Energy from Vigor.")
fire(21500,"CHAT_MSG_SPELL_AURA_GONE_SELF","Flurry fades from you.")
fire(22000,"CHAT_MSG_COMBAT_HOSTILE_DEATH","Synthetic Dummy dies.")
fire(22500,"CHAT_MSG_COMBAT_SELF_HITS","This line is not a recognised combat message.")
slash(23000,"stop")

-- ---- print the saved variable -------------------------------------------------------------------------------------
print("OctoCombatCaptures = {")
for i=1,table.getn(OctoCombatCaptures) do print('  "'..OctoCombatCaptures[i]..'",') end
print("}")
