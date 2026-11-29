import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractClaims,ledgerFor,factsOf} from '../../tools/sim/ability-claims.mjs';
import {eligibleTalents,ledgerOf,buildAbilityLedgers,summariseLedgers,claimScope,harnessVerified} from '../../tools/sim/ability-harness.mjs';
import {EXECUTORS} from '../../tools/sim/ability-executors.mjs';

test('claim extraction: every number of a description lands in exactly one claim, none is dropped',()=>{
  const text='A short-range shot that deals 50% weapon damage and disorients the target for 4 sec. Cannot be used on allies with less than 80% health or below level 35. Dealing 101 Frost damage every 1 sec for 5 sec.';
  const claims=extractClaims(text);
  const digits=[...text.matchAll(/\d+/g)].map(m=>Number(m[0]));
  const claimed=claims.flatMap(c=>c.numbers.map((n,i)=>c.unit.split(',')[i]==='ms'&&!['hot-seconds'].includes(c.kind)?n/1000:n));
  assert.deepEqual([...claimed].sort((a,b)=>a-b),[...digits].sort((a,b)=>a-b),'the claimed numbers are exactly the numbers in the text');
  assert.deepEqual(claims.map(c=>c.kind),['weapon-damage-pct','duration-ms','health-threshold-pct','level-threshold','damage-per-interval']);
  assert.deepEqual(claims.find(c=>c.kind==='damage-per-interval').numbers,[101,1000,5000]);
  assert.equal(claims.filter(c=>c.kind==='unclassified').length,0);
  assert.deepEqual(extractClaims('Instantly strikes for 7 something.').map(c=>[c.kind,c.numbers[0]]),[['unclassified',7]],'a number the extractor cannot place is reported, not dropped');
});

test('ledger statuses: agrees, agrees-weak, differs, unsourced, unclassified',()=>{
  const rank={record:{fields:{referenceDamage:[160,192],referenceCooldownMs:30000,referenceSlowMs:6000,weaponCoefficient:0.35}},referenceCooldownMs:30000,castMs:0,maxRange:10};
  const l=ledgerFor('Deals 160 to 192 Fire damage, 35% weapon damage, slows for 6 sec. Also 999 to 1000 damage and 77% weapon damage. Lasts 4 sec.',rank);
  const status=kind=>l.claims.filter(c=>c.kind===kind).map(c=>c.status);
  assert.deepEqual(status('damage-range'),['agrees','unsourced'.replace('unsourced','differs')],'the same-kind field exists with other numbers: differs');
  assert.deepEqual(status('weapon-damage-pct'),['agrees','differs']);
  assert.deepEqual(status('duration-ms'),['agrees','differs'],'6000 ms is in referenceSlowMs; 4000 ms differs from the only duration field');
  assert.deepEqual(ledgerFor('Awards 2 combo points.',{record:{fields:{referenceDamage:[5,6]}}}).claims.map(c=>c.status),['unsourced'],'no field of the same kind exists');
  assert.equal(l.summary.claims,l.claims.length);
  const coincidence=ledgerFor('Heals for 10 yards.',{record:{fields:{referenceRadius:10}}});
  assert.ok(['agrees','agrees-weak'].includes(coincidence.claims[0].status));
  assert.ok(factsOf({record:{fields:{referenceDamage:[1,2],note:'text'}}}).every(f=>f.values.every(Number.isFinite)),'only numeric fields become facts');
});

test('claim scope is decided per clause: damage to enemies stays DPS when the same sentence heals the party',()=>{
  const text='Causes an explosion, causing 27 to 31 Holy damage to all enemy targets within 10 yards and healing all party members within 10 yards for 54 to 62. Disorients the target for 3 sec.';
  const claims=extractClaims(text),scope=kind=>claims.filter(c=>c.kind===kind).map(c=>claimScope(text,c));
  assert.deepEqual(scope('damage-range'),['dps']);
  assert.deepEqual(scope('heal-range'),['deferred-role']);
  assert.deepEqual(scope('duration-ms'),['utility']);
});

