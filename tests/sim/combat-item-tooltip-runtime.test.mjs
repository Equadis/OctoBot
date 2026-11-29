import test from 'node:test';import assert from 'node:assert/strict';import {parseTimedEquipmentTooltip,compileEquipmentTooltips} from '../../docs/sim/core/combat-item-tooltip-runtime.mjs';
const tooltip='Use: Increases your attack power by 200 for 20 sec.';
const gear={trinket1:{id:123,name:'Fixture',effects:[tooltip]}};
const req={slot:'trinket1',itemId:123,tooltip,acknowledgeUnverifiedTiming:true,cooldownMs:120000,atMs:[0]};
test('exact timed AP tooltip is compiled with source and supplied timing',()=>{const [x]=compileEquipmentTooltips(gear,{},[req]);assert.equal(x.effect.durationMs,20000);assert.equal(x.effect.modifiers[0].value,200);assert.equal(x.cooldownMs,120000);assert.throws(()=>compileEquipmentTooltips(gear,{},[{...req,itemId:124}]));assert.throws(()=>compileEquipmentTooltips(gear,{},[req,req]));assert.equal(parseTimedEquipmentTooltip(tooltip+' Also heals you.'),null);});
test('damage and extra attack patterns preserve exact wording and reject ambiguous effects',()=>{assert.deepEqual(parseTimedEquipmentTooltip('Chance on hit: Blasts the target for 20 to 30 Fire damage.').effect,{kind:'damage',min:20,max:30,school:'fire'});assert.equal(parseTimedEquipmentTooltip('Chance on hit: Grants 2 extra attacks.').effect.count,2);assert.equal(parseTimedEquipmentTooltip('Chance on hit: deals some damage.'),null);});

test('source-shaped resource, damage, extra attack and poison patterns retain their scope',()=>{assert.deepEqual(parseTimedEquipmentTooltip('Chance on melee attack to restore 35 energy.').effect,{kind:'resource',resource:'energy',amount:35});assert.equal(parseTimedEquipmentTooltip('Your normal melee swings have a chance to Invigorate you, healing you for 90 to 111.').eligibility,'white-melee');assert.equal(parseTimedEquipmentTooltip('Equip: 2% chance on melee hit to gain 1 extra attack.').chance,.02);assert.equal(parseTimedEquipmentTooltip('Chance on hit: Poisons target for 8 Nature damage every 2 sec for 20 sec.').effect.intervalMs,2000);assert.equal(parseTimedEquipmentTooltip('Chance on hit: Grants 1 extra attack on your next swing.'),null);});

test('absorb and life transfer patterns retain capacity, scope and unknown school',()=>{assert.deepEqual(parseTimedEquipmentTooltip('Use: Absorbs 750 to 1251 damage.  Lasts 20 sec.').effect,{kind:'absorb',min:750,max:1251,durationMs:20000,schools:null});assert.deepEqual(parseTimedEquipmentTooltip('Chance on hit: Shields the wielder from physical damage, absorbing 55 to 86 damage. Lasts 20 sec.').effect.schools,['physical']);assert.equal(parseTimedEquipmentTooltip('Chance on hit: Steals 30 life from target enemy.').effect.requiresSchool,true);});

test('damage and mana restoration tooltip is mapped as one compound effect',()=>{const p=parseTimedEquipmentTooltip('Equip: Gives a chance when your harmful spells land to deal 100 Shadow damage and restore 100 mana to you.');assert.equal(p.effect.kind,'compound');assert.equal(p.effect.effects[0].min,100);assert.equal(p.effect.effects[1].amount,100);});

test('incoming resource set bonus retains all three values without guessing the active resource',()=>{const x=parseTimedEquipmentTooltip('When struck in combat has a chance of returning 300 mana, 10 rage, or 40 energy to the wearer.');assert.equal(x.trigger,'struck');assert.deepEqual(x.effect.amounts,{mana:300,rage:10,energy:40});});

test('Eviscerate combo-point critical set tooltip retains exact eligible sources',()=>{const x=parseTimedEquipmentTooltip("Your Eviscerate has a 5% chance per combo point to reveal a flaw in your opponent's armor, granting a 100% critical hit chance for your next Backstab, Sinister Strike, Noxious Assault, or Hemorrhage.");assert.equal(x.chancePerComboPoint,.05);assert.deepEqual(x.sources,['Eviscerate']);assert.deepEqual(x.effect.guaranteedCrit.sources,['Backstab','Sinister Strike','Noxious Assault','Hemorrhage']);});

