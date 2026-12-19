// Pause or resume Auction House collection on the existing Worker. Changes settings only:
// no code upload, no database statements, every other binding is inherited unchanged.
import {pathToFileURL} from 'node:url';

export function switchBindings(bindings,collection){
 if(!['running','paused'].includes(collection))throw Error('Collection must be "running" or "paused"');
 const text=name=>bindings.find(binding=>binding.name===name&&binding.type==='plain_text')?.text;
 if(text('AUCTION_SNAPSHOT_MODE')!=='true')throw Error('Worker is not in snapshot mode');
 // Collection is PvE only. An absent allowlist means N'Zoth.
 if(collection==='running'&&(text('AUCTION_COLLECTION_REALMS')??"N'Zoth")!=="N'Zoth")throw Error('Refusing to resume: the collection allowlist is not PvE only');
 const next={AUCTION_COLLECTION_PAUSED:String(collection==='paused'),AUCTION_IMPORT_ENABLED:'false'};
 return [
  ...bindings.filter(binding=>!(binding.name in next)).map(binding=>({type:'inherit',name:binding.name})),
  ...Object.entries(next).map(([name,value])=>({type:'plain_text',name,text:value}))
 ];
}

async function main(){
 const {CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account,AUCTION_COLLECTION:collection}=process.env;
 if(!token||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('Cloudflare access is missing');
 const url='https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/scripts/octometrics/settings';
 const api=async options=>{
  const response=await fetch(url,{...options,headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(60000)});
  const data=await response.json();
  if(!response.ok||!data.success)throw Error('Cloudflare settings HTTP '+response.status+' '+(data.errors??[]).map(error=>error.code).join(','));
  return data.result;
 };
 const before=await api({});
 const form=new FormData();
 form.append('settings',new Blob([JSON.stringify({bindings:switchBindings(before.bindings,collection)})],{type:'application/json'}));
 await api({method:'PATCH',body:form});
 const after=await api({});
 const names=list=>[...new Set([...list.map(binding=>binding.name),'AUCTION_COLLECTION_PAUSED','AUCTION_IMPORT_ENABLED'])].sort().join();
 if(after.bindings.map(binding=>binding.name).sort().join()!==names(before.bindings))throw Error('Post-change binding check failed');
 console.log('Auction House collection is now '+collection+'.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
