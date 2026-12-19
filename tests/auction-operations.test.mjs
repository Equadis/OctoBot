import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {switchBindings} from '../cloudflare/octometrics/auction-switches.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const plain=(name,text)=>({type:'plain_text',name,text});
const live=[{type:'r2_bucket',name:'AUCTION_SNAPSHOTS'},{type:'secret_text',name:'AUCTION_PUSH_TOKEN'},
 plain('AUCTION_SNAPSHOT_MODE','true'),plain('AUCTION_COLLECTION_PAUSED','true'),plain('AUCTION_IMPORT_ENABLED','true')];

test('resuming lifts the pause, closes the import and keeps every other binding',()=>{
 assert.deepEqual(switchBindings(live,'running'),[
  {type:'inherit',name:'AUCTION_SNAPSHOTS'},{type:'inherit',name:'AUCTION_PUSH_TOKEN'},{type:'inherit',name:'AUCTION_SNAPSHOT_MODE'},
  plain('AUCTION_COLLECTION_PAUSED','false'),plain('AUCTION_IMPORT_ENABLED','false')]);
 assert.equal(switchBindings(live,'paused').find(b=>b.name==='AUCTION_COLLECTION_PAUSED').text,'true');
});

test('resuming refuses a PvP allowlist and unknown values',()=>{
 assert.throws(()=>switchBindings([...live,plain('AUCTION_COLLECTION_REALMS',"N'Zoth,Y'Shaarj")],'running'),/PvE only/);
 assert.throws(()=>switchBindings(live,'on'),/running/);
});

test('usage reports arrive well inside the age the Worker accepts',()=>{
 const workflow=read('.github/workflows/report-auction-budget.yml');
 const seconds=Number(/sleep (\d+)/.exec(workflow)?.[1]);
 const fallback=Number(/AUCTION_BUDGET_MAX_AGE_MS\)\|\|(\d+)/.exec(read('cloudflare/octometrics/auction-budget.mjs'))[1]);
 assert.ok(seconds*1000*2<=fallback,'one missed report must not stop collection');
 assert.match(workflow,/gh workflow run report-auction-budget\.yml/);
 assert.match(workflow,/actions: write/);
});

test('a Worker deploy is not blocked while collection is running',()=>{
 assert.doesNotMatch(read('cloudflare/octometrics/deploy-worker.mjs'),/OCTOMETRICS_ALLOW_AUCTION_LIVE/);
});

test('a failed result load stays reported and is retried',()=>{
 const js=read('docs/auction-house/auction.js');
 assert.match(js,/else if\(state\.itemsFailed\)await refreshItems\(\)/);
 assert.match(js,/state\.itemsFailed\?ITEMS_FAILED:''/);
});
