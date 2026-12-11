import {AsyncLocalStorage} from "node:async_hooks";
import {setTimeout as sleep} from "node:timers/promises";

const STABLE_MS=10*60_000;

/**
 * Runs several collectors in one process and keeps their failures apart.
 *
 * A collector already reconnects its own socket. The supervisor covers what is left: a collector
 * that returns, rejects, or throws from a timer or event. Async context says whose callback threw,
 * so only that collector is restarted. An error nobody owns means shared state may be wrong, and
 * the process exits for the platform to restart it.
 */
export function createSupervisor({run,keys,envFor,log=console,staggerMs=3000,restartMs=5000,stopTimeoutMs=10_000,now=Date.now,fatal}){
 const owner=new AsyncLocalStorage();
 const shutdown=new AbortController();
 const states=keys.map(key=>({key,ready:false,since:null,reconnects:0,restarts:0,lastError:null,stats:null,fail:null}));
 const pause=ms=>sleep(ms,undefined,{signal:shutdown.signal}).catch(()=>{});

 async function once(state){
  const controller=new AbortController();
  const stop=()=>controller.abort();
  shutdown.signal.addEventListener("abort",stop,{once:true});
  const crashed=new Promise((_,reject)=>{state.fail=reject;});
  const onStatus=status=>{
   if(status.stats)state.stats=status.stats;
   if(status.ready&&!state.ready){state.ready=true;state.since=now();}
   else if(status.ready===false&&state.ready){state.ready=false;state.since=now();state.reconnects++;state.lastError=status.reason??null;}
  };
  const running=owner.run(state,async()=>run({key:state.key,env:envFor(state.key),signal:controller.signal,onStatus}));
  try{
   await Promise.race([running,crashed]);
   if(!shutdown.signal.aborted)throw Error("collector stopped unexpectedly");
  }finally{
   controller.abort();
   shutdown.signal.removeEventListener("abort",stop);
   state.ready=false;
   // The old session must be gone before a new login for the same account.
   await Promise.race([running.catch(()=>{}),sleep(stopTimeoutMs,undefined,{ref:false})]);
  }
 }

 async function supervise(state,index){
  if(index)await pause(index*staggerMs);
  let delay=restartMs;
  while(!shutdown.signal.aborted){
   const started=now();
   try{await once(state);}
   catch(error){
    state.lastError=String(error?.message??error).slice(0,200);
    if(shutdown.signal.aborted)break;
    state.restarts++;
    if(now()-started>=STABLE_MS)delay=restartMs;
    log.error("FLEET "+state.key+" failed; restarting in "+Math.round(delay/1000)+"s: "+state.lastError);
    await pause(delay);
    delay=Math.min(delay*2,300_000);
   }
  }
 }

 /** Wire to uncaughtException and unhandledRejection. */
 function uncaught(error){
  const state=owner.getStore();
  if(state?.fail){state.fail(error instanceof Error?error:Error(String(error)));return;}
  fatal(error);
 }

 let finished=null;
 return {
  uncaught,
  start(){finished??=Promise.all(states.map(supervise));return finished;},
  async stop(){shutdown.abort();await finished;},
  health(){
   return states.map(({key,ready,since,reconnects,restarts,lastError,stats})=>{
    const publisher=stats?.()??{};
    return {key,ready,since:since?new Date(since).toISOString():null,reconnects,restarts,lastError,queued:publisher.queued??0,dropped:publisher.dropped??0};
   });
  },
 };
}
