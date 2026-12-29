import {readFlightFinancials,refundBalance,type FlightFinancials} from "./refund-financials";
import {round,minor,type Money} from "../pricing/money";
export type Destination="original_payment"|"agency_deposit"|"voucher"|"bsp_settlement"|"manual"|"unknown";
export type Quote={paid:Money;refund:Money;penalty:Money|null;eligibility:"full"|"partial"|"none";confidence:"confirmed"|"estimated";destination:Destination;expiresAt:number;estimated:true;financials?:FlightFinancials};
export type CancellationDetails={requestedAt:string|null;confirmedAt:string|null;checkedAt:string|null;quote:Quote|null;final:{refund:Money|null;penalty:Money|null;destination:Destination}|null;refundIssuedAt:string|null;attention:string|null;refundRevision?:number;financials?:FlightFinancials};
export const destination=(v:unknown):Destination=>["original_payment","agency_deposit","voucher","bsp_settlement","manual"].includes(String(v))?v as Destination:"unknown";
export function validMoney(amount:unknown,currency:unknown,paid:Money):Money|null{
 if(typeof amount!=="number"||!Number.isFinite(amount)||amount<0||currency!==paid.currency||minor(amount,paid.currency)>minor(paid.amount,paid.currency))return null;
 return {amount:round(amount,paid.currency),currency:paid.currency};
}
export function makeQuote(paid:Money,refund:Money,penalty:Money|null,confidence:Quote["confidence"],dest:Destination,expiresAt:number):Quote{
 return {paid,refund,penalty,eligibility:refund.amount===0?"none":minor(refund.amount,paid.currency)===minor(paid.amount,paid.currency)?"full":"partial",confidence,destination:dest,expiresAt,estimated:true};
}
export function flightQuote(items:unknown,paid:Money,now=Date.now(),financials?:FlightFinancials):Quote|null{
 if(!Array.isArray(items)||items.length!==1)return null;
 const x=items[0];if(!x||!["confirmed","estimated"].includes(x.confidence))return null;
 const expiresAt=Math.min(Date.parse(x.expiresAt),now+300000);
 if(!Number.isFinite(expiresAt)||expiresAt<=now)return null;
 const refund=validMoney(x.refund?.display?.amount,x.refund?.display?.currency,paid);
 if(!refund||refund.amount>0&&x.isRefundable===false&&x.isVoidable===false)return null;
 const penalty=x.penalty?.display==null?null:validMoney(x.penalty.display.amount,x.penalty.display.currency,paid);
 if(x.penalty?.display!=null&&!penalty||refund.amount===paid.amount&&penalty&&penalty.amount>0)return null;
 const balance=refundBalance(paid,refund,penalty,financials);
 // Display the two quoted figures independently. Never derive fees from their difference.
 if(refund.amount>balance.basis.amount)return null;
 const result=makeQuote(paid,refund,penalty,x.confidence,destination(x.destination),expiresAt);
 return {...result,eligibility:refund.amount===0?"none":minor(refund.amount,paid.currency)===minor(balance.basis.amount,paid.currency)&&!balance.inconsistent?"full":"partial",...(financials?{financials}:{})};
}
export function sameQuote(a:Quote,b:Quote){const key=(q:Quote)=>[q.paid.amount,q.paid.currency,q.refund.amount,q.refund.currency,q.penalty?.amount??null,q.penalty?.currency??null,q.eligibility,q.confidence,q.destination,...(["captured","baggage","total"] as const).flatMap(k=>[q.financials?.[k]?.amount??null,q.financials?.[k]?.currency??null])];return JSON.stringify(key(a))===JSON.stringify(key(b))}
export function hotelRefund(price:number,currency:string,p:any[],now=Date.now()):number|null{
 if(!p.length)return null;
 if(p.some(x=>x.tag==="NRFN"&&Array.isArray(x.rules)&&!x.rules.length))return p.every(x=>x.tag==="NRFN"&&Array.isArray(x.rules)&&!x.rules.length)?0:null;
 let penalty=0;
 for(const x of p){
  if(!["RFN","NRFN"].includes(x.tag)||!Array.isArray(x.rules)||!x.rules.length)return null;
  // Do not interpret percentages or local hotel times as fixed UTC charges.
  if(x.rules.some((r:any)=>r.type&&r.type!=="amount"||r.timezone&&!["UTC","GMT"].includes(r.timezone)&&!/(Z|[+-]\d\d:\d\d)$/.test(r.cancelTime)))return null;
  const parsed=x.rules.map((r:any)=>({time:typeof r.cancelTime==="string"?Date.parse(r.cancelTime.replace(" ","T")+(/Z$|[+-]\d\d:\d\d$/.test(r.cancelTime)?"":"Z")):NaN,amount:r.amount,currency:r.currency})).sort((a:any,b:any)=>b.time-a.time);
  if(parsed.some((r:any)=>!Number.isFinite(r.time)||r.currency!==currency||!Number.isFinite(r.amount)||r.amount<0))return null;
  penalty+=parsed.find((r:any)=>r.time<=now)?.amount??0;
 }
 return minor(penalty,currency)>minor(price,currency)?null:round(Math.max(0,price-penalty),currency);
}
export function initialDetails(quote:Quote|null,requestedAt:string|null=null):CancellationDetails{return {quote,...(quote?.financials?{financials:quote.financials}:{}),requestedAt,confirmedAt:null,checkedAt:null,final:null,refundIssuedAt:null,attention:null}}
export function cancellationOutcome(raw:any,paid:Money,previous:CancellationDetails,kind:string,now=new Date().toISOString()){
 const x=raw?.booking??raw;
 const financials=kind==="flights"?readFlightFinancials(raw,paid.currency,previous.financials??previous.quote?.financials):undefined;
 if(financials)previous={...previous,financials};
 const basis=refundBalance(paid,null,null,financials).basis;
 const status=String(x?.status??x?.bookingStatus??x?.order?.status??"").toUpperCase();
 const confirmed=["CANCELLED","CANCELLED_WITH_CHARGES","CANCELED"].includes(status);
 if(!confirmed)return {status:previous.confirmedAt?"CANCELLED":"CANCEL_PENDING",details:{...previous,checkedAt:now,attention:previous.confirmedAt?previous.attention:"awaiting_provider"},paymentStatus:null};
 const c=x?.cancellation??x;
 const cur=c?.currency??x?.currency;
 let refund=validMoney(c?.refund_amount,cur,paid),penalty=validMoney(c?.cancellation_fee,cur,paid);
 // Hotel GET reports cumulative card refunds separately from cancellation.
 const hotelRefunded=kind==="hotels"&&x.paymentStatus==="refunded"&&typeof x.refundedAt==="string"&&Date.parse(x.refundedAt)<=Date.parse(now)
  ?validMoney(x.amountRefunded,x.currency,paid):null;
 if(hotelRefunded?.amount){
  refund=hotelRefunded;
  if(!penalty&&previous.final?.refund?.amount===refund.amount)penalty=previous.final.penalty;
 }
 // A zero/zero response is often a placeholder while the airline computes refund.
 if(refund?.amount===0&&(!penalty||penalty.amount===0))refund=null;
 if(refund?.amount===0&&penalty&&minor(penalty.amount,paid.currency)<minor(basis.amount,paid.currency)&&c?.refund_type!=="none")refund=null;
 if(refund===null&&previous.final?.refund){refund=previous.final.refund;penalty=previous.final.penalty}
 const dest=destination(c?.destination??previous.final?.destination??(kind==="hotels"?"original_payment":"unknown"));
 if(previous.refundIssuedAt)return {status:"CANCELLED",paymentStatus:"REFUND_ISSUED",details:{...previous,checkedAt:now}};
 const balance=refundBalance(paid,refund,penalty,financials);
 const prior=previous.final;
 const changed=!!prior?.refund&&!!refund&&(
  prior.refund.amount!==refund.amount||prior.refund.currency!==refund.currency||
  prior.penalty?.amount!==penalty?.amount||prior.penalty?.currency!==penalty?.currency||prior.destination!==dest
 );
 const refundRevision=(previous.refundRevision??0)+(changed?1:0);
 const issued=!!hotelRefunded?.amount&&dest==="original_payment"&&!balance.inconsistent&&
  (!prior?.refund||prior.refund.amount===hotelRefunded.amount);
 const paymentStatus=issued?"REFUND_ISSUED":balance.inconsistent?"REFUND_REVIEW":refund?.amount===0?"NO_REFUND":refund&&dest==="original_payment"?"REFUND_PENDING":"REFUND_REVIEW";
 return {status:"CANCELLED",paymentStatus,details:{...previous,refundIssuedAt:issued?x.refundedAt:null,confirmedAt:previous.confirmedAt??now,checkedAt:now,refundRevision,final:{refund,penalty,destination:dest},attention:paymentStatus==="REFUND_REVIEW"?"refund_review":null}};
}
