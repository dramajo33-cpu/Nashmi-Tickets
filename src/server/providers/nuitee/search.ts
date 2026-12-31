import {getSettings} from "../../admin/settings";
import {AppError} from "../../errors";
import {provider} from "./client";
import {seal,unseal} from "../../security/session";
import type {SearchInput} from "./validation";
import type {Offer,OfferSummary,StoredOffer,Segment,BaggageAllowance} from "./types";
import {type Money} from "@/server/pricing/money";
export const safe=(x:unknown)=>typeof x==="string"?x.replace(/nuit[ée]e(?:\s+air)?/gi,"").trim().slice(0,250):"";
export function money(amount:unknown,currency:unknown):Money{
 if(typeof amount!=="number"||!Number.isFinite(amount)||amount<0||typeof currency!=="string"||!/^[A-Z]{3}$/.test(currency))throw new AppError("PRICE_UNAVAILABLE",409);
 return {amount,currency}
}
export function flightPrice(j:any){return money(j?.pricing?.display?.total,j?.pricing?.display?.currency)}
export function policy(rates:any[]){return rates.map(r=>({tag:String(r.cancellationPolicies?.refundableTag??""),rules:(r.cancellationPolicies?.cancelPolicyInfos??[]).map((p:any)=>({cancelTime:String(p.cancelTime??""),amount:Number(p.amount??p.penaltyAmount??NaN),currency:String(p.currency??"")})).filter((p:any)=>Number.isFinite(p.amount)&&/^[A-Z]{3}$/.test(p.currency))}))}
export function hotelFees(rates:any[]){return rates.flatMap(r=>(r.retailRate?.taxesAndFees??[]).filter((f:any)=>Number.isFinite(f.amount)).map((f:any)=>({amount:f.amount,currency:String(f.currency??""),included:f.included===true,description:safe(f.description)})))}
export function segment(s:any):Segment{return {origin:safe(s.originCode),destination:safe(s.destinationCode),departure:safe(s.departureTime),arrival:safe(s.arrivalTime),carrier:safe(s.carrier?.marketingName)||safe(s.carrier?.marketingCode),flight:safe(s.carrier?.marketingCode)+safe(s.flight?.marketingNumber),direction:safe(s.direction),segmentKey:safe(s.segmentKey)||undefined,minutes:Number(s.duration?.minutes??0)}}
export function normalizeBaggage(raw:unknown):BaggageAllowance[]|undefined{
 if(!Array.isArray(raw))return undefined;
 return raw.filter(b=>b&&typeof b.bagType==="string").map(b=>({type:safe(b.bagType),pieces:Number.isInteger(b.pieces)&&b.pieces>=0?b.pieces:undefined,weight:typeof b.weightKg==="number"&&b.weightKg>=0&&Number.isFinite(b.weightKg)?b.weightKg:undefined,passengerType:safe(b.passengerType)||undefined,segmentKeys:Array.isArray(b.segmentKeys)?b.segmentKeys.map(safe).filter(Boolean):undefined}));
}
async function token(offerId:string,summary:OfferSummary,input:SearchInput,owner:string,markup:number,expiration?:string):Promise<Offer>{
 const providerExpiry=Date.parse(expiration??"");const expires=Math.min(Date.now()+9*60_000,Number.isFinite(providerExpiry)?providerExpiry:Infinity);
 const payload:StoredOffer={providerOfferId:offerId,summary,input,owner,expires,markup};return {summary,token:await seal(payload)}
}
export async function readOffer(value:string,owner:string):Promise<StoredOffer>{
 try{const o=await unseal<StoredOffer>(value);if(o.owner!==owner||o.expires<Date.now()||!o.providerOfferId)throw new Error();return o}catch{throw new AppError("OFFER_UNAVAILABLE",409)}
}
type RawOffer={id:string;summary:OfferSummary;expiration?:string};
async function collect(input:SearchInput,c:Awaited<ReturnType<typeof getSettings>>["value"]):Promise<RawOffer[]>{
 const markup=c.markup;if(!c.currencies.includes(input.currency))throw new AppError("INVALID_INPUT",400);
 // USD is the confirmed checkout currency. Display conversions use FX, never change the intent.
 if(input.kind==="adventures")throw new AppError("SERVICE_UNAVAILABLE",409);
 if(input.kind==="flights"){
  if(!c.flights)throw new AppError("SERVICE_UNAVAILABLE",409);
  const legs=[{origin:input.origin,destination:input.destination,date:input.date,direction:"OUTBOUND"},...(input.returnDate?[{origin:input.destination,destination:input.origin,date:input.returnDate,direction:"INBOUND"}]:[])];
  const r=await provider("/flights/rates",{legs,adults:input.adults,children:input.children,infants:input.infants,cabinClass:input.cabin,currency:"USD",country:"JO",margin:{rateSearch:markup}});
  const out:{id:string;summary:OfferSummary;expiration?:string}[]=[];
  for(const group of r.data??[])for(const j of group.journeys??[]){
   const segs=(j.segments??[]).map(segment);
   if(!segs.length)continue;
   for(const o of j.offers??[]){try{
    const price=flightPrice(o);const summary:OfferSummary={kind:"flights",title:segs[0].carrier,subtitle:input.origin+" → "+input.destination,date:input.date,endDate:input.returnDate,price,segments:segs,minutes:j.totalDuration?.minutes,stops:Math.max(0,segs.length-legs.length),refundable:typeof o.terms?.refundable==="boolean"?o.terms.refundable:null,baggage:normalizeBaggage(o.baggage?.included)};
    if(o.offerId)out.push({id:o.offerId,summary,expiration:o.expiration})
   }catch{/* malformed/incomplete rate not sellable */}}
  }
  return out.sort((a,b)=>a.summary.price.amount-b.summary.price.amount).slice(0,80)
 }
 if(!c.hotels)throw new AppError("SERVICE_UNAVAILABLE",409);
 const h=await provider("/data/hotels?"+new URLSearchParams({countryCode:input.country,cityName:input.city,limit:"12"}));
 const hotels=Array.isArray(h.data)?h.data:[];if(!hotels.length)return [];
 const hotelIds=hotels.map((x:any)=>x.id??x.hotelId).filter(Boolean);
 const occupancies=Array.from({length:input.rooms},(_,i)=>({adults:Math.floor(input.adults/input.rooms)+(i<input.adults%input.rooms?1:0),...(i===0&&input.childrenAges.length?{children:input.childrenAges}: {})}));
 const r=await provider("/hotels/rates",{hotelIds,occupancies,currency:"USD",guestNationality:"JO",checkin:input.date,checkout:input.checkout,margin:markup,maxRatesPerHotel:8});
 const out:{id:string;summary:OfferSummary;expiration?:string}[]=[];
 for(const h of r.data??[]){const info=hotels.find((x:any)=>(x.id??x.hotelId)===h.hotelId);if(!info)continue;
  for(const room of h.roomTypes??[]){try{const rates=room.rates??[];if(!rates.length||!room.offerId)continue;
   const price=money(room.offerRetailRate?.amount,room.offerRetailRate?.currency);
   const p=policy(rates);const image=info.main_photo??info.thumbnail??info.mainPhoto??info.images?.[0]?.url;
   const photo=(v:unknown)=>typeof v==="string"&&v.startsWith("https://")&&v.length<=1024?v:undefined;
   let photoBudget=3500;const images=Array.from(new Set([photo(image),...(Array.isArray(info.images)?info.images.slice(0,8).map((x:any)=>photo(typeof x==="string"?x:x?.url)):[])].filter((x):x is string=>!!x))).filter(x=>{if(x.length>photoBudget)return false;photoBudget-=x.length;return true}).slice(0,6);
   const amenities=Array.isArray(info.facilities)?Array.from(new Set(info.facilities.filter((x:unknown)=>typeof x==="string").map((x:unknown)=>safe(x).slice(0,80)).filter(Boolean))).slice(0,12) as string[]:undefined;
   const summary:OfferSummary={kind:"hotels",title:safe(info.name)||h.hotelId,subtitle:safe(rates[0].name),hotelId:h.hotelId,date:input.date,endDate:input.checkout,price,board:safe(rates[0].boardName),refundable:p.every(x=>x.tag==="RFN")?true:p.some(x=>x.tag==="NRFN")?false:null,policy:p,fees:hotelFees(rates),image:images[0],hotelImages:images,hotelAddress:safe(info.address)||undefined,hotelAmenities:amenities,hotelCity:input.city,stayRooms:input.rooms,stayGuests:input.adults+input.childrenAges.length,stars:Number(info.stars??info.starRating??0),rating:Number(info.rating??0),commission:rates.every((x:any)=>Array.isArray(x.commission))?{amount:rates.flatMap((x:any)=>x.commission).filter((x:any)=>x.currency===price.currency).reduce((a:number,x:any)=>a+Number(x.amount??0),0),currency:price.currency}:undefined};
   out.push({id:room.offerId,summary})
  }catch{/* skip invalid */}}
 }
 return out.sort((a,b)=>a.summary.price.amount-b.summary.price.amount).slice(0,80)
}

export async function search(input:SearchInput,owner:string):Promise<{offers:Offer[];markup:number}>{
 const {value:c}=await getSettings();const offers=await collect(input,c);
 return {offers:await Promise.all(offers.map(o=>token(o.id,o.summary,input,owner,c.markup,o.expiration))),markup:c.markup}
}
