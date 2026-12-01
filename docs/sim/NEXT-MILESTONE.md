# OctoSim next combat-engine milestone

Written 28 November 2026: batch 1 against PR #79, batch 2 on feat/octosim-batch2. Figures come from `node tools/sim/audit-talents.mjs`, `docs/sim/data/talents/audit-report.json` and the existing audit scripts. Run Simulation stays disabled. Nothing here is a claim that any DPS number matches OctoWoW.

## Batch 3 status (29 November 2026, branch `feat/octosim-batch3`)

Talent counts over the original 476: **101 verified, 158 implemented but unverified, 61 partial, 156 missing** (batch 2: 97 / 160 / 61 / 158). DPS-specific view over 413 talents: **101 verified, 175 unverified, 43 partial, 94 missing** (batch 2: 97 / 177 / 43 / 96). Both audits are kept. Verified means consistent with the published data, not validated against OctoWoW: 0 talents are validated.

| Task | Result |
|---|---|
| 1. Ability description harness | New reusable harness (`tools/sim/ability-harness.mjs`, `ability-claims.mjs`, `ability-executors.mjs`, report `docs/sim/ABILITY-LEDGER.md`, data `docs/sim/data/talents/ability-ledger.json`). It applies to the **43** ability-type talents that link to an engine reference rank (not the ~45 estimated). Every number of each published description becomes a claim (132 claims: 110 DPS scope, 13 utility, 9 deferred role); each claim is compared with the engine's structured evidence record and, where an executor exists, with what the engine actually does. **3 abilities are engine-confirmed** (Combustion, Swiftmend, Chastise; 10 claims confirmed by running the real engine mechanism), 1 has an evidence conflict (Holy Nova: description 27 to 31 damage, evidence record 29 to 33), **39 are ledger-only** with their blockers listed per ability (no executor yet, and the engine's own "explicit policy required" message). Executors check a constant inside the engine (`encoded`) or that an explicit input is used correctly (`input-bound`); inputs the description does not state are listed as research inputs, never evidence. A changed description number fails its check. |
| 2. DPS mechanics | One new shared mechanic: **swing-charge haste** (Flurry, warrior verified; shaman Flurry implemented but unverified). Charges are a counter aura that gates a single-stack haste aura; one automatic main or off hand swing consumes one charge (a miss counts), the swing that grants them does not, ability hits and equipment procs do not. The descriptions give no expiry, so `chargeExpiryMs` is an explicit scenario input; without it the talent is reported as not modelled in the adapter limitations (`encounter.swingChargePolicy.expiryMs`) and nothing is defaulted. The shaman text says only "critical strike", and only melee crits trigger it here (open). Blockers recorded below. |
| 3. Equipment (M6) | Measured, then extended. See "Equipment coverage" below. |
| 4. Rotation-driven shifting | Done at the runtime scenario level: two actions, `druid:shift-to-cat` and `druid:shift-to-bear` (`SHIFT_ABILITIES`), chosen by the existing rotation priority list and its conditions (`formIs`, `energy`, `rage`, `manaPercent`, `comboPoints`). Each carries the whole explicit shapeshift model (mana, cost fraction, Furor and Natural Shapeshifter ranks, energy and rage retention policy, combo policy) and an explicit GCD length (0 allowed, nothing assumed); a shift into the current form or without enough mana is not available. Form-gated actions and automatic attacks, resource transitions, Furor, Natural Shapeshifter and combo policy are tested (`tests/sim/combat-shift-rotation.test.mjs`, 7 tests). Not done: the Gear Planner adapter still compiles one form per build (`build.classOptions.form`), so a planner export cannot yet describe a Cat and Bear rotation; Powershift (Cat to Cat) stays its own action. These actions are runtime-only: they are not in the rotation registry, so the UI is unchanged. |
| 5. Rogue validation | `tools/sim/rogue-validation.mjs` with `docs/sim/ROGUE-VALIDATION.md`: takes a planner build as a reference-adapter request (or an explicit scenario), normalized logs, measured character stats, measured duration and target, observed ability usage and resource behaviour; produces simulated-versus-observed comparisons for total damage, DPS, white attacks, ability damage, poison damage, hit, crit and outcome distributions, resource gained and spent, ability counts and proc frequencies. Measured parameters, research assumptions and engine limitations are separate lists in the report. It never alters a coefficient. Tested on synthetic logs only (10 tests): no real capture exists yet, so no comparison has been run against OctoWoW. |

### Equipment coverage (M6)

