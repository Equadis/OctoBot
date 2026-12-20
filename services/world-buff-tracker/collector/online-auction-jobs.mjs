// Per-process coordinator; a successful daily traversal leaves the game session open.
const HOUR=3600000,DURATION=59*60000;
export function createOnlineAuctionJobs({now=Date.now,manualSlot=null,readSummary,reportFailure,onSuccess=()=>{},onError=()=>{}}){
 let state=null;
 function take({retry}){
  const time=now(),slot=Math.floor(time/HOUR)*HOUR;
  const mode=new Date(slot).getUTCHours()===21?"daily":slot===manualSlot?"manual":null;
  if(!mode||time>=slot+DURATION)return null;
  if(!state||state.slot!==slot){
   const current={slot,mode,attempts:0,ready:false,done:false,active:false};state=current;
   Promise.resolve().then(readSummary).then(data=>{
    if(Date.parse(data?.completed_at??"")>=slot||Date.parse(data?.last_failed_at??"")>=slot&&data?.recent_scan_failed)current.done=true;
   }).catch(onError).finally(()=>{current.ready=true;});
   return null;
  }
  if(!state.ready||state.done||state.active)return null;
  const current=state;
  current.attempts++;current.active=true;
  return {slot,mode,onResult(result){
   if(state!==current||!current.active||current.done)return;
   current.active=false;
   if(result.ok){current.done=true;onSuccess();return;}
   const reason=result.reason??"Scan incomplete";
   if(current.attempts<3&&now()+30000<slot+DURATION){retry(reason);return;}
   current.done=true;
   Promise.resolve().then(()=>reportFailure({slot,mode},reason,current.attempts)).catch(onError);
  }};
 }
 return {take};
}
