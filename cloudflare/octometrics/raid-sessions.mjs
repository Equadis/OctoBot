/**
 * Authoritative raid sessions for the OctoMetrics Worker (telemetry schema 1).
 *
 * The World Buff Tracker (services/world-buff-tracker) owns raid lifecycle: it decides when a raid
 * formed, which raid it is (#702), who is in it (as aggregate guild counts) and when it ended. This
 * module only VALIDATES what it pushes, and turns the latest pushed state into the summary view.
 * It is deliberately NOT a second raid state machine: no raid is ever created, merged, split or ended here.
 *
 * Pure functions, no I/O, so they are unit-tested against the same fixtures as the tracker.
 */
import {estimateClear,learnDurations} from './raid-intel.mjs';

export const SCHEMA=1;
export const RT_ROLE='rt',RT_ACCOUNT='bufftracker';
/** Telemetry zone id -> the head (raid-intel key) whose lair it is. */
export const ZONE_HEAD=Object.freeze({onyxia:'onyxia',bwl:'nefarian'});
/** A snapshot older than this is shown, but flagged stale. */
export const FRESH_MS=180_000;
/** Older than this, the last-known state is no longer shown as live at all. */
export const EXPIRE_MS=6*3_600_000;

const STATUS=new Set(['in_progress','leaving','ended']);
const CONFIDENCE=new Set(['confirmed','high','tentative']);
const END_REASON=new Set(['kill_confirmed','departed','disbanded','interrupted']);
const CLEAR_SOURCE=new Set(['chronicle_kill','roster_departure']);
const GUILD_KIND=new Set(['guild','guild-led','collab','pug','unknown']);
const AMBIGUITY=new Set(['overlapping_assembly','truncated_view','staggered_arrivals']);

const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const str=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max;
const ts=(v,now)=>{if(typeof v!=='string')return null;const t=Date.parse(v);return Number.isFinite(t)&&t<=now+60_000&&t>=Date.UTC(2024,0,1)?t:null;};

function cleanGuild(g){
  if(!g||typeof g!=='object'||!GUILD_KIND.has(g.kind)||!str(g.label,80))return null;
  if(!int(g.rosterSize,0,500)||!int(g.known,0,500)||!int(g.unguilded,0,500))return null;
  if(!Array.isArray(g.guilds)||g.guilds.length>5)return null;
  const guilds=[];
  for(const x of g.guilds){if(!x||!str(x.name,60)||!int(x.count,1,500))return null;guilds.push({name:x.name,count:x.count});}
  return {kind:g.kind,label:g.label,rosterSize:g.rosterSize,known:g.known,unguilded:g.unguilded,guilds};
}

/** One session, or null if anything is malformed or impossible. Unknown fields are dropped. */
export function cleanSession(s,now=Date.now()){
  if(!s||typeof s!=='object'||!STATUS.has(s.status)||!CONFIDENCE.has(s.confidence)||!str(s.key,48))return null;
  if(s.id!==null&&!int(s.id,1,10_000_000))return null;
  const formedAt=ts(s.formedAt,now),lastConfirmedAt=ts(s.lastConfirmedAt,now);
  if(formedAt===null||lastConfirmedAt===null)return null;
  if(!int(s.players,0,500)||!int(s.peak,0,500)||!int(s.rosterSize,0,500))return null;
  if(typeof s.continuity!=='number'||!(s.continuity>=0&&s.continuity<=1))return null;
  const guild=cleanGuild(s.guild);if(!guild)return null;
  if(typeof s.trusted!=='boolean'||typeof s.resumed!=='boolean')return null;
  const out={id:s.id,key:s.key,status:s.status,confidence:s.confidence,formedAt:s.formedAt,lastConfirmedAt:s.lastConfirmedAt,
    players:s.players,peak:s.peak,rosterSize:s.rosterSize,continuity:s.continuity,guild,trusted:s.trusted,resumed:s.resumed};
  if(s.resumedAt!==undefined){const resumed=ts(s.resumedAt,now);if(resumed===null||resumed<formedAt)return null;out.resumedAt=s.resumedAt;}
  if(s.status==='ended'){
    const endedAt=ts(s.endedAt,now);
    // An end before the start is an impossible duration, never stored.
    if(endedAt===null||endedAt<formedAt||!END_REASON.has(s.endReason)||!CLEAR_SOURCE.has(s.clearSource))return null;
    // Only a Chronicle kill may claim a kill.
    if(s.endReason==='kill_confirmed'&&s.clearSource!=='chronicle_kill')return null;
    if(s.clearSource==='chronicle_kill'&&s.endReason!=='kill_confirmed')return null;
    if(s.confirmedAt!==undefined){const confirmed=ts(s.confirmedAt,now);if(confirmed===null||confirmed<endedAt)return null;out.confirmedAt=s.confirmedAt;}
    out.endedAt=s.endedAt;out.endReason=s.endReason;out.clearSource=s.clearSource;
  }else if(s.endedAt!==undefined||s.endReason!==undefined)return null;
  return out;
}