test('compound energy dodge and haste set tooltip retains all effects',()=>{const p=parseTimedEquipmentTooltip('2% chance to restore 30 energy and increase dodge and melee attack speed by 10% for 8 sec.');assert.equal(p.chance,.02);assert.equal(p.effect.effects[0].amount,30);assert.equal(p.effect.effects[1].durationMs,8000);assert.deepEqual(p.effect.effects[1].modifiers.map(x=>x.stat),['incomingDodgeDeltaPct','meleeHasteFactor']);});
test('harmful spell damage proc excludes healing and timed attack speed is mapped',()=>{const p=parseTimedEquipmentTooltip('Equip: Gives a chance when your harmful spells land to increase the damage of your spells and effects by up to 132 for 10 sec.');assert.equal(p.effect.modifiers.length,6);assert.ok(p.effect.modifiers.every(m=>m.value===132&&m.stat!=='healingPower'));assert.equal(parseTimedEquipmentTooltip('Use: Increases your attack speed by 20% for 15 sec.').effect.durationMs,15000);});

test('M6 recurring shapes map onto executable kinds and never default what the text omits',()=>{
  const p=parseTimedEquipmentTooltip;
  assert.deepEqual(p('Use: Absorbs 300 to 400 physical damage. Lasts 30 sec.').effect,{kind:'absorb',min:300,max:400,durationMs:30000,schools:['physical']});
  assert.deepEqual(p('Use: Restores 100 health every 5 sec for 20 sec.').effect,{kind:'periodic-restore',resource:'health',amount:100,intervalMs:5000,durationMs:20000});
  assert.equal(p('Use: Restores 100 health every 3 sec for 20 sec.'),null,'a duration that is not a whole number of ticks is not mapped');
  assert.equal(p('Chance on hit: Wounds the target for 20 to 30 damage.').effect.requiresSchool,true,'school is not in the text');
  assert.equal(p('Chance on hit: Wounds the target for 20 to 30 damage.').effect.school,undefined);
  assert.equal(p('Chance on hit: Delivers a fatal wound for 15 damage.').effect.max,15);
  assert.deepEqual([p('Chance on hit: Steals 10 to 20 life from target enemy.').effect.requiresLeech,p('Chance on hit: Steals 10 to 20 life from target enemy.').effect.max],[true,20]);
  const bleed=p('Chance on hit: Wounds the target causing them to bleed for 60 damage over 12 sec.').effect;
  assert.deepEqual([bleed.kind,bleed.requiresInterval,bleed.intervalMs],['periodic-damage',true,undefined]);
  const ball=p('Chance on hit: Hurls a fiery ball that causes 30 to 40 Fire damage and an additional 20 damage over 8 sec.').effect;
  assert.deepEqual([ball.kind,ball.effects.map(x=>x.kind)],['compound',['damage','periodic-damage']]);
});

test('over-time tooltips compile only with an explicit tick interval and divide the total across ticks',()=>{
  const tip='Chance on hit: Wounds the target causing them to bleed for 60 damage over 12 sec.';
  const g={mainHand:{id:9,name:'Bleeder',effects:[tip]}};
  const base={slot:'mainHand',itemId:9,tooltip:tip,acknowledgeUnverifiedTiming:true,cooldownMs:0,chance:.1,school:'physical',outcomes:[{name:'hit',probability:1,multiplier:1,landed:true}],mitigation:'none',refresh:'refresh',tickAtExpiry:true};
  assert.throws(()=>compileEquipmentTooltips(g,{classId:'rogue'},[base]),/tick interval/);
  assert.throws(()=>compileEquipmentTooltips(g,{classId:'rogue'},[{...base,intervalMs:5000}]),/tick interval/);
  const [x]=compileEquipmentTooltips(g,{classId:'rogue'},[{...base,intervalMs:3000}]);
  assert.equal(x.effect.intervalMs,3000);assert.equal(x.effect.min,15);assert.equal(x.effect.durationMs,12000);assert.equal(x.effect.school,'physical');
  assert.equal(x.effect.requiresInterval,undefined);
});
