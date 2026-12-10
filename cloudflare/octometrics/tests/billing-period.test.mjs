import {test} from 'node:test';
import assert from 'node:assert/strict';
import {billingPeriodStart} from '../billing-period.mjs';

test('billing period rolls forward from a fixed renewal day',()=>{
 const at=value=>new Date(value+'T12:00:00Z');
 assert.equal(billingPeriodStart('2026-11-09',at('2026-12-10')),'2026-12-09');
 assert.equal(billingPeriodStart('2026-11-09',at('2026-12-08')),'2026-11-09');
 assert.equal(billingPeriodStart('2026-11-09',at('2027-01-03')),'2026-12-09');
 assert.equal(billingPeriodStart('2026-01-31',at('2027-03-01')),'2027-02-28');
 assert.throws(()=>billingPeriodStart('2026-12-20',at('2026-12-10')));
 assert.throws(()=>billingPeriodStart(undefined,at('2026-12-10')));
});
