/** PegTracker: location history of two characters who agreed to be tracked, as reported by the PvP collectors' friend lists. */
const TRACKED={Orkpegger:{account:"PBPVPAHH",faction:"horde"},Elfpegger:{account:"OBPVPSW",faction:"alliance"}};
/** The collectors confirm an unchanged state every 5 minutes; a longer silence means nobody was watching. */
const GAP_MS=11*60_000;
const ROW_LIMIT=2000;
const uint=v=>v===null||(Number.isInteger(v)&&v>=0&&v<=0xffffffff);

async function observe(request,env,reply){
 if(!env.METRICS_PUSH_TOKEN||request.headers.get("authorization")!=="Bearer "+env.METRICS_PUSH_TOKEN)return reply({error:"unauthorised"},401);
 let e;try{e=await request.json();}catch{return reply({error:"invalid JSON"},400);}
 const tracked=Object.hasOwn(TRACKED,e?.character)?TRACKED[e.character]:null;
 const at=Date.parse(e?.at);
 if(!tracked||e.account!==tracked.account||typeof e.online!=="boolean"||!uint(e.area)||!uint(e.level)||!uint(e.classId)||!(Math.abs(Date.now()-at)<3600_000))
  return reply({error:"invalid observation"},400);
 const time=new Date(at).toISOString(),name=e.character,online=e.online?1:0,area=e.online?e.area:null;
 const old=await env.DB.prepare("SELECT * FROM peg_state WHERE character=?").bind(name).first();
 if(old&&at<=Date.parse(old.checked_at))return reply({ok:true,ignored:true});
 const gap=Boolean(old)&&at-Date.parse(old.checked_at)>GAP_MS;
 const changed=!old||gap||old.online!==online||old.area!==area;
 const writes=[];
 if(changed){
  // After a gap the old interval ends when it was last confirmed, so unobserved time is never counted.
  if(old)writes.push(env.DB.prepare("UPDATE peg_history SET ended_at=? WHERE character=? AND ended_at IS NULL").bind(gap?old.checked_at:time,name));
  writes.push(env.DB.prepare("INSERT OR IGNORE INTO peg_history(character,started_at,online,area,after_gap) VALUES (?,?,?,?,?)").bind(name,time,online,area,old&&gap?1:0));
 }
 const lastOnline=online?time:old?.online?(gap?old.checked_at:time):old?.last_online_at??null;
 writes.push(env.DB.prepare("INSERT OR REPLACE INTO peg_state(character,online,area,level,class_id,since,checked_at,last_online_at) VALUES (?,?,?,?,?,?,?,?)")
  .bind(name,online,area,e.level??old?.level??null,e.classId??old?.class_id??null,changed?time:old.since,time,lastOnline));
 await env.DB.batch(writes);
 return reply({ok:true,changed},202);
}

async function state(env){
 const {results}=await env.DB.prepare("SELECT * FROM peg_state").all();
 return Object.entries(TRACKED).map(([name,{faction}])=>{
  const row=results.find(r=>r.character===name);
  if(!row)return {name,faction,online:null};
  const stale=Date.now()-Date.parse(row.checked_at)>GAP_MS;
  return {name,faction,online:Boolean(row.online),area:row.area,level:row.level,classId:row.class_id,since:row.since,checkedAt:row.checked_at,
   lastSeenAt:row.online?row.checked_at:row.last_online_at,stale};
 });
}

async function history(url,env,reply){
 const character=url.searchParams.get("character");
 if(character&&!Object.hasOwn(TRACKED,character))return reply({error:"unknown character"},400);
 const bound=(key,fallback)=>{const raw=url.searchParams.get(key);if(!raw)return fallback;const t=Date.parse(raw);return Number.isFinite(t)?new Date(t).toISOString():null;};
 const from=bound("from","0000"),to=bound("to","9999");
 if(!from||!to)return reply({error:"invalid date"},400);
 const {results}=await env.DB.prepare("SELECT character,started_at,ended_at,online,area,after_gap FROM peg_history WHERE (?1 IS NULL OR character=?1) AND started_at<=?3 AND (ended_at IS NULL OR ended_at>=?2) ORDER BY started_at DESC LIMIT "+(ROW_LIMIT+1))
  .bind(character||null,from,to).all();
 return reply({history:results.slice(0,ROW_LIMIT).map(r=>({character:r.character,from:r.started_at,to:r.ended_at,online:Boolean(r.online),area:r.area,afterGap:Boolean(r.after_gap)})),truncated:results.length>ROW_LIMIT});
}

export async function pegRoute(request,url,env,reply){
 if(!url.pathname.startsWith("/api/peg/"))return null;
 if(request.method==="POST"&&url.pathname==="/api/peg/observe")return observe(request,env,reply);
 if(request.method==="GET"&&url.pathname==="/api/peg/state")return reply({generatedAt:new Date().toISOString(),characters:await state(env)});
 if(request.method==="GET"&&url.pathname==="/api/peg/history")return history(url,env,reply);
 return reply({error:"not found"},404);
}
