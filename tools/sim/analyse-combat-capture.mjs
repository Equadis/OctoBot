// Usage: node tools/sim/analyse-combat-capture.mjs <OctoCombatCapture.lua> [--out DIR] [--expect expectations.json] [--keep-names]
// Reads the saved-variable file without executing Lua, normalizes every session into the octosim-combat-log-v1 schema, validates it with the
// existing importer, and writes normalized-log-<session>.json and analysis-<session>.json. Exit code 1 when a session is incomplete or an expectation is a discrepancy.
import fs from 'node:fs';
import path from 'node:path';
import {parseCombatCaptures} from './combat-captures.mjs';
import {normalizeSession} from './combat-normalize.mjs';
import {analyseCapture,compareExpectation} from './combat-analyse.mjs';
import {importNormalizedCombatLog} from '../../docs/sim/core/combat-log-verification.mjs';

const args=process.argv.slice(2),get=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null;};
const input=args.find(a=>!a.startsWith('--')&&args[args.indexOf(a)-1]!=='--out'&&args[args.indexOf(a)-1]!=='--expect');
if(!input){console.error('Usage: node tools/sim/analyse-combat-capture.mjs <OctoCombatCapture.lua> [--out DIR] [--expect file.json] [--keep-names]');process.exit(2);}
const out=get('--out')??'.',keepNames=args.includes('--keep-names');
fs.mkdirSync(out,{recursive:true});
const raw=parseCombatCaptures(fs.readFileSync(input,'utf8'));
let exit=0;const summary=[];
for(const session of raw.sessions){
  const normalized=normalizeSession(session,{keepNames});
  const imported=importNormalizedCombatLog(normalized.log);           // the existing validation pipeline
  const analysis=analyseCapture({...normalized,log:imported});
  const checks=get('--expect')?JSON.parse(fs.readFileSync(get('--expect'),'utf8')).expectations.map(e=>compareExpectation(analysis,e)):[];
  fs.writeFileSync(path.join(out,`normalized-log-${session.session}.json`),JSON.stringify(imported,null,1)+'\n');
  fs.writeFileSync(path.join(out,`analysis-${session.session}.json`),JSON.stringify({...analysis,expectationChecks:checks},null,1)+'\n');
  if(normalized.nameMap)fs.writeFileSync(path.join(out,`names-${session.session}.local.json`),JSON.stringify(normalized.nameMap,null,1)+'\n');
  summary.push({session:session.session,captureComplete:session.complete,logComplete:imported.complete,rejectedLines:imported.rejected.length,events:imported.events.length,segments:analysis.segments.map(s=>s.label),checks:checks.map(c=>c.status)});
  if(!session.complete||!imported.complete||checks.some(c=>c.status==='discrepancy'))exit=1;
}
console.log(JSON.stringify({sessions:summary,rejectedRecords:raw.rejected.length},null,1));
if(!raw.sessions.length||raw.rejected.length)exit=1;
process.exit(exit);
