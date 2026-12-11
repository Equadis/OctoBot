/** Peak extra memory of holding and packing one full auction scan, using the real N'Zoth listing count. */
import {gzipSync} from "node:zlib";
const base=process.memoryUsage.rss();
let peak=base;const note=()=>{peak=Math.max(peak,process.memoryUsage.rss());};
const listings=new Map();
for(let i=0;i<42_328;i++)listings.set(1e6+i,{auction_id:1e6+i,item_id:1000+i%6424,variant:"0:0",quantity:1+i%20,start_bid:1000+i,current_bid:0,min_next_bid:1000+i,buyout:2000+i,time_left_ms:3_600_000,owner_guid:String(10_000+i%1762)});
note();
const json=JSON.stringify({items:[...listings.values()]});note();
const packed=gzipSync(json);note();
console.log("BENCH "+JSON.stringify({scanRows:listings.size,jsonMb:+(json.length/1048576).toFixed(1),gzipMb:+(packed.length/1048576).toFixed(2),peakExtraMb:+((peak-base)/1048576).toFixed(1)}));
