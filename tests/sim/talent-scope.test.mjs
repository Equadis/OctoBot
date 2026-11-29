// M9: the DPS scope view of the talent audit. It must never change the 476-talent denominator or the implementation
// classification, must keep indirect DPS effects in scope, and must record a reason for every out-of-scope decision.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PENDING_SCOPE,SCOPE_KINDS,findingScope} from '../../tools/sim/talent-findings.mjs';

const report=JSON.parse(readFileSync(new URL('../../docs/sim/data/talents/audit-report.json',import.meta.url),'utf8'));
const CLASSES=['warrior','paladin','hunter','rogue','priest','shaman','mage','warlock','druid'];
const data=Object.fromEntries(CLASSES.map(c=>[c,JSON.parse(readFileSync(new URL(`../../docs/sim/data/talents/${c}.json`,import.meta.url),'utf8'))]));
const INDIRECT_DPS_DIMENSIONS=['buff provider strength','resource generation','pet and summon','enemy debuff','area geometry','aura stacks','party aura','totem timing','execute rage scaling','mana regeneration while casting'];

test('the 476-talent denominator and the implementation classification are unchanged by the scope view',()=>{
  assert.equal(report.rows.length,476);
  const total=Object.values(report.summary).reduce((n,c)=>n+c.talents,0);assert.equal(total,476);
  const classes=['verified-functioning','implemented-unverified','partial','missing','conflicting-or-disputed'];
  assert.equal(classes.reduce((n,k)=>n+report.rows.filter(r=>r.classification===k).length,0),476);
  assert.equal(report.scopeSummary.totalTalents,476);
  const s=report.scopeSummary;
  assert.equal(s.inDpsScope+s.mixed.total+s.outsideDpsScope.total,476);
  assert.equal(s.outsideDpsScope.utility+s.outsideDpsScope.deferredRole,s.outsideDpsScope.total);
  assert.equal(s.dpsDenominator,476-s.outsideDpsScope.total);
  const v=s.dpsView;assert.equal(v.verified+v.unverified+v.partial+v.missing+v.conflicting,s.dpsDenominator);
  assert.equal(s.validatedAgainstOctoWoW,0,'nothing is validated against OctoWoW yet; implementation and validation are separate metrics');
});

test('every scope decision names an existing talent that really has a pending rule, a valid kind and a reason',()=>{
  for(const [key,decision] of Object.entries(PENDING_SCOPE)){
    const [classId,...rest]=key.split(':'),name=rest.join(':');
    const talent=data[classId].talents.find(t=>t.name===name);assert.ok(talent,'unknown talent '+key);
    const row=report.rows.find(r=>r.classId===classId&&r.id===talent.id);
    assert.ok(row.rules.some(r=>r.kind==='pending'),`${key} has no pending rule to decide`);
    assert.ok(SCOPE_KINDS.includes(decision.kind),key);
    assert.ok(decision.why.length>=60,`${key} needs a real reason`);
  }
});

test('outside-DPS-scope talents keep every rule and finding, are never verified, and have no DPS-relevant remainder',()=>{
  const outside=report.rows.filter(r=>r.scope.status==='outside-dps-scope');
  assert.ok(outside.length>0);
  for(const r of outside){
    assert.ok(r.rules.length>0,`${r.name} keeps its rules`);
    assert.notEqual(r.classification,'verified-functioning',`${r.name}: a verified talent cannot be out of scope`);
    assert.equal(r.scope.dpsRemainingRules,0,r.name);
    assert.ok(r.scope.kinds.length>0&&r.scope.kinds.every(k=>SCOPE_KINDS.includes(k)),r.name);
    assert.ok(r.scope.reasons.length>0,`${r.name} records why`);
    assert.equal(r.scope.dpsClassification,'outside-dps-scope');
    assert.ok(r.rules.every(x=>!x.state.startsWith('applied')),`${r.name} has an applied DPS rule, so it is mixed, not outside`);
  }
});

test('indirect DPS effects are never classed as out of scope',()=>{
  for(const r of report.rows)for(const f of r.findings){
    if(INDIRECT_DPS_DIMENSIONS.includes(f.dimension)&&!['healthPct'].includes(f.stat))
      assert.equal(findingScope(f),'dps',`${r.name} ${f.stat} (${f.dimension}) is indirect DPS`);
  }
  for(const r of report.rows.filter(x=>x.scope.status==='outside-dps-scope'))
    for(const f of r.findings)assert.ok(!INDIRECT_DPS_DIMENSIONS.includes(f.dimension)||f.stat==='healthPct',`${r.name} lost an indirect DPS effect`);
});

test('mixed talents with a DPS-relevant effect still unimplemented stay partial or missing, never promoted',()=>{
  for(const r of report.rows.filter(x=>x.scope.status==='mixed'&&x.scope.dpsRemainingRules>0)){
    assert.notEqual(r.scope.dpsClassification,'verified-functioning',r.name);
    assert.equal(r.scope.dpsClassification,r.classification,`${r.name} keeps its implementation classification`);
  }
  for(const r of report.rows.filter(x=>x.scope.status==='mixed'&&x.scope.dpsRemainingRules===0&&x.classification==='partial'))
    assert.equal(r.scope.dpsClassification,'implemented-unverified',r.name+' has only out-of-scope remainder; it is implemented but not verified');
});

test('finding scope: slows and stuns are utility, enemy attack debuffs and survivability are deferred-role, buff strength and pets stay DPS',()=>{
  assert.equal(findingScope({stat:'slowChancePct',dimension:'crowd control'}),'utility');
  assert.equal(findingScope({stat:'attackPowerReductionPct',dimension:'crowd control'}),'deferred-role');
  assert.equal(findingScope({stat:'resistChancePct',dimension:'survivability'}),'deferred-role');
  assert.equal(findingScope({stat:'threatPct',dimension:'threat'}),'deferred-role');
  assert.equal(findingScope({stat:'buffEffectivenessPct',dimension:'buff provider strength'}),'dps');
  assert.equal(findingScope({stat:'damagePct',dimension:'pet and summon'}),'dps');
  assert.equal(findingScope({stat:'healthPct',dimension:'pet and summon'}),'deferred-role');
});