test('eligible talents are ability-type (no rank parameters) and linked to an engine reference rank by spell id',()=>{
  const eligible=eligibleTalents();
  assert.ok(eligible.length>=40);
  for(const {talent,rank} of eligible){assert.equal((talent.rankParameters||[]).length,0);assert.ok(talent.spellIds.includes(rank.spellId));}
  const names=eligible.map(x=>x.talent.name);
  for(const n of ['Combustion','Swiftmend','Chastise','Holy Nova','Blast Wave','Arcane Power'])assert.ok(names.includes(n),n);
});

test('executors: Combustion, Swiftmend and Chastise are confirmed against the engine with every check passing',()=>{
  const ledgers=buildAbilityLedgers(),by=name=>ledgers.find(l=>l.name===name);
  for(const name of ['Combustion','Swiftmend','Chastise']){
    const l=by(name);assert.equal(l.status,'engine-confirmed',name+': '+l.blockers.join(' | '));
    assert.ok(l.checks.length>=2&&l.checks.every(c=>c.pass),name);
    assert.ok(l.claims.filter(c=>c.scope==='dps').every(c=>c.engineConfirmed),name+' every DPS claim is confirmed');
    assert.ok(l.inputs.length>0,name+' lists the inputs the description does not state');
  }
  assert.deepEqual(by('Combustion').checks.map(c=>[c.expected,c.actual]),[[10,10],[3,3]]);
  assert.deepEqual(by('Swiftmend').checks.map(c=>[c.expected,c.actual]),[[12,12],[18,18]]);
  assert.ok(by('Chastise').claims.some(c=>c.scope==='utility'),'the disorient is recorded as utility, not dropped');
});

test('the harness detects a description that no longer matches the engine (changed number fails the check)',()=>{
  const item=eligibleTalents().find(x=>x.talent.name==='Combustion');
  const changed={...item,talent:{...item.talent,descriptions:item.talent.descriptions.map(d=>d.replace('by 10%','by 12%').replace('3 critical','4 critical'))}};
  const l=ledgerOf(changed);
  assert.notEqual(l.status,'engine-confirmed');
  assert.deepEqual(l.checks.map(c=>c.pass),[false,false]);
  assert.ok(l.blockers.some(b=>b.startsWith('check failed')),'the failure is listed as a blocker');
});

test('an ability with no executor is never promoted, and says what it is missing',()=>{
  const l=buildAbilityLedgers().find(x=>x.name==='Blast Wave');
  assert.equal(l.status,'ledger-only');assert.ok(l.blockers.includes('no engine executor for this ability yet'));
  assert.match(l.policyNeeded??'',/Explicit|required/,'the engine policy blocker is reported verbatim');
  assert.equal(l.checks.length,0);
});

test('an evidence record that disagrees with the description is reported as a conflict and blocks confirmation',()=>{
  const item=eligibleTalents().find(x=>x.talent.name==='Combustion');
  const conflicting={...item,rank:{...item.rank,record:{...item.rank.record,fields:{...item.rank.record.fields,critPerHitPct:12}}}};
  const l=ledgerOf(conflicting);
  assert.notEqual(l.status,'engine-confirmed');
  assert.ok(l.blockers.some(b=>b.startsWith('evidence record disagrees')),l.blockers.join(' | '));
});

test('summary counts are consistent and the committed ledger matches the live harness',()=>{
  const live=buildAbilityLedgers(),summary=summariseLedgers(live);
  assert.equal(summary.abilities,live.length);
  assert.equal(summary.engineConfirmed+summary.partlyConfirmed+summary.evidenceConflict+summary.ledgerOnly,live.length);
  const committed=JSON.parse(readFileSync(new URL('../../docs/sim/data/talents/ability-ledger.json',import.meta.url),'utf8'));
  assert.deepEqual(committed.summary,summary,'regenerate with: node tools/sim/audit-abilities.mjs --json docs/sim/data/talents/ability-ledger.json --md docs/sim/ABILITY-LEDGER.md');
  assert.deepEqual(committed.ledgers.map(l=>[l.talentId,l.status]),live.map(l=>[l.talentId,l.status]));
  assert.deepEqual([...harnessVerified(live).keys()].sort(),live.filter(l=>l.status==='engine-confirmed').map(l=>`${l.classId}:${l.talentId}`).sort());
  for(const id of Object.keys(EXECUTORS))assert.ok(live.some(l=>l.abilityId===id),'executor for an unknown ability: '+id);
});
