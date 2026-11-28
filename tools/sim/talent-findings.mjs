// Disposition of every talent rule that the ability calculator cannot apply (state "recorded-not-computed" or
// "unattached-scope"). A rule is never approximated: each one is either covered by another rule, or tied to the
// simulation dimension that does not exist yet, with the reason in plain words.
// A finding with no entry here is reported as "unclassified" and fails tests/sim/talent-audit.test.mjs, so a new
// unapplied rule cannot slip in without a recorded decision.
const D=(disposition,dimension,why)=>({disposition,dimension,why});
const NO_DEFENCE='The reference encounter has no general incoming-avoidance or mitigation table, so defensive effects cannot change a simulated result.';
const BUFF_PROVIDER='Changes a buff or aura the talent owner casts on others. The simulator models one build; buffs from other players are explicit external inputs, not their casters talents.';
const CC='Crowd-control, slow and enemy attack-debuff strength is not simulated; no enemy behaviour depends on it.';
const EVENT='Needs a proc or resource-event rule in the combat engine, and OctoWoW trigger data has not been verified.';
const THREAT='Threat is tracked per ability, but stance- or aura-gated threat modifiers are not modelled.';
const REGEN='A five-second-rule helper exists, but reference scenarios pass no regeneration and the OctoWoW base fraction is unverified.';
const AREA='Area targets come from explicit target lists; no radius geometry exists.';

