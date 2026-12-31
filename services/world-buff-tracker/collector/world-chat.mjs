import {randomUUID} from "node:crypto";
// Independent best-effort public feed: no disk/console chat archive, no pressure on raid telemetry.
export function decodeWorldPacket(channel,sender,text,raw){
  try{
    if(typeof channel!=="string"||channel.toLowerCase()!=="world"||typeof sender!=="bigint"||sender<=0n||
       !Buffer.isBuffer(raw)||raw.length<23||raw[0]!==0x0e||raw.readUInt32LE(1)===0xffffffff)return null;
    const end=raw.indexOf(0,5);if(end<0||raw.toString("utf8",5,end).toLowerCase()!=="world")return null;
    const offset=end+1+4;
    if(raw.readBigUInt64LE(offset)!==sender)return null;
    const len=raw.readUInt32LE(offset+8),start=offset+12,tag=start+len;
    if(len<2||tag!==raw.length-1||raw[tag-1]!==0||raw.toString("utf8",start,tag-1)!==text)return null;
    // Vanilla chat tags are enum values: 1 = AFK, 2 = DND, 3 = GM.
    return {gm:raw[tag]===3,text:text.trim(),channel:"world",chatType:raw[0]};
  }catch{return null;}
}
const BATCH_SIZE = 20;
const MAX_QUEUE = 250;
const MAX_QUEUE_AGE = 100_000;
const HEALTH_INTERVAL = 30_000;

