import {PROFILES} from "./profiles.mjs";
// Identity and auction permission are never inherited from the shared service
// variables: each belongs to exactly one collector.
const PRIVATE=["COLLECTOR_PROFILE","RAILWAY_SERVICE_NAME","WOW_ACCOUNT","WOW_CHARACTER","WOW_REALM","AUCTION_COLLECTOR_ENABLED","AUCTION_RULES_APPROVED","AUCTIONEER_NAME"];

/** FLEET_PROFILES names the collectors this service owns. There is no default: an unlisted account is never logged in. */
export function fleetKeys(env){
 const keys=(env.FLEET_PROFILES??"").split(",").map(key=>key.trim().toUpperCase()).filter(Boolean);
 if(!keys.length)throw Error("FLEET_PROFILES is required, for example FLEET_PROFILES=OBPVEDMFA,OBPVEDMFH");
 const unknown=keys.filter(key=>!Object.hasOwn(PROFILES,key));
 if(unknown.length)throw Error("Unknown FLEET_PROFILES entry: "+unknown.join(", "));
 if(new Set(keys).size!==keys.length)throw Error("FLEET_PROFILES lists a collector twice");
 return keys;
}

/** Shared variables, then this collector's own `<KEY>__NAME` variables. */
export function collectorEnv(key,env){
 const result={};
 for(const [name,value] of Object.entries(env))if(!name.includes("__")&&!PRIVATE.includes(name))result[name]=value;
 result.AUCTION_COLLECTOR_ENABLED="false";
 const prefix=key+"__";
 for(const [name,value] of Object.entries(env))if(name.startsWith(prefix))result[name.slice(prefix.length)]=value;
 result.COLLECTOR_PROFILE=key;
 result.WOW_ACCOUNT=PROFILES[key].account;
 result.WOW_REALM=PROFILES[key].realmName;
 return result;
}