/** A `raid_sessions` snapshot -> the stored payload, or null. */
export function validateRaidSessions(e,now=Date.now()){
  if(!e||e.type!=='raid_sessions'||e.schema!==SCHEMA||!(e.zone in ZONE_HEAD)||e.role!==RT_ROLE||e.account!==RT_ACCOUNT)return null;
  if(!str(e.eventId,120)||typeof e.seq!=='number'||!Number.isFinite(e.seq)||e.seq<=0)return null;
  if(!e.thresholds||!int(e.thresholds.formAt,1,100)||!int(e.thresholds.floor,1,100))return null;
  const lair=e.lair;
  if(!lair||!int(lair.present,0,500)||typeof lair.complete!=='boolean'||!int(lair.unassigned,0,500))return null;
  let ambiguity=null;
  if(lair.ambiguity!==null&&lair.ambiguity!==undefined){
    const a=lair.ambiguity;
    if(!AMBIGUITY.has(a.kind)||!int(a.players,0,500)||!str(a.reason,200))return null;
    ambiguity={kind:a.kind,players:a.players,reason:a.reason};
  }
  if(!Array.isArray(e.sessions)||e.sessions.length>12)return null;
  const sessions=[];
  for(const s of e.sessions){const c=cleanSession(s,now);if(!c)return null;sessions.push(c);}
  return {schema:SCHEMA,eventId:e.eventId,seq:e.seq,zone:e.zone,thresholds:{formAt:e.thresholds.formAt,floor:e.thresholds.floor},
    lair:{present:lair.present,complete:lair.complete,unassigned:lair.unassigned,ambiguity,...(ts(lair.observedAt,now)!==null?{observedAt:lair.observedAt}:{})},sessions};
}

/** A `raid_session_ended` event -> the stored payload, or null. */
export function validateRaidSessionEnded(e,now=Date.now()){
  if(!e||e.type!=='raid_session_ended'||e.schema!==SCHEMA||!(e.zone in ZONE_HEAD)||e.role!==RT_ROLE||e.account!==RT_ACCOUNT)return null;
  if(!str(e.eventId,160))return null;
  const session=cleanSession(e.session,now);
  if(!session||session.status!=='ended')return null;
  const duration=Date.parse(session.endedAt)-Date.parse(session.formedAt);
  if(e.durationMs!==duration)return null; // the stated duration must match the boundaries exactly
  return {schema:SCHEMA,eventId:e.eventId,zone:e.zone,durationMs:duration,session};
}

const parse=r=>{try{return {...r,payload:JSON.parse(r.payload_json)};}catch{return {...r,payload:null};}};

/** The newest valid snapshot per zone from stored rows (any order). Rows of other shapes are ignored. */
export function latestSnapshots(rows,now=Date.now()){
  const out={};
  for(const row of rows.map(parse)){
    const p=row.payload;
    if(!p||p.schema!==SCHEMA||!(p.zone in ZONE_HEAD)||!Array.isArray(p.sessions)||typeof p.seq!=='number')continue;
    const prev=out[p.zone];
    if(!prev||p.seq>prev.payload.seq)out[p.zone]={observedAt:row.observed_at,payload:p};
  }
  return out;
}