export function createWorldChat({account,config,log,getWorld,fetcher=fetch,now=Date.now}){
  let queue=[],active=false,busy=false,joined=false,joinAt=0,joinDelay=15_000,joinAttempts=0;
  let lookupCount=0,lastWarn=-Infinity,retryAt=0,backoff=5000,lastSuccessfulUpload=-Infinity;
  let lastPacketAt=null,uploadFailed=false,healthDirty=true,drops=0;
  const ingestUrl=new URL("/api/world-chat/ingest",config.pushUrl);
  function setJoined(value){
    if(joined===value)return;
    joined=value;
    healthDirty=true;
    log.info(value?"World Chat channel membership confirmed":"World Chat channel membership lost");
    if(value){joinDelay=15_000;joinAttempts=0;}
  }
  function join(){
    if(joined||now()<joinAt)return;
    joinAttempts++;
    if(joinAttempts===2){healthDirty=true;log.warn("World Chat channel join has not been confirmed");}
    joinAt=now()+joinDelay;
    joinDelay=Math.min(joinDelay*2,120_000);
    try{getWorld().joinChannel("world");}
    catch{log.warn("World Chat channel join request failed");}
  }
  const names=new Map(),pending=new Map(),guildCache=new Map(),guildRequests=new Map(),guildOut=new Map();
  let guildBusy=false,lastLookup=0;
  function queueGuild(guid,name){
    if(!name||name==="Unknown player")return;
    if(now()-(guildCache.get(guid)??0)<30*60*1000||guildRequests.has(guid))return;
    if(guildRequests.size>=500)guildRequests.delete(guildRequests.keys().next().value);
    guildRequests.set(guid,name);
  }
  function observeWho(players){
    if(!active||!Array.isArray(players))return;
    const byName=new Map(players.filter(p=>typeof p.name==="string"&&typeof p.guild==="string").map(p=>[p.name.toLowerCase(),p]));
    for(const [guid,name] of guildRequests){
      if(!byName.has(name.toLowerCase()))continue;
      const time=now(),profile=byName.get(name.toLowerCase()),guild=profile.guild.slice(0,100);
      if(guildCache.size>=3000)guildCache.delete(guildCache.keys().next().value);
      guildCache.set(guid,time);guildRequests.delete(guid);
      if(guildOut.size>=250)guildOut.delete(guildOut.keys().next().value);
      guildOut.set(guid,{authorKey:guid.toString(),guild,time,level:profile.level,classId:profile.classId});
    }
  }
  async function guildTick(){
    const world=getWorld(),time=now();
    if(!active||!joined||guildBusy||!world?.isReady||typeof world.whoOnce!=="function"||time-lastLookup<55000||!guildRequests.size)return;
    const [guid,name]=guildRequests.entries().next().value;
    guildBusy=true;lastLookup=time;
    try{
      const result=await world.whoOnce({playerName:name},5000);
      const match=result?.players?.find(p=>typeof p.name==="string"&&p.name.toLowerCase()===name.toLowerCase());
      if(match)observeWho([match]);
    }catch{}
    finally{
      // No result is not proof of being guildless. Rotate unanswered requests to avoid starvation.
      if(active&&guildRequests.has(guid)){guildRequests.delete(guid);guildRequests.set(guid,name);}
      guildBusy=false;
    }
  }
  async function nameFor(guid){
    if(names.has(guid))return names.get(guid);
    if(pending.has(guid))return pending.get(guid);
    const world=getWorld();
    if(!world||typeof world.resolveName!=="function"||lookupCount>=4)return "Unknown player";
    lookupCount++;
    const p=Promise.resolve().then(()=>world.resolveName(guid,3000)).then(n=>{
      const name=typeof n==="string"&&n.trim()?n.slice(0,80):"Unknown player";
      if(name!=="Unknown player"){if(names.size>=3000)names.delete(names.keys().next().value);names.set(guid,name);}
      return name;
    }).catch(()=>"Unknown player").finally(()=>{lookupCount--;pending.delete(guid);});
    pending.set(guid,p);return p;
  }
  async function flush(remaining=3){
    if(!active||busy)return;
    join();
    const time=now();
    const previousLength=queue.length;
    queue=queue.filter(line=>line.time>=time-MAX_QUEUE_AGE);
    drops+=previousLength-queue.length;
    for(const [key,item] of guildOut)if(item.time<time-MAX_QUEUE_AGE)guildOut.delete(key);

    // After a failed upload, send health independently of the data batch.
    const sendData=time>=retryAt&&!(uploadFailed&&healthDirty);
    const messages=sendData?queue.splice(0,BATCH_SIZE):[];
    const guilds=sendData?[...guildOut.entries()].slice(0,10):[];
    if(!messages.length&&!guilds.length&&!healthDirty&&time-lastSuccessfulUpload<HEALTH_INTERVAL)return;
    for(const [key] of guilds)guildOut.delete(key);
    busy=true;
    healthDirty=false;
    const hasData=messages.length>0||guilds.length>0;
    const report={channelJoined:joined,joinFailed:joinAttempts>1,lastPacketAt,uploadFailed:uploadFailed&&!messages.length};
    let failure=null,retryable=true;
    try{
      const response=await fetcher(ingestUrl,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+config.pushToken},
        body:JSON.stringify({realm:account.realmName,account:account.account,channel:"world",messages,guilds:guilds.map(([,item])=>item),health:report}),
        signal:AbortSignal.timeout(7000)});
      if(response.ok){
        lastSuccessfulUpload=now();
        if(hasData){
          retryAt=0;
          backoff=5000;
        }
        if(messages.length){
          if(uploadFailed)log.info("World Chat message upload recovered");
          uploadFailed=false;
        }
      }else{
        failure="HTTP "+response.status;
        retryable=response.status!==400&&response.status!==413;
      }
    }catch{failure="request failed";}
    finally{busy=false;}
    if(!active)return;
    if(failure){
      if(messages.length)uploadFailed=true;
      // A failed health-only report must back off as well.
      if(!hasData)lastSuccessfulUpload=time;
      else healthDirty=true;
      retryAt=now()+backoff;
      backoff=Math.min(backoff*2,60_000);
      if(hasData&&retryable){
        const queued=[...messages,...queue];
        drops+=Math.max(0,queued.length-MAX_QUEUE);
        queue=queued.slice(0,MAX_QUEUE);
        for(const [key,item] of guilds)if(!guildOut.has(key))guildOut.set(key,item);
      }else drops+=messages.length;
    }
    if((failure||drops)&&time-lastWarn>=60_000){
      log.warn("World Chat: "+[failure,drops?drops+" queued messages dropped":null].filter(Boolean).join(", "));
      drops=0;
      lastWarn=time;
    }
    // Drain bursts without growing the live queue; the backend batch limit stays 20.
    if(!failure&&remaining>1&&queue.length>=BATCH_SIZE)await flush(remaining-1);
  }
  return {
    start(){
      active=true;
      join();
    },
    flush,guildTick,observeWho,
    sizes:()=>({chat_queue:queue.length,chat_names:names.size,chat_name_lookups:pending.size,guild_cache:guildCache.size,guild_requests:guildRequests.size,guild_outbox:guildOut.size}),
    notice(channel,kind){
      if(!active||channel.toLowerCase()!=="world")return;
      if(kind==="joined")setJoined(true);
      if(kind==="left"){
        setJoined(false);
        joinAt=Math.max(joinAt,now()+15_000);
      }
    },
    receive(channel,guid,text,raw){
      if(!active)return;
      const packet=decodeWorldPacket(channel,guid,text,raw);
      if(!packet||!packet.text||packet.text.length>1200)return;
      setJoined(true);
      if(lastPacketAt===null)log.info("World Chat first verified public channel packet received");
      const time=now(),id=randomUUID();
      lastPacketAt=time;
      void nameFor(guid).then(author=>{
        if(!active)return;
        queueGuild(guid,author);
        queue.push({id,time,authorKey:guid.toString(),author,message:packet.text,gm:packet.gm,channel:packet.channel,chatType:packet.chatType});
        if(queue.length>MAX_QUEUE){queue.shift();drops++;}
      });
    },
    stop(){active=false;queue=[];guildRequests.clear();guildOut.clear();}
  };
}
