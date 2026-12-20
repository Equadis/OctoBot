import {randomUUID} from "node:crypto";
const CHANNEL="1547542264929067038", USER="145988009324576768";
const TARGETS={OBPVPSW:["Alliance","Cazarez"],OBPVPAHH:["Horde","Stampi"]};
export function createCollectorDeathAlert({profile,token,log,fetcher=fetch,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const target=TARGETS[profile.key];
 let dead=false;
 async function send(content){
  if(!token){log.warn("Death alert not sent: AUCTION_DEATH_DISCORD_TOKEN is missing");return;}
  const nonce=randomUUID().replaceAll("-","").slice(0,24);
  for(let attempt=0;attempt<3;attempt++){
   try{
    const response=await fetcher("https://discord.com/api/v10/channels/"+CHANNEL+"/messages",{
     method:"POST",headers:{authorization:"Bot "+token,"content-type":"application/json"},
     body:JSON.stringify({content,nonce,enforce_nonce:true,allowed_mentions:{parse:[],users:[USER]}}),signal:AbortSignal.timeout(8000)});
    if(response.ok){log.info("Collector death alert sent");return;}
    if(response.status===429||response.status>=500){
     if(attempt<2){await wait(Math.min(30000,Math.max(2000,Number(response.headers.get("retry-after"))*1000||0)));continue;}
    }
    log.warn("Collector death alert Discord HTTP "+response.status);return;
   }catch{if(attempt<2){await wait(2000);continue;}log.warn("Collector death alert request failed");}
  }
 }
 return {health(value){
  if(!target||!Number.isInteger(value)||value<0)return;
  if(value>0){dead=false;return;}
  if(dead)return;
  dead=true;
  const content="<@"+USER+"> "+target[0]+" Auction House Collector has been slain. Please log in and revive next to Auctioneer "+target[1];
  log.warn(content);void send(content);
 }};
}