Measured with `tools/sim/audit-equipment-coverage.mjs`, which runs every unique effect line of every item, set bonus and enchant through the real parser (`docs/sim/EQUIPMENT-COVERAGE.md`, `docs/sim/data/items/equipment-runtime-coverage.json`). The 789 estimate is not the real population: there are **691 unique event, conditional or unmapped lines** (634 item, 57 set).

- Before this batch: 79 lines mapped (11.4%). After: **135 mapped (19.5%), 556 unmapped.** Six recurring shapes were added, each onto an effect kind the equipment runtime already executes: physical, fire and other absorbs, periodic restoration, damage with an unstated school, ranged life steal, bleed and corruption totals over a duration, and the fiery ball (direct plus over-time) shape.
- Enchants: **10 event enchants (5 families, main and off hand), all 10 compiled by the enchant runtime**; all need an explicit rate, magnitude and provenance policy, and none is live verified.
- What a mapped line still needs: a proc rate (63 lines), an internal cooldown (67) and an item cooldown (12) are not in any tooltip, so they stay explicit inputs. The school of "Wounds the target" lines, the tick interval of "over N sec" totals and the leech basis are also explicit per-request inputs (`requiresSchool`, `requiresInterval`, `requiresLeech`), never defaults. Mapped means the line compiles into an executable effect; it does not mean the rate, cooldown or damage is verified.
- Remaining 556: long tail (560 distinct shapes, only 45 recur). The largest unmapped recurring shapes are struck-damage reflection (14 lines), stuns, disarms and silences (utility), attribute-lowering debuffs, and combined damage-and-slow effects.

### Part 2 blockers, individually

Evidence-blocked (the description omits a number the mechanic needs; implementing it needs an explicit input, not a guess):

- Deep Wounds (warrior 64) and Ignite (mage 3): the descriptions give a total over 6 and 4 seconds with no tick interval, no stacking rule and no refresh rule. Same situation as the Carnage tick-phase policy: implementable once explicit inputs are supplied.
- Omen of Clarity (druid 310) and Vindication (paladin 438), Seal of Command (paladin 441): the chance is not stated.
- Swift Aspects (hunter 373): the effect is stated, but "Aspect of the Hawk or Wolf active" needs an aspect state the engine does not model.

Engine-blocked (the evidence is sufficient, the engine lacks a piece):

- Hack and Slash (rogue 123) and Master of Arms (warrior 67): events carry the hand but not the weapon type (axe, sword, mace), and the talent trigger path has no extra-attack effect.
- Stormstrike (shaman 264): needs an off hand extra attack plus a two-charge Nature damage bonus; extra attacks exist only in the equipment runtime.
- Clearcasting talents (Elemental Focus 223, Arcane Concentration 42): a next-cast cost modifier consumed at cost payment does not exist as an aura (Presence of Mind only waives cast time).
- Nature's Grace (druid 316): a next-cast cast-time reduction after a spell crit; the cast-time policy is per action, not per aura.
- Seal Fate (rogue 144), Cold Blood (142), Remorseless Attacks (129): need a combo point API on crit events, a guaranteed-crit aura for abilities (it exists for equipment only) and a kill event with a rewarded-kill rule.

Supported by the evidence and not done in this batch (the next batch can do them with the shared swing-charge and trigger framework): Nature's Grace, Elemental Focus and Arcane Concentration once a cost-modifier aura is added, and the crit-triggered periodic effects once explicit interval and refresh policies are agreed.

### Test results

- Sim suite: `node --test tests/sim/*.test.mjs`: 796 tests, 794 pass, 0 fail, 2 skipped (batch 2 ended at 767).
- Python: 25 tests, all green.
- Browser smoke (local Chrome, nine class planners, both workers, build-change invalidation, public gate): passed. Run Simulation is still disabled.
- Root tests: 313 pass, 20 fail, the same 20 that fail on `main`.

## Batch 2 status (28 November 2026, branch `feat/octosim-batch2`)

Talent counts over the original 476: **97 verified, 160 implemented but unverified, 61 partial, 158 missing** (batch 1 ended at 90 / 164 / 61 / 161 on main). Verified means consistent with the published talent data, not validated against OctoWoW: 0 talents are validated.