/**
 * Compact retained snapshots into actual observed lifecycle transitions. Historical heartbeats
 * are not transitions: an old resume without resumedAt is anchored to its first observed return.
 * The original rows remain intact. Used by the production audit and its optional durable backfill.
 */
export function snapshotHistoryRevisions(rows,zone,now=Date.now()){
  const sorted=rows.map(parse).filter(r=>r.payload?.schema===SCHEMA&&r.payload.zone===zone&&Array.isArray(r.payload.sessions)&&Number.isFinite(r.payload.seq))
    .sort((a,b)=>a.payload.seq-b.payload.seq||Date.parse(a.observed_at)-Date.parse(b.observed_at));
  const state=new Map(),out=new Map();
  for(const row of sorted){
    for(const raw of row.payload.sessions){
      const s=cleanSession(raw,now);
      if(!s)continue;
      const key=JSON.stringify([s.key,s.formedAt]),old=state.get(key);
      const kind=s.status==='ended'?'end':'resume';
      if(kind==='resume'&&!s.resumed&&old?.kind!=='end'){
        if(old?.kind!=='resume')state.set(key,{kind:'active'});
        continue;
      }
      // A fresh active sighting after an observed end is a retraction even if a legacy
      // publisher omitted the resumed flag. Without a prior end, require that flag.
      if(kind==='resume'&&!s.resumed&&old?.kind==='resume')continue;
      let observed=kind==='end'?(s.confirmedAt||row.observed_at):(s.resumedAt||row.observed_at);
      if(!Number.isFinite(Date.parse(observed)))continue;
      const boundary=kind==='end'?s.endedAt:(s.resumedAt||old?.endBoundary||'first');
      const identity=JSON.stringify([key,kind,boundary]);
      const prior=out.get(identity);
      if(prior){const exact=kind==='end'?s.confirmedAt:s.resumedAt;const prev=JSON.parse(prior.payload_json).session;
        const wasExact=kind==='end'?prev.confirmedAt:prev.resumedAt;
        if(!exact||wasExact)observed=prior.observed_at;
      }
      const earlier=prior?JSON.parse(prior.payload_json).session:null;
      const session=kind==='resume'?{...s,resumed:true,...(!s.resumedAt&&earlier?.resumedAt?{resumedAt:earlier.resumedAt}:{})}:{...s,...(!s.confirmedAt&&earlier?.confirmedAt?{confirmedAt:earlier.confirmedAt}:{})};
      const eventId=['history-v1',zone,encodeURIComponent(s.key),encodeURIComponent(s.formedAt),kind,encodeURIComponent(boundary)].join('|');
      const payload={schema:SCHEMA,zone,eventId,session,historyBackfill:true,...(kind==='end'?{durationMs:Date.parse(s.endedAt)-Date.parse(s.formedAt)}:{})};
      // Keep the latest classification but the first observed confirmation.
      out.set(identity,{type:'raid_session_revision',realm:row.realm,account:RT_ACCOUNT,role:RT_ROLE,observed_at:observed,payload_json:JSON.stringify(payload)});
      state.set(key,{kind,endBoundary:kind==='end'?s.endedAt:old?.endBoundary});
    }
  }
  return [...out.values()];
}

