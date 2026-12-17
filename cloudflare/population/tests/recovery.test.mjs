import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SOURCE_SQL,INSERT_SQL} from '../recovery-sql.mjs';

test('recovery selects the latest valid observation per minute; preserves existing minutes and is idempotent',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE metric_events(id INTEGER PRIMARY KEY,type TEXT,realm TEXT,observed_at TEXT,payload_json TEXT); CREATE INDEX idx_metric_observed ON metric_events(observed_at); CREATE TABLE readings(realm TEXT,timestamp_ms INTEGER,online INTEGER,source TEXT,PRIMARY KEY(realm,timestamp_ms));");
 const insert=db.prepare('INSERT INTO metric_events VALUES(?,?,?,?,?)');
 const cases=[
  [1,"N'Zoth",'11:14:01',true,100],
  [2,"N'Zoth",'11:14:20',true,101],
  [3,"N'Zoth",'11:14:30',false,999],
  [4,"C'Thun",'11:15:10',true,0],
  [5,"C'Thun",'11:15:30',true,-1],
  [6,"Y'Shaarj",'11:16:00',true,70],
  [7,"Y'Shaarj",'11:15:00',true,3.5],
 ];
 for(const [id,realm,t,valid,population] of cases)insert.run(id,'server_info',realm,'2026-12-17T'+t+'.000Z',JSON.stringify({valid,population}));
 const rows=db.prepare(SOURCE_SQL).all('2026-12-17T11:14:00.000Z','2026-12-17T11:16:00.000Z');
 assert.deepEqual(rows.map(r=>[r.realm_id,r.online]),[['nzoth',101],['cthun',0]]);
 const points=rows.map(r=>({realm:r.realm_id,t:Date.parse(r.observed_at),minute:Math.floor(Date.parse(r.observed_at)/60000)*60000,online:r.online}));
 db.prepare('INSERT INTO readings VALUES(?,?,?,?)').run('nzoth',points[0].minute+1000,99,'existing');
 assert.equal(Number(db.prepare(INSERT_SQL).run(JSON.stringify(points)).changes),1);
 assert.equal(Number(db.prepare(INSERT_SQL).run(JSON.stringify(points)).changes),0);
 assert.deepEqual(db.prepare('SELECT realm,online,source FROM readings ORDER BY realm').all().map(r=>[r.realm,r.online,r.source]),[['cthun',0,'in-game .server info'],['nzoth',99,'existing']]);
 db.close();
});