export const STAT_DISPOSITIONS={
 pushbackAvoidancePct:D('unsupported-dimension','casting interruption','Spell pushback from incoming damage is not simulated.'),
 pushbackResistancePct:D('unsupported-dimension','casting interruption','Spell pushback from incoming damage is not simulated.'),
 radiusIncreasePct:D('unsupported-dimension','area geometry',AREA),
 areaOfEffectPct:D('unsupported-dimension','area geometry',AREA),
 movementSpeedPct:D('unsupported-dimension','movement','No movement model exists.'),
 resistChancePct:D('unsupported-dimension','survivability',NO_DEFENCE),
 damageReductionPct:D('unsupported-dimension','survivability',NO_DEFENCE),
 physicalDamageReductionPct:D('unsupported-dimension','survivability',NO_DEFENCE),
 armourBonusPct:D('unsupported-dimension','survivability',NO_DEFENCE),
 reflectChancePct:D('unsupported-dimension','survivability',NO_DEFENCE),
 manaLossReductionPct:D('unsupported-dimension','survivability',NO_DEFENCE),
 resistSilenceInterruptPct:D('unsupported-dimension','survivability',NO_DEFENCE),
 targetItemArmourPct:D('unsupported-dimension','survivability',NO_DEFENCE),
 healthPct:D('unsupported-dimension','survivability','Totem and pet health do not feed a simulated result.'),
 returnedHealthManaPct:D('unsupported-dimension','survivability','Reincarnation return is not a simulated action.'),
 chancePct:D('unsupported-dimension','survivability','Dispel resistance is not simulated.'),
 meleeDamageHealingPct:D('unsupported-dimension','self-healing','Self-healing from melee damage is not a simulated healing source.'),
 transferredDamagePct:D('unsupported-dimension','survivability','Damage transfer to a demon needs an incoming-damage model.'),
 threatPct:D('unsupported-dimension','threat',THREAT),
 retainedDefensiveThreatPct:D('unsupported-dimension','threat',THREAT),
 threatReturnReductionPct:D('unsupported-dimension','threat',THREAT),
 transferredToOwnerPct:D('unsupported-dimension','threat',THREAT),
 stunChancePct:D('unsupported-dimension','crowd control',CC),
 stunDurationSeconds:D('unsupported-dimension','crowd control',CC),
 stunDurationIncreaseSeconds:D('unsupported-dimension','crowd control',CC),
 slowChancePct:D('unsupported-dimension','crowd control',CC),
 slowIncreasePct:D('unsupported-dimension','crowd control',CC),
 attackSpeedReductionPct:D('unsupported-dimension','crowd control',CC),
 attackPowerReductionPct:D('unsupported-dimension','crowd control',CC),
 buffEffectivenessPct:D('unsupported-dimension','buff provider strength',BUFF_PROVIDER),
 effectivenessPct:D('unsupported-dimension','buff provider strength',BUFF_PROVIDER),
 attackPowerBonusPct:D('unsupported-dimension','buff provider strength',BUFF_PROVIDER),
 armourReductionPct:D('needs-debuff-model','enemy debuff','Enemy armour reduction by Expose Armor is not modelled; target armour is a fixed input.'),
 damageBonusPct:D('needs-debuff-model','enemy debuff','Physical-damage vulnerability on the target is not modelled.'),
 holyDamageIncreasePct:D('needs-debuff-model','enemy debuff','Judgement of the Crusader is a target debuff the engine does not apply.'),
 coefficientBonusPct:D('disputed-identity','disputed ability','Holy Strike identity (10333/10332) is disputed; nothing is changed until authoritative evidence resolves it.'),
 manaDrainPct:D('unsupported-dimension','enemy mana','Enemy mana pools are not simulated.'),
 energyRefundOnNonCrit:D('needs-event-model','resource generation',EVENT),
 extraComboPointChancePct:D('needs-event-model','resource generation',EVENT),
 manaRefundPct:D('needs-event-model','resource generation',EVENT),
 instantRageGained:D('needs-event-model','resource generation',EVENT),
 rageGained:D('needs-event-model','resource generation',EVENT),
 rageGenerated:D('needs-event-model','resource generation',EVENT),
 rageRetained:D('needs-event-model','resource generation','Stance changes are not simulated actions, so retained rage has no trigger.'),
 partyManaReturnPct:D('needs-event-model','resource generation',EVENT),
 healthTransferredPct:D('unsupported-dimension','pet and summon','Health Funnel is not a simulated action.'),
 manaTransferredPct:D('unsupported-dimension','pet and summon','Mana Funnel is not a simulated action.'),
 focusRegenPct:D('unsupported-dimension','pet and summon','Eyes of the Beast pet control is not simulated.'),
 regenPct:D('needs-resource-model','mana regeneration while casting',REGEN),
 extraRegenPct:D('needs-resource-model','mana regeneration while casting',REGEN),
 attackCastSpeedPct:D('needs-event-model','aura stacks','Zeal stack generation and duration need an aura engine and the stack data is unverified.'),
 maximumCharges:D('unsupported-dimension','shield charges','Shield charge counts are not simulated.'),
 activationDelayReductionSeconds:D('unsupported-dimension','totem timing','Fire Nova Totem activation delay is not modelled.')
};
// Per-talent decisions where the stat name alone is not enough. Key: "<class>:<talent id>".
export const TALENT_DISPOSITIONS={
 'druid:284':D('covered-by-another-rule','party aura','The self aura is applied by the sheet rule feralPackCrit; the scoped party rule would only duplicate it.'),
 'paladin:450':D('covered-by-another-rule','party aura','The Holy damage aura is applied by the spell rule when the Sanctity Aura option is selected.'),
 'warrior:72':D('needs-ability-model','execute rage scaling','Execute compiles only with an explicit base-damage policy and has no per-extra-rage term.'),
 'warlock:365':D('unsupported-dimension','pet and summon','Demon summoning is not a simulated action.'),
 'warlock:323':D('needs-pet-model','pet ability timing','Imp Firebolt and Succubus Lash of Pain are explicit companion fixtures; applying the reduction to an observed value could double count it. Custom OctoWoW talent, unverified.'),
 'warlock:366':D('unsupported-dimension','pet and summon','Pet control spells are not simulated.'),
 'hunter:375':D('unsupported-dimension','pet and summon','Eyes of the Beast pet control is not simulated.'),
 'hunter:378':D('unsupported-dimension','pet and summon','Revive Pet is not a simulated action.'),
 'mage:24':D('unsupported-dimension','crowd control',CC),
 'druid:319':D('unsupported-dimension','crowd control',CC),
 'mage:43':D('unsupported-dimension','buff provider strength',BUFF_PROVIDER)
};
export function classifyFinding(classId,talentId,rule){
 return TALENT_DISPOSITIONS[`${classId}:${talentId}`]??STAT_DISPOSITIONS[rule.stat]??D('unclassified','unclassified','No recorded decision for this stat.');
}
// Integration defects found by this audit and fixed. Each names the test that pins the corrected behaviour.
export const INTEGRATION_FIXES=[
 {classId:'warlock',talentId:341,name:'Improved Life Tap',defect:'The talent rule records its bonus as manaGainedPct, but the Life Tap compiler reads manaGainPct, so the +10/20% mana award never reached combat.',fix:'Alias manaGainedPct to manaGainPct in talent-calculations.mjs (ABILITY_STAT_ALIASES).',test:'tests/sim/talent-integration.test.mjs'},
 {classId:'warlock',talentId:341,name:'Resource overflow check (exposed by the Improved Life Tap fix)',defect:'With a fractional mana award (424 x 1.1) on a large pool, overflow computed as (current + gain) - max exceeded the gain by floating-point rounding and resourceThroughput rejected the event as invalid.',fix:'combat-statistics.mjs accepts overflow within 1e-9 relative of the gain and clamps it to the gain; genuinely larger overflow is still rejected.',test:'tests/sim/talent-integration.test.mjs'}
];

