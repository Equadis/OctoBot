import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {LATEST_READINGS_SQL} from '../src/snapshot.js';

const schema=readFileSync(new URL('../migrations/0001_readings.sql',import.meta.url),'utf8');
test('latest readings return one newest row per realm by index seek, never a table scan',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(schema);
 const insert=db.prepare('INSERT INTO readings VALUES (?,?,?,?)');
 for(const realm of ['all','nzoth','cthun'])for(let t=1;t<=500;t++)insert.run(realm,t,t*2,'x');
 const rows=db.prepare(LATEST_READINGS_SQL).all();
 assert.deepEqual(rows.map(r=>[r.realm,r.timestamp_ms,r.online]),[['all',500,1000],['nzoth',500,1000],['cthun',500,1000]]);
 const plan=db.prepare('EXPLAIN QUERY PLAN '+LATEST_READINGS_SQL).all().map(r=>r.detail).join('\n');
 assert.match(plan,/SEARCH readings USING/);
 assert.doesNotMatch(plan,/SCAN readings|TEMP B-TREE/);
});