/** Ended-session events for a zone, one per session key (a resumed raid's latest end wins). */
export function endedEvents(rows,zone,snapshot=null,revisions=[]){
  const byKey=new Map();
  // Legacy snapshots repeat the same completed raid at every heartbeat but have no confirmedAt.
  // Use the earliest retained report of that exact departure, not its most recent heartbeat.
  const firstEnd=new Map();
  const identity=s=>JSON.stringify([s.key,s.formedAt,s.endedAt]);
  const note=(s,observed)=>{
    if(s?.status!=='ended'||!s.key)return;
    const explicit=Boolean(s.confirmedAt),at=s.confirmedAt||observed,ms=Date.parse(at);
    if(!Number.isFinite(ms)||ms<Date.parse(s.endedAt))return;
    const key=identity(s),prev=firstEnd.get(key);
    if(!prev||(explicit&&!prev.explicit)||(explicit===prev.explicit&&ms<prev.ms))firstEnd.set(key,{at,ms,explicit});
  };
  for(const row of [...rows,...revisions].map(parse))if(row.payload?.zone===zone)note(row.payload.session,row.observed_at);
  for(const s of snapshot?.payload.sessions||[])note(s,snapshot.observedAt);
  const stamp=(s,observed)=>s.status==='ended'?(s.confirmedAt||firstEnd.get(identity(s))?.at||observed||s.endedAt):(s.resumedAt||observed||s.lastConfirmedAt);
  const cutoff=snapshot?Date.parse(snapshot.observedAt):Infinity;
  const apply=(p,observed,priority)=>{
    const s=p?.session;
    if(p?.schema!==SCHEMA||p.zone!==zone||!s||!str(s.key,48))return;
    const at=stamp(s,observed),time=Date.parse(at);
    if(!Number.isFinite(time))return;
    if(s.status==='ended'){
      const durationMs=Date.parse(s.endedAt)-Date.parse(s.formedAt);
      if(!Number.isFinite(durationMs)||durationMs<0||!END_REASON.has(s.endReason)||!CLEAR_SOURCE.has(s.clearSource))return;
      if((s.endReason==='kill_confirmed')!==(s.clearSource==='chronicle_kill'))return;
      if(p.durationMs!==undefined&&p.durationMs!==durationMs)return;
      p={...p,durationMs,confirmedAt:at};
    }
    const prev=byKey.get(s.key);
    if(!prev||time>prev.time||(time===prev.time&&(priority>prev.priority||(priority===prev.priority&&Date.parse(observed)>=(prev.observed??0)))))byKey.set(s.key,{p,time,priority,observed:Date.parse(observed)});
  };
  // Standalone events are historical only. A completion newer than the last atomic snapshot
  // must wait for that snapshot; it cannot advance Last Raid Finished on its own.
  for(const row of rows.map(parse)){
    const p=row.payload,s=p?.session;
    if(s?.status==='ended'&&Date.parse(stamp(s,row.observed_at))<=cutoff)apply(p,row.observed_at,1);
  }
  // Snapshot-derived revisions persist past the short snapshot retention. Compare actual
  // transition times: an earlier resume cannot erase a later end, and vice versa.
  for(const row of revisions.map(parse)){
    const p=row.payload,s=p?.session;
    if(s&&Date.parse(stamp(s,row.observed_at))<=cutoff)apply(p,row.observed_at,2);
  }
  // The current snapshot is decisive for every session explicitly included in it.
  for(const s of snapshot?.payload.sessions||[]){
    if(s.status!=='ended'){byKey.delete(s.key);continue;}
    const previous=byKey.get(s.key)?.p;
    const confirmedAt=s.confirmedAt||firstEnd.get(identity(s))?.at||(previous?.session.endedAt===s.endedAt?previous.confirmedAt:null)||snapshot.observedAt;
    const durationMs=Date.parse(s.endedAt)-Date.parse(s.formedAt);
    const exact=Boolean(s.confirmedAt||firstEnd.get(identity(s))?.explicit);
    byKey.set(s.key,{p:{session:exact?{...s,confirmedAt}:s,confirmedAt,durationMs},time:Date.parse(confirmedAt),priority:3});
  }
  return [...byKey.values()].map(x=>x.p).filter(p=>p.session.status==='ended'&&['kill_confirmed','departed'].includes(p.session.endReason)).sort((a,b)=>Date.parse(b.confirmedAt)-Date.parse(a.confirmedAt));
}

/**
 * Training data: only sessions the tracker marked trusted (complete evidence, no ambiguity, high-confidence
 * identity) that ended by a proven kill or a sustained roster departure. Disbanded, interrupted, tentative or
 * ambiguous sessions never train an estimate.
 */
export function trainingDurations(ended){
  return ended.filter(p=>p.session.trusted===true&&(p.session.endReason==='kill_confirmed'||p.session.endReason==='departed')).map(p=>({durationMs:p.durationMs}));
}
export function learnAuthoritative(ended,raid){return learnDurations(trainingDurations(ended),raid);}

