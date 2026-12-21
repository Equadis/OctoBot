/** Watches one consenting character on this collector's friend list and reports changes to OctoMetrics. */
const CONFIRM_MS=5*60_000;
const RESULT={online:2,offline:3,removed:5,addedOnline:6,addedOffline:7,already:8};

export function createPegTracker({character,account,url,token,log,fetchImpl=fetch,now=Date.now}){
 let world=null,guid=null,sent=null,sentAt=0,flushing=false,answered=null;
 const queue=[];
 async function flush(){
  if(flushing)return;
  flushing=true;
  try{
   while(queue.length){
    const response=await fetchImpl(url,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(queue[0]),signal:AbortSignal.timeout(15000)});
    // A rejected observation will never succeed; anything else is retried on the next poll.
    if(!response.ok&&response.status!==400)throw Error("HTTP "+response.status);
    queue.shift();
   }
  }catch(error){log.warn("PegTracker: report failed, will retry: "+String(error).slice(0,120));}
  finally{flushing=false;}
 }
 function record(online,info={}){
  const area=online?info.areaId??null:null;
  // An online push without a zone says nothing new; the next list poll carries it.
  if(online&&area===null)return;
  const key=online+":"+area;
  if(key===sent&&now()-sentAt<CONFIRM_MS)return;
  if(key!==sent)log.info("PegTracker: "+character+(online?" online, zone "+area:" offline"));
  sent=key;sentAt=now();
  queue.push({character,account,at:new Date(sentAt).toISOString(),online,area,level:info.level??null,classId:info.classId??null});
  if(queue.length>500)queue.shift();
  void flush();
 }
 return {
  connected(client){world=client;guid=null;world.addFriend(character);},
  disconnected(){world=null;},
  poll(){
   if(!world?.isReady)return;
   if(guid===null)world.addFriend(character);else world.requestFriendList();
   void flush();
  },
  status(status){
   const {result}=status;
   // Until the name resolves, say once what the server answers: 4 not found, 10 other faction.
   if(guid===null&&result!==answered){answered=result;log.info("PegTracker: "+character+" add answered "+result);}
   // These only follow our own add of the one name we track, or name its guid.
   if(result===RESULT.addedOnline||result===RESULT.addedOffline||result===RESULT.already){
    guid=status.guid;
    if(result===RESULT.addedOffline)record(false);
    else if(result===RESULT.addedOnline)record(true,status);
    else world?.requestFriendList();
    return;
   }
   if(status.guid!==guid)return;
   if(result===RESULT.online)record(true,status);
   else if(result===RESULT.offline)record(false);
   else if(result===RESULT.removed)guid=null;
  },
  list({friends}){
   if(guid===null)return;
   const friend=friends.find(f=>f.guid===guid);
   if(!friend){guid=null;return;}
   record(friend.online,friend);
  },
 };
}