// ---------------------------------------------------------------------------------------------------------------
// DPS scope (M9). A separate view of the 476 talents: which unimplemented effects are outside the current DPS
// simulation scope. It never changes the implementation classification and never removes a talent from the 476.
//   utility        crowd control, slows, silences, immunities, root/stun, movement: no enemy or movement model exists and
//                  none of them changes the damage a stationary target takes.
//   deferred-role  survivability, healing received, threat, damage reduction, pushback: needed for future tanking or
//                  healing simulations. Retained, never discarded; excluded only from the DPS completeness figure.
// Indirect DPS effects stay in scope: buff provider strength, resource generation, pet damage, enemy damage debuffs, area
// geometry. A talent with any remaining effect that is DPS-relevant stays in scope (partial or missing as before).
// ---------------------------------------------------------------------------------------------------------------
export const SCOPE_KINDS=Object.freeze(['utility','deferred-role']);
const STAT_SCOPE={
 // enemy attack debuffs reduce damage the owner takes: tanking
 attackPowerReductionPct:'deferred-role',attackSpeedReductionPct:'deferred-role',
 // slows, stuns and drains do not change damage dealt to a stationary target
 slowChancePct:'utility',slowIncreasePct:'utility',stunChancePct:'utility',stunDurationSeconds:'utility',stunDurationIncreaseSeconds:'utility',manaDrainPct:'utility',
 // pet health does not feed a DPS result
 healthPct:'deferred-role'
};
const DIMENSION_SCOPE={
 'survivability':'deferred-role','threat':'deferred-role','self-healing':'deferred-role','casting interruption':'deferred-role',
 'movement':'utility','crowd control':'utility','enemy mana':'utility'
};
/** 'dps' | 'utility' | 'deferred-role' for a finding ({stat,dimension}). */
export function findingScope(f){return STAT_SCOPE[f.stat]??DIMENSION_SCOPE[f.dimension]??'dps';}

