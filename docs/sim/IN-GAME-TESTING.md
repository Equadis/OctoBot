# OctoSim in-game testing (M8)

Why this exists: the simulator is internally consistent but nothing in it has been compared with OctoWoW. The only way to change that is measured data from the real client. This document is the procedure. It does not claim any number: every expected value comes from the planner (the simulator's own assumption) and the capture says whether the game agrees.

Status: the capture addons have **never been run in the game**. The Lua passes a Lua 5.0 compatibility lint (EqDebug's `Scripts/lint_lua50.py` and a subset in `tests/sim/combat-capture-pipeline.test.mjs`) and runs under a scripted mock of the 1.12 client. Test 0 below is the first real run; expect to report problems with it.

## What was reused

| Source | Reused for |
|---|---|
| `tools/sim/OctoCombatCapture` (0.1 raw text recorder) | Extended to 0.2.0: adds a CONTEXT record (race, class, level, build, talents, item ids, buffs, target level), `/octocombat mark`, `/octocombat snap` (client stat sheet) and half-second SAMPLE records (power, combo points, health). Same `OCTOCOMBAT1` record format, so the original importer still works. |
| `tools/sim/OctoStatCapture` | Unchanged. The base-stat tests (B1 to B3). |
| `tools/sim/evidence-capture/OctoSimCapture` | Unchanged. Spellbook names and ranks (the spell ids it records are only as good as `GetSpellLink` in the client). |
| `D:\EqDebug` | Its Lua 5.0 lint script is the compatibility gate (run it on the addons); its approach (scripted mock client under LuaJIT) is the model for `tests/sim/lua/run-capture.lua`. Its profiler, UI and exporter are performance tools and are not reused. |
| `tools/sim/combat-captures.mjs`, `docs/sim/core/combat-log-verification.mjs`, `combat-statistics.mjs` | The existing raw parser, normalized-log importer and statistics. New code feeds them; it does not replace them. |

New: `tools/sim/combat-text.mjs` (message parser), `combat-normalize.mjs` (raw session to `octosim-combat-log-v1`), `combat-analyse.mjs` and `analyse-combat-capture.mjs` (measurements and expectation checks), `install-addons.ps1`.

The combat message patterns are the standard English 1.12 ones. They have not been checked against an OctoWoW capture. Any line the parser does not recognise is listed in the output under `rejected` and the log is marked incomplete; it is never counted as zero. If your first capture has many rejected lines, send me the list and I will extend the parser.

## Install

Close the game. From the repository root, in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File tools\sim\install-addons.ps1 -AddOns "D:\Octowow\Interface\AddOns"
```

Add `-IncludeSpellbook` to also install the spellbook capture. Add `-Remove` to uninstall. Only those addon folders are touched. To do it by hand, copy `tools/sim/OctoCombatCapture` and `tools/sim/OctoStatCapture` into `D:\Octowow\Interface\AddOns\`.

Saved files appear after you log out or `/reload`, in `D:\Octowow\WTF\Account\<ACCOUNT>\SavedVariables\` as `OctoCombatCapture.lua`, `OctoStatCapture.lua` and `OctoSimCapture.lua`. Back up the original before clearing anything.

Analyse a capture (reads the file, never runs Lua):

```powershell
node tools\sim\analyse-combat-capture.mjs "D:\Octowow\WTF\Account\<ACCOUNT>\SavedVariables\OctoCombatCapture.lua" --out captures\run1
```

It writes `normalized-log-<session>.json`, `analysis-<session>.json` and, unless `--keep-names`, `names-<session>.local.json` (unit names, keep that file private; the other two contain no names). Add `--expect expectations.json` to check measured rates against the planner values (format at the end).

## What to send back

1. `analysis-*.json` and `normalized-log-*.json` for each session.
2. The planner **Export** (build JSON) for the build you tested, so the simulator can run the same build.
3. For the stat tests, only the `OCTOSTAT1` lines from `OctoStatCapture.lua`.
4. A note of anything that did not behave as written here (addon errors, missing messages, a test you could not do).

Names: the combat text can contain other players' names. The normalizer replaces unit names with `unit-1, unit-2`. Do not send the raw SavedVariables file or the WTF folder.

## Rules for every test

- One build per capture. Do not change gear, talents or buffs inside a test; start a new `/octocombat start` session instead (or `mark` a new label if the change is the point of the test).
- Out of combat: `/octocombat start`, then `/octocombat snap` (records the client's stat sheet), then `/octocombat mark <LABEL>`, do the actions, `/octocombat stop`. `/octocombat status` shows whether it is recording.
- The CONTEXT record (talents, item ids, buffs, target level) is written automatically at `start`. Target the dummy before `start` so its level is recorded.
- Sample size: a rate of 8% needs about 1000 attempts for a 95% interval of about plus or minus 1.7 points. The analysis reports the interval; a result with fewer than 300 attempts is reported as insufficient, not as a verdict.
- No consumables, food, flasks, world buffs or party buffs unless the test says so. Remove visible buffs first.
- A passing check means "the planner value lies inside the 95% interval of what you measured". It is evidence, not proof of a formula.

## Test target

A level-63 target that cannot kill you and does not die: a training dummy, or any equivalent you can sustain. The capture stores the target level. If your dummy is a different level, run the tests anyway and tell me; the planner target level is an input.

## Priority checklist

Tests are ordered by how many classes they unblock. Rogue is the first end-to-end candidate, so the Rogue tests come with it. Time estimates assume 2.0 s main hand swings.

### Priority 0: first run (10 minutes, any class)

| ID | What | How | Done when |
|---|---|---|---|
| T0 | Addon loads and records | Install. Log in. `/octocombat status` (should say "Not recording"). `/octocombat start`, hit the dummy for 30 seconds, `/octocombat mark T0`, `/octocombat snap`, `/octocombat stop`, `/reload`. Run the analysis command. | The analysis command writes its output files and shows `rejectedLines` close to 0 (its exit code is 1 while any line is unrecognised). Send me the output either way. |
| T0b | Stat addon | A level-60 character with no gear, no buffs, no talent points, out of combat, not shapeshifted: `/octostat`. Logout. | One `OCTOSTAT1` line saved. |

### Priority 1: shared engine mechanics (Rogue first, any melee class can repeat)

Character for P1 Rogue tests: **Human Rogue, level 60**, one dagger in the main hand and nothing else equipped, no talent points, no buffs ("RV-1"). Human is a standard race and class combination. If you only have another race, use it and tell me; the planner needs the same race.

| ID | Purpose | Setup | Actions | Samples and time | Compare with planner field |
|---|---|---|---|---|---|
| S1 | Does the sheet match the client? | RV-1 | `start`, `snap`, `stop`. Repeat with a second weapon equipped, and once more with all armour equipped. Export the planner build for each state. | 3 snapshots | Melee Power, Crit Chance, Dodge %, Defense, Armor against `snap` (attackPower, meleeCrit, dodge, armor, skill) |
| S2 | White attack table vs level 63: miss, dodge, glancing, crit | RV-1 | `mark S2`, melee the dummy with auto attack only (no abilities), 1000 swings. | 1000 swings, about 35 minutes | Melee vs Target: Miss %, Dodge %, Glance Dmg, Eff. Crit |
| S3 | Special attack table (yellow) | RV-1 | `mark S3`, Sinister Strike only until energy runs out, wait, repeat. Do not finish (build up combo points, spend with Eviscerate at 5). 600 casts. | 600 attempts | Melee vs Target: Yellow Miss %, Dodge % |
| S4 | Swing timer and haste | RV-1 | `mark S4`, auto attack for 3 minutes. Then drink Potion of Quickness if you have it, `mark S4-haste`, 3 more minutes. | 200 swings each | `snap` speed against measured interval (analysis `autoAttackIntervalsMs`); haste buff effect on the interval |
| S5 | Armour mitigation | RV-1 | Same data as S2. | none extra | Melee vs Target: Phys Reduced. The analysis gives `whiteHitMeanOverDisplayedAverage`, the mean normal hit over the weapon damage the client displayed. |
| S6 | Dual wield penalty | RV-1 plus a second dagger in the off hand | `mark S6`, auto attack only, 1000 swings. | 1000 swings (both hands) | Miss % (dual wield) against S2 |
| S7 | Energy regeneration and cap | RV-1 | `mark S7`, stand still next to the dummy, spend energy (Sinister Strike), let it regenerate to full twice. Then `snap`. | 5 minutes | The analysis lists the size of every energy increase and the time between them (`resourceSamples`). `snap` power is the maximum. |
| S8 | Energy cap with Vigor | RV-1 plus Vigor 1/2 or 2/2 (a respec costs gold; do it only if you were going to respec anyway) | `snap` for each rank. | 2 snapshots | Maximum energy 105 and 110 (the planner derives this from the talent data) |
| S9 | Combo points and finisher damage | RV-1 | `mark S9-cpN` for N = 1 to 5. Build exactly N combo points, Eviscerate, 20 times per N. | 100 casts | Not in the planner sheet; compare with the rank damage table in `docs/sim/data/rotations/ability-evidence.json` |
| S10 | Ability costs | RV-1 | `mark S10`, cast each ability you have 20 times with enough energy. | 20 per ability | The analysis `resourceSamples` shows the drop; compare with ability cost in the Reference lab |
| S11 | Instant Poison proc rate | RV-1 with Instant Poison on the main hand | `mark S11`, auto attack only, 500 hits. | 500 swings | Count of "Instant Poison" hits per white hit (analysis `outgoing`) |

### Priority 2: other shared mechanics (every class)

| ID | Purpose | Class and setup | Actions | Samples |
|---|---|---|---|---|
| C1 | Spell hit and resist vs level 63 | Mage, Warlock, Priest, Shaman or Druid; one cheap damaging spell; no gear, no talents | `mark C1`, cast the spell 1000 times (rest for mana in between; mark does not need repeating) | 1000 casts; read hit, resist, partial resist ("N resisted") |
| C2 | Spell crit | Same | Same data as C1 | Compare with `snap` spellCrit |
| C3 | Mana regeneration, five-second rule | Priest or Mage | `mark C3-idle`: stand still, no casting, from low mana for 2 minutes. `mark C3-cast`: cast a 1-mana-cost-sized spell every 4 seconds for 2 minutes. | The analysis resource series shows increases and spacing |
| C4 | Global cooldown and spell haste | Any caster | `mark C4`, spam an instant spell for 3 minutes | Interval between casts (analysis) against the planner GCD input |
| W1 | Rage gain per hit | Warrior, one weapon, no gear | `mark W1`, auto attack 5 minutes, then take hits from a mob | Rage increase (analysis samples) against each auto hit and each incoming hit |
| H1 | Auto Shot interval and damage | Hunter, one ranged weapon, ammo | `mark H1`, Auto Shot only, 300 shots | Intervals and damage |
| H2 | Steady Shot identity | Hunter at the level where you have it | `snap`, cast Steady Shot once, open the spellbook entry and tell me the exact name and rank text (database id 3668 is disputed) | 1 cast |
| P1 | Holy Strike identity | Paladin | Same for Holy Strike (ids 10333, 10332 are disputed) | 1 cast |
| P2 | Seal procs | Paladin | `mark P2`, Seal of Command or Righteousness active, auto attack 300 swings | Proc hits per swing |

### Priority 3: talent and mechanic tests that settle open engine questions

These are the tests that remove a blocker. Each states what it decides.

| ID | Decides | Setup | Actions |
|---|---|---|---|
| T-CARNAGE | The tick-phase rule when Carnage refreshes Rake and Rip (the engine takes `restart` or `preserve-next-tick` as an explicit input) | Druid, Cat Form, Carnage 2/2, a dummy | Apply Rake. Wait for one Rake tick (the combat text shows "suffers N Bleed damage from your Rake"). Build 5 combo points and Ferocious Bite. 5 combo points at 20% each is a certain proc. `mark T-CARNAGE`. Repeat 5 times with different timing inside the Rake interval. The analysis lists every Rake tick time; I read whether the next tick came a full interval after the Bite or kept its old schedule, and whether the Rake duration reset to full. Also record the combo points the combo point bar shows after the Bite (the SAMPLE series). |
| T-FUROR | Furor on shapeshift (engine has Cat energy and Bear rage as explicit inputs) | Druid with Furor 5/5 | `mark T-FUROR-CAT`: from caster form, shift to Cat, 10 times. `mark T-FUROR-BEAR`: shift to Bear, 10 times. Read energy and rage right after each shift from the SAMPLE series. |
| T-SHIFT | What happens to energy and rage on a shift (the engine requires `preserve` or `reset` for each, explicit) | Druid | Cat Form with about 80 energy, shift to Bear, wait 3 seconds, shift to Cat: record energy. Bear Form with about 50 rage, shift to Cat, shift back: record rage. 5 repetitions each. Also record the mana cost of each shift (mana in the SAMPLE series). |
| T-NS | Natural Shapeshifter and the form mana cost fraction | Druid, repeat T-SHIFT with Natural Shapeshifter 0 and 3/3 | Compare mana spent per shift. |
| T-DEEPWOUNDS | Deep Wounds tick interval and duration (talent has data for the percent only) | Warrior with Deep Wounds, a two-handed weapon | `mark T-DEEPWOUNDS`, auto attack until about 20 crits. The text lists "suffers N Bleed damage from your Deep Wounds". |
| T-PIERCING | Piercing Shots tick interval and duration | Hunter with Piercing Shots | Same with crits from Aimed or Multi-Shot. |

### Priority 4: Rogue end-to-end DPS ladder

Only start this once S2 to S7 are in. Each step uses the same dummy, one fixed 5-minute rotation, and the planner build exported before the run.

| ID | Build | Rotation | What is compared |
|---|---|---|---|
| E2E-1 | RV-1 (one dagger, no talents, no buffs) | Sinister Strike to 5 combo points, then Eviscerate, 5 minutes | Observed DPS (analysis `observedDps`) and per-ability damage against the Reference configured rotation for the same exported build, using the same seed count |
| E2E-2 | RV-1 plus an off-hand dagger | Same | Adds the dual wield penalty and the off-hand swing |
| E2E-3 | E2E-2 plus Instant Poison on both hands | Same | Adds poison procs |
| E2E-4 | E2E-3 plus 10 talent points in a fixed tree (write down which) | Same | First talent comparison |

Repeat each at least 3 times; run-to-run spread is part of the result. I run the simulator for the same build and compare the per-ability averages, the attack table rates and the resource series with `compareObservedMetric`. A match here is not validation of the Rogue class; a mismatch is a located bug.

### Base stats (also unblocks the data gaps)

| ID | What |
|---|---|
| B1 | For each character you have at level 60 whose race and class combination is in the missing list (19 rows: High Elf Warrior, Paladin, Hunter, Rogue, Priest, Mage; Goblin Warrior, Hunter, Rogue, Mage, Warlock; Human, Gnome, Undead Hunter; Tauren Priest; Dwarf Mage and Warlock; Orc Mage; Troll Warlock): remove all gear and buffs, no talents, `/octostat`. |
| B2 | The same at any other level you happen to be, for those combinations (1,140 rows are missing in total; only level 60 is a priority). |
| B3 | Optional: `/octocapture` (OctoSimCapture) for the spellbook with ranks. |

## Expectations file (optional)

```json
{ "expectations": [
  { "segment": "S2", "side": "outgoing", "source": "Auto Attack", "outcome": "miss",  "expectedRate": 0.08, "minimumSamples": 300 },
  { "segment": "S2", "side": "outgoing", "source": "Auto Attack", "outcome": "dodge", "expectedRate": 0.065 },
  { "segment": "S2", "side": "outgoing", "source": "Auto Attack", "outcome": "crit",  "expectedRate": 0.0148 }
] }
```

Take `expectedRate` from the planner sheet rows named in the tables, as fractions (8% is 0.08). The example numbers are placeholders from a default Rogue sheet, not predictions.

## Known limits of this capture

- Only combat text, a half-second resource series and the stat sheet are recorded. Cast starts, cooldowns and aura timers are inferred from message times and cannot be recovered when a message is missing.
- Amounts are what the client prints: after resist, absorb and block. Nothing is inferred about the unmitigated value.
- With dual wield, "Auto Attack" mixes both hands.
- The SAMPLE series has half-second resolution, so tick intervals carry plus or minus half a second.
- Messages from your pet, party members and other players are not recorded except as the text the listed events deliver.
- Locale: English client only.