| Task | Result |
|---|---|
| M1 | 7 more talents verified: Furor, Carnage, Frostbite, Improved Expose Armor, Improved Soul Fire, Hot Streak, Nightfall (each with a rank sweep that fails when the hook's number is changed). The audit now recognises hooks read through `selected(<id>)`, which moved Hot Streak, Searing Light and Purifying Flames from "missing" to "implemented but unverified". **62 hooked talents remain unverified**; the table below says why and what was and was not examined. |
| Furor and shapeshifting | Done as a reusable model: `docs/sim/core/combat-druid-shapeshift.mjs` (Furor Rage on Bear and Energy on Cat from the description, Natural Shapeshifter factor, explicit energy and rage retention policy per shift, explicit combo point policy, scripted `formChanges`, `requiredForm` gating of actions and autos). Powershift now shares the Furor code and keeps the same seeded random stream (all earlier tests unchanged). Not built: rotation-driven shifting (needs new registry abilities and per-form compilation). The mana cost fraction and retention rules are explicit inputs, never defaults; T-SHIFT in `IN-GAME-TESTING.md` measures them. |
| M9 | Done: a separate DPS scope view over the same 476 talents (`scopeSummary` and a `scope` field per talent in `audit-report.json`; decisions in `tools/sim/talent-findings.mjs`). 63 talents are outside DPS scope (24 utility, 39 deferred role, all retained), 27 are mixed (18 of them have every DPS effect implemented), 386 are fully in scope. DPS-scope view over 413 talents: 97 verified, 177 unverified, 43 partial, 96 missing. The classification and the 476 denominator are unchanged. A guard test (`tests/sim/talent-scope.test.mjs`) keeps indirect DPS effects (buff strength, resource generation, pets, enemy damage debuffs, area geometry) in scope. |
| Carnage | Investigated: the repository holds only the talent text, which does not state how a refreshed bleed treats its tick phase. The engine already requires an explicit refresh policy for every re-applied periodic effect, so Carnage takes that policy as an explicit scenario input (`encounter.carnagePolicy.refreshPolicy`: `restart` or `preserve-next-tick`) with no default. Implemented: `docs/sim/core/combat-druid-carnage.mjs` (chance per combo point, refresh of the owner's Rake and Rip on that target to their full duration, extra combo point added after the Bite spends). In-game test T-CARNAGE decides the policy. |
| M8 | Done up to the first live run: OctoCombatCapture 0.2.0, combat text parser, normalizer into the existing log schema, analysis with confidence intervals and expectation checks, install script, CI step, and `docs/sim/IN-GAME-TESTING.md` (checklist, exact setups, rogue end-to-end ladder). The addons have not run in the game; the first live run (test T0) is the next step. |

### The 62 hooked talents still unverified

Examined this batch and blocked, with the reason:

| Talent | Reason |
|---|---|
| Holy Reach, Flame Throwing | Range part is implemented; the radius part has no geometry in the engine (area targets come from explicit target lists). |
| Improved Fade, Vampiric Touch, Improved Mend Pet, Blessed Strikes, Righteous Strikes, Feral Aggression | Only part of the description has an implementation (threat return, party mana, dispel, healing power share, Zealous Defense, Roar and Bite parts). Each needs its missing half before a sweep is honest. |
| Blood Frenzy | Enrage instant Rage needs an Enrage ability the engine does not have. |
| Call of Earth | Interruption-avoidance half is deferred role (M9). |
| Improved Molten Blast | Compiles only with a long explicit policy (refresh basis, bonus per second, outcomes); the description does not give those. |
| Flash Freeze, Icicles | Flash Freeze's 80% Icicle shortening is applied inside the Icicles runtime, not by the talent module; needs an Icicles scenario sweep. |
| Searing Light | Which damaging Holy and Discipline spells trigger it is a list assembled by hand; the talent data has no spell-school mapping to verify it. |
| Vengeance, Frenzy, Purifying Flames | Hooks are inside the damage-resolution path; need a runtime scenario per rank (not written). |

Not individually examined (ability-type talents whose numbers are in the description text rather than in rank parameters, so a rank sweep does not apply; they need an "ability description harness" that compares compiled damage, cost, cooldown and duration with the numbers in the text): Master Strike, Sweeping Strikes, Shield Slam, Improved Shield Slam, Daybreak, Improved Seal of the Crusader, Scent of Blood, Bestial Wrath, Intimidation, Kill Command, Endless Quiver, Scatter Shot, Piercing Shots, Carve, Lacerate, Noxious Assault, Cloaked in Shadows, Shadow of Death, Mark for Death, Inner Focus, Chastise, Holy Nova, Vampiric Embrace, Shadowform, Elemental Mastery, Earthquake, Lightning Strike, Elemental Weapons, Arcane Rupture, Presence of Mind, Accelerated Arcana, Arcane Power, Blast Wave, Combustion, Cold Snap, Ice Barrier, Improved Drains, Soul Siphon, Siphon Life, Malediction, Dark Harvest, Power Overwhelming, Shadowburn, Feral Instinct, Swiftmend. Some of these (Combustion, Arcane Power, Cloaked in Shadows) are pure functions that could be swept next; the rest need scenarios.

### Remaining blockers

- In-game evidence: everything in `IN-GAME-TESTING.md` (tick-phase rule for Carnage, shapeshift retention and cost, base stats for the 19 level-60 rows, attack tables, regeneration, proc rates).
- Radius geometry and an Enrage ability (Holy Reach, Flame Throwing, Blood Frenzy).
- Rotation-driven shapeshifting and per-form compilation.
- An ability description harness for the ability-type talents.

## Batch 1 status (28 November 2026, merged in PR #79)

| Task | Result |
|---|---|
| M1 | Verified talents 72 to 90 (missing 162 to 161). Sweeps added Open Wounds, Redoubt, Shield Specialization, Reckoning; the missing-halves pass added Primal Fury, Ancient Brutality, Natural Shapeshifter, Stable Shields, Improved Water Shield and Undertow. Two audit defects fixed: (1) `VERIFIED_COMBAT_HOOKS` never promoted anything, because a pending rule always counted as unapplied, so even its one entry (Elemental Devastation) stayed "partial"; a pending rule now counts as applied only for talents in that map, and the map is guarded by a test that each entry names a real test titled `Talent <id> <name>:`. (2) Pet-only talents are measured against their rank parameter. New deterministic rank sweeps in `tests/sim/talent-hook-verification.test.mjs` and `tests/sim/combat-talent-triggers.test.mjs` cover Elemental Devastation, Unleashed Fury, Bestial Discipline, Ferocity, Spirit Bond, Illumination, Shatter, Enrage, Open Wounds, Redoubt, Shield Specialization and Reckoning. The tests fail when the hook's number is changed (checked by mutation for Shatter, Illumination, Open Wounds, Redoubt, Shield Specialization and Reckoning). 65 hooked talents remain unverified. |
| M3 | Re-scoped, not done. The 94 "unattached" and "recorded" rules are mostly not label problems: of 108 audit findings, 84 are `unsupported-dimension` (survivability, crowd control, interruption, movement, buff strength, threat, area geometry: outside DPS scope until M9) and 24 need an event or resource model (M2, M5). Nothing in that set was safe to "fix" by relabelling. |
| M2 | Slice done: `docs/sim/core/combat-talent-triggers.mjs` (declarative spec, magnitudes read from `rankParameters`, duration and event checked against the published description by test). Enrage (new, owner struck by a critical hit) and Elemental Devastation (migrated, same behaviour) run through it and are wired into the class runtime and the reference adapter. Flurry, Redoubt, Setup, Swift Aspects and the rest are not done: they need engine support (swing-charge haste, block-chance aura, combo-point API, aspect state) before a spec can be added. |

### Missing halves: result

| Talent | Outcome |
|---|---|
| Primal Fury (276) | Bear Form half implemented through the trigger framework (melee crit, chance from `rankParameters`, 5 Rage from the description, Bear Form only). Cat half already compiled. Both swept at every rank. Verified. |
| Ancient Brutality (280) | Bear Form half implemented (dodge, Rage per second for 5 s, 9 s internal cooldown, all read from rank data and description). Cat bleed tick Energy swept. Verified. |
| Natural Shapeshifter (308) | Verified for Powershift, the only shapeshift the engine casts. If a Bear shapeshift action is ever added it must apply the same reduction. |
| Stable Shields (255), Improved Water Shield (245), Undertow (248) | Swept against the elemental shield runtime. Verified. The audit now also counts an unattached or never-computed rule as applied when a named verified-hook test covers the talent. |
| Furor (286) | Not done: the Bear half (10 Rage when shapeshifting into Bear) needs a Bear shapeshift action, which the engine does not have. Cat half exists (Powershift). Blocked on a shapeshift model. |
| Carnage (283) | Not done: Ferocious Bite refreshing Rake and Rip needs a refresh policy (does the tick phase restart or continue?) that the engine requires explicitly and no evidence states, plus a way to find a target's Rake and Rip effects. Blocked on evidence. |
| Call of Earth (228) | Not done: charges are swept-able but the interruption-avoidance half is a casting-pushback effect, outside DPS scope until M9 is decided. |

### Why the sweep stopped at 12 talents

A talent is only promoted when its whole published description is covered by the hook. Reading the hooks against the descriptions showed that many cover only part of them, so a sweep of the covered number would overstate the talent. Found while sweeping (the named part was not found in the hook or compiled output; not a claim about the rest of the code):

| Talent | Described effect | Part found | Part not found |
|---|---|---|---|
| Primal Fury (276) | Bear crit rage and Cat combo point | Cat combo point chance (rank times 50%) | Bear Form 5 Rage on crit |
| Ancient Brutality (280) | Bear dodge rage and Cat bleed energy | Cat bleed tick energy (3 and 5) | Bear dodge Rage over 5 s, 9 s limit |
| Carnage (283) | Bear healing and Ferocious Bite refresh | Healing from Swipe and Savage Bite (5 and 10%) | Ferocious Bite refresh chance |
| Furor (286) | Bear Rage and Cat Energy on shapeshift | Cat Energy 40 (Powershift only) | Bear 10 Rage |
| Natural Shapeshifter (308) | Shapeshift mana cost | Powershift cost only | Other shapeshifts; rule is also `unattached-scope` |
| Stable Shields (255) | Charges and cooldown | Charges and +1 s | Rule is `recorded-not-computed`, so the audit cannot promote it |
| Call of Earth (228) | Charges, interruption avoidance, charge refresh | Charges | Interruption avoidance, refresh |

These are the next implementation targets (each is a missing half, not a number mismatch), and each needs a rank sweep after it is implemented.

One boundary note: Reckoning computes its chance as `.1 * rank`, which differs from the published `30 / 100` by a floating-point rounding step (about 4e-17). The test uses a margin of 1e-6 around the chance rather than the exact boundary.

## What "verified" means in the talent audit

`verified-functioning` (72 of 476) means all of the following, observed by running the planner and combat-adapter code (see `docs/sim/TALENT-AUDIT.md`):

1. Every rule of the talent is applied (no `pending` rule).
2. The effect scales in proportion to the published per-rank parameter.
3. It reaches combat input (sheet or snapshot), or a deterministic combat test is named in the report.

It is a consistency check against the talent data. It is **not** a comparison with OctoWoW combat. `combatVerification` currently has 54 confirmed and 422 inconclusive: the with/without-talent compile check could only confirm 54.

Where the other 404 stand:

| Group | Count | Meaning |
|---|---|---|
| Hard-wired combat hook, not verified | 83 (70 unverified, 13 partial) | An engine module reads the talent by numeric ID, but no named deterministic test exists, so the audit cannot promote it. |
| Has published rank parameters | 308 of 404 | Numbers exist in `data/talents/*.json`. |
| Pending rule | 215 talents (216 rules) | Mechanic is event-, aura- or ability-state-driven and has no model. |
| Unattached scope | 46 talents / 53 rules | Rule's scope matches no ability profile, so it never applies. |
| Recorded, not computed | 48 talents / 55 rules | Stat is stored but no calculator reads it. |
| Out of DPS scope (currently counted as missing) | 84 findings | `unsupported-dimension`: survivability 17, buff provider strength 14, crowd control 12, pet and summon 10, resource generation 10, casting interruption 9, area geometry 6, threat 6, and others. |

Chronicle evidence is identity only: a catalogue entry records that a spell ID and name were seen, with no claim about rank, cooldown or coefficient. Only one reviewed Chronicle spell maps straight to a talent spell ID (Power Overwhelming, 51714). Chronicle does support that these talent-driven effects are live and frequent in OctoWoW raid logs: Deep Wound (1,470 hits), Piercing Shots (302), Arcane Instability (1,362), Surprise Attack (191), Soul Link (1,375), Strike Together (467), Ancient Accord (317), Midnight Comet (169). That raises their priority; it does not supply formulas.

## Class-readiness matrix (28 November 2026)

Abilities: executable / registered, with source conflicts. "Executable" means the reference engine runs it under explicit policies. Validated abilities: 0 of 187. Validated classes: 0 of 9.

| Class | Abilities | Talents V / U / P / M | Resources | Rotation | Equipment effects | Validation | Overall |
|---|---|---|---|---|---|---|---|
| Warrior | 22/22, 11 conflicts | 5 / 19 / 8 / 22 | Rage: explicit-policy model | Presets + configured rotation | Shared adapters | None | Implemented, unverified |
| Rogue | 17/17, 9 | 9 / 14 / 11 / 22 | Energy and combo points; max energy now single-source (Vigor) | Presets + configured rotation | Shared adapters, poisons | None | Implemented, unverified |
| Paladin | 16/16, 6 | 6 / 21 / 7 / 15 | Mana; seals as timed auras | Presets + configured rotation | Shared adapters | None | Implemented, unverified; Holy Strike identity disputed |
| Druid | 23/23, 7 | 9 / 20 / 9 / 16 | Mana, energy (cap 100), rage by form | Presets + configured rotation | Shared adapters | None | Implemented, unverified |
| Shaman | 20/21, 6 | 9 / 18 / 8 / 14 | Mana; imbues, totems | Presets + configured rotation | Shared adapters | None | Implemented, unverified |
| Hunter | 23/24, 11 | 4 / 32 / 6 / 13 | Mana, ammunition, pet focus | Presets + configured rotation | Shared adapters, pet | None | Implemented, unverified; Steady Shot identity disputed |
| Mage | 21/21, 6 | 8 / 23 / 3 / 21 | Mana | Presets + configured rotation | Shared adapters | None | Implemented, unverified |
| Warlock | 24/24, 12 | 11 / 17 / 6 / 18 | Mana, shards, pet | Presets + configured rotation | Shared adapters, pet | None | Implemented, unverified |
| Priest | 18/19, 8 | 11 / 15 / 5 / 21 | Mana | Presets + configured rotation | Shared adapters | None | Implemented, unverified |

Readiness status for every class is the same: no trustworthy DPS yet. UI and data completeness are ahead of mechanical accuracy, and nothing is production-ready.

## Outstanding core combat-engine mechanics

Implementable now from existing data (no new in-game evidence needed to build, only to validate):

| # | Mechanic | Why it matters |
|---|---|---|
| E1 | Generic event-trigger to temporary-aura binding for talents (own hit/crit/dodge/block, received crit, spell cast, kill; chance or guaranteed; duration, stacks, charges, internal cooldown) | Most of the 216 pending rules describe a proc, temporary buff or state change of this kind, across all nine classes. Engine pieces exist (`combat-buff-runtime.mjs`, `combat-cast-procs.mjs`, `combat-proc-rates.mjs`); the talent rules are not bound to them. |
| E2 | Resource-on-event effects (rage on hit or block, energy and combo on crit or dodge, mana refund on shield break or crit) | Rage, energy and mana classes. Uses `combat-resource-reference.mjs`, `combat-rage-reference.mjs`, `combat-regeneration.mjs`. |
| E3 | Crit-triggered periodic damage from weapon damage (Deep Wounds, Piercing Shots, Lacerate, Taste for Blood) | Existing periodic engine; Chronicle shows these are live. |
| E4 | Extra-attack procs (Hack and Slash, Master of Arms sword, Endless Quiver) | Extra-attack runtime already exists for equipment (`combat-equipment-runtime.mjs`). |
| E5 | Next-cast modifiers consumed on use (Holy Judgement, Lock and Load, Searing Light, Purifying Flames) | `combat-cast-procs.mjs` already does Hot Streak, Searing Light, Nightfall as research. |
| E6 | Scope-to-ability mapping for 46 unattached and 48 recorded-not-computed rules (regenPct, castTimeReductionSeconds, manaCostReductionPct, effectivenessPct, damagePct) | Mostly label and calculator wiring (`talent-calculations.mjs`, `ABILITY_STAT_ALIASES`). The Improved Life Tap bug (e3505d66) was this class of defect. |

Need game evidence before they can be accurate:

| # | Mechanic | Evidence needed |
|---|---|---|
| G1 | Partial resistance distribution (reference only today) | Controlled spell-resist samples against a known-resistance target. |
| G2 | Mana regeneration, Spirit coefficients, five-second rule | Out-of-combat and casting regen measurements per class and level. |
| G3 | Haste and GCD floor | Measured cast times and GCD under known haste. |
| G4 | Proc rates and internal cooldowns (weapons, sets, talent procs) | Swing and cast logs, large samples. |
| G5 | Attack-table values at level 63 (miss, dodge, glance, crit suppression) | Combat log samples with known skill and gear (OctoCombatCapture addon, untested on the real client). |
| G6 | Rage and energy coefficients; Vigor and Adrenaline Rush interactions | Resource logs. |
| G7 | Elusiveness has conflicting units (45 min vs 1.5 min) | Tooltip and behaviour check on the live server. |
| G8 | Spell identity disputes: Holy Strike (10333, 10332), Steady Shot (3668), Hand of Sacrifice (20729) | In-game spell lookup. |

Not applicable to the current DPS scope, to be classified instead of counted as missing (needs your approval, see M9): crowd control, movement, interrupts and pushback, survivability and threat-only effects, party-provider buffs.

## Missing and partially implemented talent mechanics

Grouped by the shared mechanic that unlocks them. Counts are talents from `audit-report.json` pending rules.

| Group | Examples | Unlocked by |
|---|---|---|
| Procs to temporary buffs | Flurry, Enrage, Redoubt, Vengeance, Swift Aspects, Frenzy, Scent of Blood, Setup, Unbridled Wrath, Blood Craze | E1 |
| Resource on event | Unbridled Wrath, Reprisal, Shield Specialization (Warrior, Paladin), Ruthlessness, Seal Fate, Relentless Strikes, Initiative, Improved Ambush, Improved Backstab, Resurgent Shield, Illumination | E2 |
| Crit-triggered periodic | Deep Wounds, Piercing Shots, Lacerate, Taste for Blood | E3 |
| Extra attacks | Hack and Slash, Master of Arms, Endless Quiver | E4 |
| Next-cast modifiers | Holy Judgement, Lock and Load, Searing Light, Purifying Flames, Inner Focus, Cold Blood | E5 |
| Active abilities needing an ability model | Mortal Strike, Bloodthirst, Aimed Shot, Shield Slam, Holy Shock, Hemorrhage, Envenom, Preparation | Ability and rank compilation; several already compile as reference ranks, so the talent half is what is missing |
| Multi-target | Sweeping Strikes, Carve, Blast Wave | Target list in the planner (the engine supports multiple targets) |
| Pet | Coordinated Assault, Bestial Wrath, Intimidation, Kill Command and pet talents | Pet engine exists and several pet talents are already hard-wired; the remaining talent rules are unbound |

## Equipment effects and proc implementation gaps

From `ITEM-EFFECT-AUDIT.md` and `BUFF-CONSUMABLE-AUDIT.md` (phase 3 figures, not re-run here):

- 9,010 item effect lines: 7,708 passive, 375 scoped, 789 event-dependent, 92 utility, 30 conditional, 16 unmapped. Passive plus scoped is 89.7%. The 789 event-dependent lines (procs, on-use) are the main gap. Tooltip-to-runtime mapping exists for simple patterns only (`combat-item-tooltip-runtime.mjs`); how many of the 789 actually compile has not been measured.
- Set bonuses: 179 patterns, 119 passive or scoped (66.5%), 46 event, 6 unmapped.
- Enchants: 95 listed, 56 reference-only (not source-confirmed).
- Consumables: 84 of 1,302 tooltip-verified; item cooldowns unresolved (`cooldownVerified: false`).
- Buffs: world buffs and weapon masteries are in the list; several buff icons are missing (tracked in `INTEGRATION-FOLLOWUPS.md`).
- Trinket swaps: only AP and spell or healing power changes are supported.
- Proc rates and ICDs for items and sets are explicit research inputs, not verified.

## Mechanics requiring controlled in-game testing

All of G1 to G8 above, plus: base stats for the 1,140 missing race, class and level combinations (`tools/sim/OctoStatCapture`), consumable and potion cooldowns, Deep Wounds and Piercing Shots duration and tick interval, Judgement and seal proc behaviour (Seal of Wisdom ranks 4 and 5 reported missing), weapon-skill book caps. Suggested method for each: fixed gear and talents, a stationary level-63 target, at least 1,000 samples, saved with the capture addon output so `tools/sim/review-*.mjs` can ingest them.

## Prioritised backlog

Effort: S small, M medium, L large. "Evidence" says whether game data is needed to complete the task as written. Tasks M1 to M6 need none.

| ID | Pri | Task | Files | Depends | Eff. | Evidence |
|---|---|---|---|---|---|---|
| M1 | P0 | Deterministic with/without-talent combat tests for the 83 hooked talents | `tools/sim/combat-verification.mjs`, `tools/sim/audit-talents.mjs`, `tests/sim/talent-integration.test.mjs` | none | M | No |
| M2 | P0 | E1: declarative talent trigger to aura binding | `docs/sim/core/combat-conditional-talents.mjs`, `combat-buff-runtime.mjs`, `combat-cast-procs.mjs`, `talent-calculations.mjs` | M1 helps | L | No (chance and duration from `rankParameters`; missing values stay explicit inputs) |
| M3 | P1 | E6: fix unattached scopes and recorded-not-computed stats | `talent-calculations.mjs`, `talent-effects.mjs`, `talent-audits.mjs` | none | S to M | No |
| M4 | P1 | E3: crit-triggered periodic damage (Deep Wounds, Piercing Shots, Lacerate) | `combat-class-runtime.mjs`, `combat-hunter-ranged-talents.mjs`, `combat-rank-compiler.mjs` | M2 | M | Duration and tick values need confirming |
| M5 | P1 | E2: resource-on-event effects | `combat-resource-reference.mjs`, `combat-rage-reference.mjs`, `combat-class-state.mjs` | M2 | M | Coefficients stay explicit |
| M6 | P1 | Measure how many of the 789 event-dependent item lines compile through the tooltip runtime; report by pattern | `tools/sim/audit-equipment-runtime.mjs` | none | S | No |
| M7 | P1 | E4 and E5: extra-attack procs and next-cast modifiers | `combat-equipment-runtime.mjs`, `combat-cast-procs.mjs` | M2 | M | Proc rates explicit |
| M8 | P1 | Capture plan: write the controlled test scripts for G1 to G8 and the 1,140 base-stat rows | `tools/sim/OctoCombatCapture`, `OctoStatCapture`, `SPELL-EVIDENCE-PROTOCOL.md` | none | M | Produces evidence; needs a game session to run |
| M9 | P2 | Add a "not applicable to DPS scope" classification to the audit, reclassify the 84 out-of-scope findings (with your approval) | `tools/sim/audit-talents.mjs`, `docs/sim/TALENT-AUDIT.md` | none | S | No |
| M10 | P2 | Refresh stale docs (`CLASS-AUDIT.md` says no engine; `VALIDATION.md` lists 5 tests) | `docs/sim/*.md` | none | S | No |
| M11 | P2 | Active-ability talent halves (Mortal Strike, Bloodthirst, Aimed Shot, Holy Shock) | `combat-rank-compiler.mjs`, `combat-ability-modifiers.mjs` | M2 | L | Some coefficients disputed |
| M12 | P3 | Pet talent rules (Bestial Wrath, Coordinated Assault) | `combat-companion-reference.mjs`, `combat-pet-stats.mjs` | M2 | M | Pet values explicit |

## Recommended first implementation batch

M1, M3 and M2 (in that order), all without game evidence.

- M1 is the cheapest measurable gain: up to 83 talents can move from unverified or partial toward verified without new mechanics. The result may be lower than 83: any mismatch is a defect to fix, not a test to skip.
- M3 removes about 100 rules that currently never apply.
- M2 is the shared mechanic that unlocks the largest pending group, and later tasks reuse it.

### Acceptance criteria and regression tests

| Task | Acceptance | Tests |
|---|---|---|
| M1 | Each hooked talent has a named deterministic test comparing combat input at ranks 0 to max with the published `rankParameters`. Audit counts regenerate; every change in classification is listed in the PR. | `tests/sim/talent-integration.test.mjs`; the audit drift check `tests/sim/talent-audit.test.mjs` stays green. |
| M3 | Unattached-scope count 46 to 0 or each remaining one has a stated reason; recorded-not-computed 48 to 0 or explained. No change in any compiled ability value that was already verified. | Per-rank tests for each mapped scope; existing `combat-ability-modifiers.test.mjs`. |
| M2 | A trigger spec (event, chance, effect, duration, stacks, charges, ICD) drives at least Flurry, Redoubt and Swift Aspects. Seeded runs are reproducible; proc counts and uptime match chance and duration within statistical bounds; no recursion. Missing parameters fail closed with a named input. | New `tests/sim/combat-talent-triggers.test.mjs` plus existing `combat-buff-runtime`, `combat-cast-procs`, `combat-proc-rates` tests. |
| M4 | Crit-triggered periodic effects refresh, stack and expire per explicit policy; damage scales with the data's rank values. | Periodic-engine tests with seeded crits. |
| M5 | Resource gains never exceed the cap and wasted overflow is reported; spending never goes negative. | Extend `tests/vigor-and-saved-builds.test.mjs` energy tests and `tests/sim/energy-cap.test.mjs`. |
| M6 | Report gives compiled, rejected and unrecognised counts by pattern. | Snapshot-style test on the audit output. |

Every task: the sim suite (696 tests at this checkpoint) and the Python suite stay green, `node tests/sim/browser-smoke.mjs` passes, and Run Simulation stays disabled. Passing these tests proves the implementation matches the data it was given, not that it matches OctoWoW.

## Immediate versus blocked

- **Can start now:** M1, M2, M3, M4, M5, M6, M7, M9, M10, M12, and writing M8.
- **Blocked on game evidence for accuracy:** G1 to G8, base-stat rows, proc rates, regeneration, any final DPS comparison (M11 partly).
