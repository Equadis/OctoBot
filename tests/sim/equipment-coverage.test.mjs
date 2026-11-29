import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {measure,patternOf,traits} from '../../tools/sim/audit-equipment-coverage.mjs';

test('pattern grouping replaces numbers, schools, stats and powers so recurring shapes group',()=>{
  assert.equal(patternOf('Chance on hit: Blasts a target for 20 to 30 Fire damage.'),patternOf('Chance on hit: Blasts a target for 5 to 9 Nature damage.'));
  assert.notEqual(patternOf('Wounds the target for 5 damage.'),patternOf('Stuns target for 5 sec.'));
});

test('open inputs name what no tooltip states; use effects need an item cooldown',()=>{
  assert.ok(traits('Use: Increases Attack Power by 100 for 10 sec.').openInputs.some(i=>/item cooldown/.test(i)));
  assert.ok(traits('Chance on hit: Blasts a target for 20 Fire damage.').openInputs.some(i=>/proc rate/.test(i)));
});

test('measured coverage is internally consistent, counts enchants, and the committed report matches the live measurement',()=>{
  const r=measure();
  assert.equal(r.coverage.mapped+r.coverage.unmapped,r.population.eventConditionalUnmapped);
  assert.equal(r.liveVerified,0,'nothing here is live verified');
  assert.ok(r.enchants.event===10&&r.enchants.runtimeSupported===r.enchants.event,'all five event enchant families, main and off hand');
  const committed=JSON.parse(readFileSync(new URL('../../docs/sim/data/items/equipment-runtime-coverage.json',import.meta.url),'utf8'));
  assert.deepEqual(committed.coverage,r.coverage,'regenerate with: node tools/sim/audit-equipment-coverage.mjs --json docs/sim/data/items/equipment-runtime-coverage.json --md docs/sim/EQUIPMENT-COVERAGE.md');
  assert.deepEqual(committed.enchants,r.enchants);
  for(const row of r.rows.filter(x=>x.mapped))assert.ok(row.runtimeKind,'every mapped line names the runtime kind it compiles to');
});