const U=why=>({kind:'utility',why}),R=why=>({kind:'deferred-role',why});
const CC_NOTE='Crowd control or movement control only; no enemy or movement behaviour exists in the simulator and it does not change damage dealt.';
const SELF_NOTE='Survivability or healing effect of the owner or target; needed for future tanking or healing simulations, not for DPS.';
/** Talents whose every pending (unimplemented) effect is outside the DPS scope. Key: classId:talent name. */
export const PENDING_SCOPE={
 "warrior:Piercing Howl":U('Area snare: '+CC_NOTE),
 "warrior:Improved Intervene":U('Movement-impairment immunity after Intervene: '+CC_NOTE),
 "warrior:Gag Order":U('Silence and dispel on Shield Bash and Shield Slam: '+CC_NOTE),
 "warrior:Blood Craze":R('Heals after the warrior takes a critical strike. '+SELF_NOTE),
 "warrior:Last Stand":R('Temporary maximum health. '+SELF_NOTE),
 "paladin:Repentance":U('Crowd control or immunity fallback: '+CC_NOTE),
 "paladin:Improved Lay on Hands":R('Armour buff on the Lay on Hands target. '+SELF_NOTE),
 "paladin:Blessing of Sanctuary":R('Target damage reduction and block retaliation of a blessing. '+SELF_NOTE),
 "paladin:Eye for an Eye":R('Reflects incoming spell critical damage. '+SELF_NOTE),
 "hunter:Improved Concussive Shot":U('Chance-based stun: '+CC_NOTE),
 "hunter:Entrapment":U('Trap immobilise chance: '+CC_NOTE),
 "hunter:Improved Wing Clip":U('Immobilise chance: '+CC_NOTE),
 "rogue:Improved Sprint":U('Movement-impairment break on Sprint: '+CC_NOTE),
 "rogue:Improved Kick":U('Silence on Kick: '+CC_NOTE),
 "rogue:Improved Ghostly Strike":U('Movement speed after Ghostly Strike: '+CC_NOTE),
 "rogue:Blackjack":U('Debuff and return to stealth after Sap or Blind: '+CC_NOTE),
 "priest:Blessed Concentration":R('Triggers after the priest takes critical damage. '+SELF_NOTE),
 "priest:Blessed Recovery":R('Heal over time after the priest takes a critical hit. '+SELF_NOTE),
 "priest:Inspiration":R('Armour buff on a healed target. '+SELF_NOTE),
 "priest:Book of Prayer":R('Mana refund from alternating healing spells. '+SELF_NOTE),
 "priest:Ascendance":R('Healing-resource buff with ally effects. '+SELF_NOTE),
 "priest:Spirit of Redemption":R('Effect on death. '+SELF_NOTE),
 "priest:Blackout":U('Random stun after Shadow damage: '+CC_NOTE),
 "priest:Silence":U('Target spell lockout: '+CC_NOTE),
 "shaman:Improved Healing Wave":R('Healing spell cast time; the official data is also malformed. '+SELF_NOTE),
 "shaman:Ancestral Healing":R('Armour buff on a healed target. '+SELF_NOTE),
 "shaman:Healing Way":R('Healing increase stacks on a target. '+SELF_NOTE),
 "shaman:Tidal Surge":R('Mana refund after healing. '+SELF_NOTE),
 "shaman:Spirit Link":R('Redistributes damage between party members. '+SELF_NOTE),
 "mage:Impact":U('Stun on a Fire spell proc: '+CC_NOTE),
 "mage:Improved Counterspell":U('Silence after Counterspell: '+CC_NOTE),
 "mage:Improved Blizzard":U('Movement slow on Blizzard ticks: '+CC_NOTE),
 "mage:Ice Block":R('Temporary damage immunity. '+SELF_NOTE),
 "mage:Improved Fire Ward":R('Reflects a Fire spell while Fire Ward is active. '+SELF_NOTE),
 "warlock:Curse of Exhaustion":U('Movement curse: '+CC_NOTE),
 "warlock:Pyroclasm":U('Stun chance on Fire hits: '+CC_NOTE),
 "warlock:Aftermath":U('Slow chance on Destruction hits: '+CC_NOTE),
 "druid:Nature's Grasp":U('Reactive root: '+CC_NOTE),
 "druid:Improved Nature's Grasp":U('Root application chance: '+CC_NOTE),
 "druid:Improved Starfire":U('Stun chance on Starfire: '+CC_NOTE),
 "druid:Brutal Impact":U('Stun duration: '+CC_NOTE),
 "druid:Feral Charge":U('Charge, interrupt and immobilise: '+CC_NOTE),
 "druid:Aessina's Bloom":R('Healing Touch cost effect for targets with Regrowth or Rejuvenation. '+SELF_NOTE),
 "druid:Tree of Life Form":R('Healing form not selectable in class options. '+SELF_NOTE)
};
