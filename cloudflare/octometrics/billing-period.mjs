// The subscription renews monthly on the day of the month given by the anchor date, so a
// variable set once stays correct. Short months renew on their last day.
export function billingPeriodStart(anchor,now=new Date()){
 const day=Number(/^\d{4}-\d\d-(\d\d)$/.exec(anchor??'')?.[1]);
 if(!day||day>31||!Number.isFinite(Date.parse(anchor))||anchor>now.toISOString().slice(0,10)){
  throw new Error('Set AUCTION_BILLING_START to a past subscription renewal date (YYYY-MM-DD, UTC)');
 }
 const renewal=month=>{
  const year=now.getUTCFullYear(), last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return new Date(Date.UTC(year,month,Math.min(day,last)));
 };
 const current=renewal(now.getUTCMonth());
 return (current<=now?current:renewal(now.getUTCMonth()-1)).toISOString().slice(0,10);
}