/** Wire form of a live session for the website. `elapsedMs` is as of `now` and never negative. */
function liveView(s,{now,fresh,learned,raid}){
  const startedAt=Date.parse(s.formedAt);
  const elapsedMs=Math.max(0,now-startedAt);
  let estimate;
  if(s.status==='leaving')estimate={status:'leaving',confirmed:false,samples:learned?.samples??0};
  else if(!fresh)estimate={status:'stale',confirmed:false,samples:learned?.samples??0};
  else estimate=estimateClear({active:true,startedAt,now,learned});
  return {id:s.id,key:s.key,status:s.status,confidence:s.confidence,
    // Roster-cohort inference: /who has no instance id, so identity is never "verified".
    identity:s.confidence==='confirmed'?'confirmed':'inferred',
    startedAt:s.formedAt,elapsedMs,lastConfirmedAt:s.lastConfirmedAt,players:s.players,peak:s.peak,
    continuity:s.continuity,guild:s.guild,resumed:s.resumed,estimate,
    source:'bufftracker'};
}

/**
 * The authoritative block for one lair, or null if the tracker has never reported for it.
 * Missing or late telemetry degrades to `stale`, then `expired`; it never turns into "no raid" or "cleared".
 */
export function buildAuthoritative({snapshot,endedRows,learned,raid,now}){
  if(!snapshot)return null;
  const observedMs=Date.parse(snapshot.observedAt);
  const ageMs=Math.max(0,now-observedMs);
  const fresh=ageMs<=FRESH_MS,expired=ageMs>EXPIRE_MS;
  const p=snapshot.payload;
  const live=expired?[]:p.sessions.filter(s=>s.status!=='ended').map(s=>liveView(s,{now,fresh,learned,raid}));
  const liveKeys=new Set(p.sessions.filter(s=>s.status!=='ended').map(s=>s.key));
  const lastEnded=endedRows.find(e=>!liveKeys.has(e.session.key)&&['kill_confirmed','departed'].includes(e.session.endReason))||null;
  return {
    source:'bufftracker',schema:SCHEMA,observedAt:snapshot.observedAt,ageMs,fresh,stale:!fresh,expired,
    thresholds:p.thresholds,
    lair:{present:p.lair.present,complete:p.lair.complete,unassigned:p.lair.unassigned,ambiguity:p.lair.ambiguity,observedAt:p.lair.observedAt||snapshot.observedAt},
    sessions:live,
    lastFinished:lastEnded?{at:lastEnded.confirmedAt||lastEnded.session.confirmedAt||lastEnded.session.endedAt,departedAt:lastEnded.session.endedAt,id:lastEnded.session.id,key:lastEnded.session.key,durationMs:lastEnded.durationMs,
      endReason:lastEnded.session.endReason,clearSource:lastEnded.session.clearSource,
      killConfirmed:lastEnded.session.clearSource==='chronicle_kill',trusted:lastEnded.session.trusted}:null,
  };
}

/**
 * The head-level estimated clear from the authoritative block: the oldest high-confidence live session
 * drives it. Learned from authoritative sessions only (so it is LEARNING until enough trusted raids exist).
 */
export function authoritativeClear(auth,learned,now){
  const base={confirmed:false,basis:'median of past tracked raid sessions',source:'authoritative',samples:learned?.samples??0,minSamples:5,confidence:learned?.confidence??'none'};
  if(!auth)return null;
  if(auth.expired)return {...base,status:'stale'};
  const live=auth.sessions.filter(s=>s.status!=='ended');
  if(!live.length)return auth.fresh?{...base,status:'idle'}:{...base,status:'stale'};
  const pick=[...live].sort((a,b)=>(a.confidence==='tentative')-(b.confidence==='tentative')||Date.parse(a.startedAt)-Date.parse(b.startedAt))[0];
  const e=pick.estimate;
  return {...base,...e,sessionId:pick.id,sessionKey:pick.key,source:'authoritative',samples:learned?.samples??0};
}
