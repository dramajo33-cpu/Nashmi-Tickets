import {randomUUID} from "node:crypto";
import {and,eq,or,desc,sql} from "drizzle-orm";
import {db} from "@/database/db";
import {bookings,bookingEvents,cancellationQuotes} from "@/database/schema";
import {config} from "@/config/env";
import {getSettings} from "../admin/settings";
import {AppError} from "../errors";
import {hash,seal,unseal} from "../security/session";
import {bookingNotification,type ReceiptDetails} from "../email/send";
import {provider} from "../providers/nuitee/client";
import {flightPrice,money,policy,hotelFees,readOffer,normalizeBaggage,segment} from "../providers/nuitee/search";
import type {CheckoutInput} from "../providers/nuitee/validation";
import type {OfferSummary,StoredOffer} from "../providers/nuitee/types";
import {sameMoney,round} from "../pricing/money";
import {readCatalog,reconcileCatalog,validateSelections,publicExtras,sameSelections,type ExtraState,type Selection} from "./ancillaries";
type Row=typeof bookings.$inferSelect;
type Details=ReceiptDetails & {contact:CheckoutInput["contact"];guests:CheckoutInput["guests"];language:string;inputHash?:string;ancillaries?:ExtraState};
function data(j:any){return Array.isArray(j.data)?j.data[0]:j.data}
async function ensureEnabled(kind:string){const c=config(),{value:s}=await getSettings();if(!c.bookingAllowed||!(kind==="flights"?s.flights:kind==="hotels"?s.hotels:false))throw new AppError("SERVICE_UNAVAILABLE",409)}
function ensureSettlement(){if(!config().bookingAllowed)throw new AppError("SERVICE_UNAVAILABLE",409)}
export function publicBooking(b:Row){return {id:b.id,kind:b.kind,status:b.status,paymentStatus:b.paymentStatus,ticketStatus:b.ticketStatus,reference:b.reference,price:{amount:Number(b.price),currency:b.currency},summary:b.summary,refund:b.refund===null?null:{amount:Number(b.refund),currency:b.refundCurrency},expiresAt:b.expiresAt,createdAt:b.createdAt,paymentRevision:b.transactionId?hash("payment:"+b.transactionId):undefined}}
async function event(b:Row){await db().insert(bookingEvents).values({id:randomUUID(),bookingId:b.id,status:b.status,paymentStatus:b.paymentStatus})}
async function patch(id:string,values:Partial<typeof bookings.$inferInsert>){const [b]=await db().update(bookings).set({...values,updatedAt:new Date()}).where(eq(bookings.id,id)).returning();await event(b);return b}
export async function ownedBooking(id:string,owner:string,emailHash?:string){
 const [b]=await db().select().from(bookings).where(and(eq(bookings.id,id),emailHash?or(eq(bookings.owner,owner),eq(bookings.emailHash,emailHash)):eq(bookings.owner,owner))).limit(1);
 if(!b)throw new AppError("NOT_FOUND",404);return b;
}
export async function listBookings(owner:string,emailHash?:string){return (await db().select().from(bookings).where(emailHash?or(eq(bookings.owner,owner),eq(bookings.emailHash,emailHash)):eq(bookings.owner,owner)).orderBy(desc(bookings.createdAt)).limit(100)).map(publicBooking)}
export function requiresPassport(requirements:any){return !["optional","not_required","none"].includes(String(requirements?.document??"").toLowerCase())}
export async function verifyOffer(token:string,owner:string){
 const o=await readOffer(token,owner);await ensureEnabled(o.summary.kind);
 if(o.summary.kind==="hotels")return {summary:o.summary,verified:false}; // hotel prebook is the price validation endpoint.
 const r=data(await provider("/flights/verify",{offerId:o.providerOfferId}));
 const price=flightPrice(r?.journey);
 const summary:OfferSummary={...o.summary,price,passportRequired:requiresPassport(r?.journey?.bookingRequirements),baggage:normalizeBaggage(r?.journey?.baggage?.included)??o.summary.baggage,segments:Array.isArray(r?.journey?.segments)&&r.journey.segments.length?r.journey.segments.map(segment):o.summary.segments,refundable:typeof r?.journey?.terms?.refundable==="boolean"?r.journey.terms.refundable:o.summary.refundable};
 const exp=Date.parse(r?.journey?.expiration??"");
 const renewed:StoredOffer={...o,summary,expires:Number.isFinite(exp)?Math.min(exp,Date.now()+9*60_000):o.expires};
 return {summary,verified:true,offerToken:await seal(renewed),changed:!sameMoney(price,o.summary.price)||r?.changes?.fareChanged===true||r?.changes?.cabinChanged===true}
}
function validParty(o:StoredOffer,input:CheckoutInput){
 const s=o.input;
 if(s.kind==="flights"){const counts=[s.adults,s.children,s.infants];if(counts.some((n,i)=>input.passengers.filter(p=>p.passengerType===i).length!==n))throw new AppError("INVALID_INPUT");if(input.passengers.some(p=>p.documentExpiry!==undefined&&p.documentExpiry<s.date))throw new AppError("INVALID_INPUT")}
 else if(s.kind==="hotels"){if(input.guests.length!==s.adults+s.childrenAges.length||input.guests.some(g=>g.occupancyNumber>s.rooms))throw new AppError("INVALID_INPUT");for(let room=1;room<=s.rooms;room++){const expected=Math.floor(s.adults/s.rooms)+(room-1<s.adults%s.rooms?1:0)+(room===1?s.childrenAges.length:0);if(input.guests.filter(g=>g.occupancyNumber===room).length!==expected)throw new AppError("INVALID_INPUT")}}
}
export async function prebook(input:CheckoutInput,owner:string){
 const o=await readOffer(input.offerToken,owner);await ensureEnabled(o.summary.kind);validParty(o,input);
 if(o.summary.kind==="flights"&&o.summary.passportRequired!==false&&input.passengers.some(p=>!p.documentNumber))throw new AppError("PASSPORT_REQUIRED",409);
 const inputHash=hash(JSON.stringify({contact:input.contact,guests:input.guests,passengers:input.passengers,language:input.language}));
 let id:string=randomUUID();let extrasVersion=0;const emailHash=hash("email:"+input.contact.email),offerKey=hash("offer:"+o.providerOfferId);
 let [created]=await db().insert(bookings).values({id,owner,emailHash,offerKey,kind:o.summary.kind,status:"PREBOOKING",price:String(o.summary.price.amount),currency:o.summary.price.currency,markup:String(o.markup),summary:o.summary,encryptedDetails:await seal({contact:input.contact,guests:input.guests,passengers:input.passengers.map(({firstName,lastName})=>({firstName,lastName})),language:input.language,inputHash} satisfies Details)}).onConflictDoNothing().returning();
 if(!created){
  const [old]=await db().select().from(bookings).where(and(eq(bookings.owner,owner),eq(bookings.offerKey,offerKey))).limit(1);
  // Only unpaid sessions whose payment secret has never been exposed may be edited.
  if(!old||!old.encryptedDetails||!old.expiresAt||old.expiresAt.getTime()<=Date.now())throw new AppError("BOOKING_IN_PROGRESS",409);
  const oldDetails=await unseal<Details>(old.encryptedDetails);
  if(oldDetails.inputHash===inputHash){
   if(old.status==="PAYMENT_PENDING")return paymentView(old);
   if(old.status==="EXTRAS_PENDING")return extrasView(old);
  }
  if(!(old.status==="EXTRAS_PENDING"&&old.paymentStatus==="NONE")&&!(old.status==="PAYMENT_PENDING"&&old.paymentStatus==="READY"))throw new AppError("BOOKING_IN_PROGRESS",409);
  // Take an atomic claim before replacing a prebook. The preceding secret is never issued.
  id=old.id;extrasVersion=(oldDetails.ancillaries?.version??0)+1;
  [created]=await db().update(bookings).set({status:"PREBOOKING",paymentStatus:"NONE",paymentSecret:null,prebookId:null,transactionId:null,emailHash,summary:o.summary,price:String(o.summary.price.amount),currency:o.summary.price.currency,encryptedDetails:await seal({contact:input.contact,guests:input.guests,passengers:input.passengers.map(({firstName,lastName})=>({firstName,lastName})),language:input.language,inputHash} satisfies Details),updatedAt:new Date()}).where(and(eq(bookings.id,id),eq(bookings.status,old.status),eq(bookings.paymentStatus,old.paymentStatus),eq(bookings.encryptedDetails,old.encryptedDetails))).returning();
  if(!created)throw new AppError("BOOKING_IN_PROGRESS",409);
 }
 await event(created);
 try{
  let r:any;
  if(o.summary.kind==="flights"){
   const verify=data(await provider("/flights/verify",{offerId:o.providerOfferId}));const verified=flightPrice(verify?.journey);
   if(requiresPassport(verify?.journey?.bookingRequirements)&&input.passengers.some(p=>!p.documentNumber))throw new AppError("PASSPORT_REQUIRED",409);
   if(!sameMoney(verified,o.summary.price)||verify?.changes?.fareChanged||verify?.changes?.cabinChanged){await patch(id,{status:"PRICE_CHANGED",encryptedDetails:null});throw new AppError("PRICE_CHANGED",409)}
   r=data(await provider("/flights/prebooks",{offerId:o.providerOfferId,usePaymentSdk:true,contact:{...input.contact,phoneCountryCode:input.contact.phoneCountryCode.replace(/^\+/,"")},passengers:[...input.passengers].sort((a,b)=>a.passengerType-b.passengerType)}));
  } else r=data(await provider("/rates/prebook",{offerId:o.providerOfferId,usePaymentSdk:true},{bookingHost:true}));
  if(!r?.prebookId||!r.transactionId||!r.secretKey)throw new AppError("PAYMENT_UNAVAILABLE",409);
  const price=money(r.sellingPriceToUser??r.price,r.currency);
  const rates=o.summary.kind==="hotels"?(r.roomTypes??[]).flatMap((room:any)=>room.rates??[]):[];
  const p=rates.length?policy(rates):o.summary.policy;
  const summary:OfferSummary={...o.summary,price,policy:p,fees:rates.length?hotelFees(rates):o.summary.fees,refundable:p?.length?p.every(x=>x.tag==="RFN"):o.summary.refundable,commission:typeof r.commission==="number"?{amount:r.commission,currency:price.currency}:o.summary.commission};
  const expiry=Date.parse(r.reservationExpiresAt??r.expiration??"");
  const flight=o.summary.kind==="flights";
  const catalogExpiry=Date.parse(r.servicesAttachable?.expiresAt??"");
  const ancillaries:ExtraState|undefined=flight?{options:readCatalog(r.servicesAttachable,price.currency,randomUUID),passengerTypes:[...input.passengers].sort((a,b)=>a.passengerType-b.passengerType).map(p=>p.passengerType),selected:[],version:extrasVersion,expiresAt:Number.isFinite(catalogExpiry)?catalogExpiry:undefined}:undefined;
  const b=await patch(id,{encryptedDetails:await seal({contact:input.contact,guests:input.guests,passengers:input.passengers.map(({firstName,lastName})=>({firstName,lastName})),language:input.language,inputHash,ancillaries} satisfies Details),prebookId:r.prebookId,transactionId:r.transactionId,paymentSecret:await seal(r.secretKey),price:String(price.amount),currency:price.currency,summary,status:flight?"EXTRAS_PENDING":"PAYMENT_PENDING",paymentStatus:flight?"NONE":"READY",expiresAt:new Date(Number.isFinite(expiry)?Math.min(expiry,Date.now()+9*60000):Date.now()+9*60000)});
  return {...(flight?await extrasView(b):paymentView(b)),changed:!sameMoney(price,o.summary.price)||r.cancellationChanged===true||r.boardChanged===true};
 }catch(e){const [current]=await db().select().from(bookings).where(eq(bookings.id,id));if(current?.status==="PREBOOKING")await patch(id,{status:"PREBOOK_FAILED",encryptedDetails:null});throw e}
}
function paymentView(row:Row){if(!row.expiresAt||row.expiresAt.getTime()<Date.now())throw new AppError("OFFER_UNAVAILABLE",409);return {booking:publicBooking(row),paymentReady:true}}
async function extrasState(b:Row){
 if(b.kind!=="flights"||b.status!=="EXTRAS_PENDING"||!b.prebookId||!b.encryptedDetails||!b.expiresAt||b.expiresAt.getTime()<=Date.now())throw new AppError("OFFER_UNAVAILABLE",409);
 const details=await unseal<Details>(b.encryptedDetails);if(!details.ancillaries)throw new AppError("EXTRAS_UNAVAILABLE",409);
 return {...details,ancillaries:details.ancillaries}
}
async function extrasView(b:Row){const d=await extrasState(b);return {booking:publicBooking(b),extras:publicExtras(d.ancillaries),paymentReady:false}}
export async function getExtras(id:string,owner:string){return extrasView(await ownedBooking(id,owner))}
async function claimExtras(b:Row,status:string,paymentStatus?:string){
 const [claimed]=await db().update(bookings).set({status,updatedAt:new Date(),...(paymentStatus?{paymentStatus}:{})}).where(and(eq(bookings.id,b.id),eq(bookings.status,"EXTRAS_PENDING"),eq(bookings.encryptedDetails,b.encryptedDetails!))).returning();
 if(!claimed)throw new AppError("EXTRAS_CHANGED",409);return claimed;
}
export async function updateExtras(id:string,owner:string,version:number,selected:Selection[]){
 ensureSettlement();const b=await ownedBooking(id,owner),d=await extrasState(b),state=d.ancillaries;
 if(state.version!==version)throw new AppError("EXTRAS_CHANGED",409);
 const selectedServices=validateSelections(state,selected);
 if(sameSelections(state.selected,selected))return extrasView(b);
 if(state.expiresAt&&state.expiresAt<=Date.now())throw new AppError("EXTRAS_UNAVAILABLE",409);
 await claimExtras(b,"EXTRAS_UPDATING");
 try{
  const r=data(await provider("/flights/prebooks/"+encodeURIComponent(b.prebookId!)+"/services",{selectedServices}));
  if(!r?.transactionId||!r.secretKey||(r.prebookId&&r.prebookId!==b.prebookId))throw new Error();
  const price=money(r.sellingPriceToUser??r.price,r.currency);
  if(price.currency!==b.currency)throw new Error();
  // Any explicitly returned selection must match the complete replacement.
  const attached=r.booking?.selectedServices??r.selectedServices;
  if(Array.isArray(attached)){
   const sig=(a:any[])=>a.map(x=>[x.serviceId,x.passengerIndex,x.quantity].join(":")).sort().join(",");
   if(sig(attached)!==sig(selectedServices))throw new Error();
  }
  const fresh=r.servicesAttachable?.groups?readCatalog(r.servicesAttachable,price.currency,randomUUID):undefined;
  const options=fresh?reconcileCatalog(state.options,fresh,selected):state.options;
  const exp=Date.parse(r.servicesAttachable?.expiresAt??"");
  const next={...state,options,selected,version:state.version+1,expiresAt:Number.isFinite(exp)?exp:state.expiresAt};
  const summary={...(b.summary as OfferSummary),price,addedBaggage:selected.map(x=>({name:state.options.find(y=>y.key===x.key)!.name,quantity:x.quantity,passengerIndex:x.passengerIndex}))};
  const updated=await patch(b.id,{status:"EXTRAS_PENDING",price:String(price.amount),summary,transactionId:r.transactionId,paymentSecret:await seal(r.secretKey),encryptedDetails:await seal({...d,ancillaries:next})});
  return extrasView(updated);
 }catch{await patch(b.id,{status:"EXTRAS_UNKNOWN",paymentSecret:null});throw new AppError("EXTRAS_UNCERTAIN",409)}
}
export async function confirmExtras(id:string,owner:string,version:number){
 ensureSettlement();const b=await ownedBooking(id,owner),d=await extrasState(b);
 if(d.ancillaries.version!==version)throw new AppError("EXTRAS_CHANGED",409);
 if(!b.paymentSecret||!b.transactionId)throw new AppError("PAYMENT_UNAVAILABLE",409);
 const updated=await claimExtras(b,"PAYMENT_PENDING","READY");await event(updated);return paymentView(updated)
}
export async function reopenExtras(id:string,owner:string,revision:string){
 ensureSettlement();const b=await ownedBooking(id,owner);
 if(b.status==="EXTRAS_PENDING")return extrasView(b);
 if(!b.transactionId||revision!==hash("payment:"+b.transactionId)||b.kind!=="flights"||b.status!=="PAYMENT_PENDING"||b.paymentStatus!=="READY"||!b.expiresAt||b.expiresAt.getTime()<=Date.now())throw new AppError("BOOKING_IN_PROGRESS",409);
 const [updated]=await db().update(bookings).set({status:"EXTRAS_PENDING",paymentStatus:"NONE",updatedAt:new Date()}).where(and(eq(bookings.id,id),eq(bookings.status,"PAYMENT_PENDING"),eq(bookings.paymentStatus,"READY"),eq(bookings.transactionId,b.transactionId!))).returning();
 if(!updated)throw new AppError("BOOKING_IN_PROGRESS",409);await event(updated);return extrasView(updated)
}
export async function paymentSession(id:string,owner:string,revision?:string){
 ensureSettlement();let b=await ownedBooking(id,owner);
 if(b.status!=="PAYMENT_PENDING"||!b.paymentSecret||!b.expiresAt||b.expiresAt.getTime()<Date.now())throw new AppError("OFFER_UNAVAILABLE",409);
 if(!b.transactionId||revision!==hash("payment:"+b.transactionId))throw new AppError("BOOKING_IN_PROGRESS",409);
 if(b.paymentStatus==="READY"){
  const [claimed]=await db().update(bookings).set({paymentStatus:"AWAITING_CUSTOMER",updatedAt:new Date()}).where(and(eq(bookings.id,id),eq(bookings.status,"PAYMENT_PENDING"),eq(bookings.paymentStatus,"READY"),eq(bookings.paymentSecret,b.paymentSecret))).returning();
  if(!claimed)throw new AppError("BOOKING_IN_PROGRESS",409);b=claimed;
 }
 if(b.paymentStatus!=="AWAITING_CUSTOMER"||!b.paymentSecret)throw new AppError("PAYMENT_UNAVAILABLE",409);
 return {secretKey:await unseal<string>(b.paymentSecret),publicKey:config().sandbox?"sandbox":"live"}
}
export function normalizeStatus(raw:any,kind:string){
 const status=String(raw?.booking?.status??raw?.booking?.order?.status??raw?.status??raw?.bookingStatus??"").toUpperCase();
 const payment=String(raw?.booking?.paymentStatus??raw?.paymentStatus??"").toLowerCase();
 const confirmed=["CONFIRMED","TICKETED"].includes(status);
 return {status:confirmed?"CONFIRMED":["CANCELLED","CANCELLED_WITH_CHARGES","CANCELED"].includes(status)?"CANCELLED":status==="FAILED"||(status==="CREATED"&&payment==="failed")?"BOOKING_FAILED":"BOOKING_PENDING",paymentStatus:payment==="completed"?"CONFIRMED":payment==="failed"?"PAYMENT_FAILED":payment==="not_required"?"NOT_REQUIRED":kind==="hotels"&&confirmed&&!payment?"CONFIRMED":"VERIFYING",ticketStatus:kind==="flights"&&(status==="TICKETED"||(status==="CONFIRMED"&&!!(raw?.ticketData??raw?.booking?.ticketData)))?"TICKETED":"NOT_ISSUED"}
}
async function applyProviderResult(b:Row,r:any){
 const status=normalizeStatus(r,b.kind);
 const providerId=r?.bookingId??r?.booking?.bookingId??b.providerId;
 const reference=r?.airlineLocators?.[0]?.airlinePnr??r?.booking?.airlineLocators?.[0]?.airlinePnr??r?.hotelConfirmationCode??r?.bookingRef??r?.booking?.bookingRef??b.reference??providerId??null;
 const confirmed=status.status==="CONFIRMED"&&typeof providerId==="string"&&reference;
 const changes={...status,status:status.status==="CONFIRMED"&&!confirmed?"BOOKING_PENDING":b.status==="CONFIRMED"&&status.status==="BOOKING_PENDING"?"CONFIRMED":status.status,paymentStatus:status.status==="CANCELLED"?"REFUND_PENDING":b.paymentStatus==="CONFIRMED"?"CONFIRMED":status.paymentStatus};
 let details:Details|undefined;
 if(b.encryptedDetails){
  details=await unseal<Details>(b.encryptedDetails);
  const passengers=r?.booking?.passengers??r?.passengers;
  if(!details.passengers?.length&&Array.isArray(passengers)){
   details.passengers=passengers.slice(0,30).filter((p:any)=>typeof p?.firstName==="string"&&typeof p?.lastName==="string").map((p:any)=>({firstName:p.firstName.slice(0,120),lastName:p.lastName.slice(0,120)}));
  }
 }
 const [updated]=await db().update(bookings).set({...changes,providerId:typeof providerId==="string"?providerId:b.providerId,reference:typeof reference==="string"?reference:b.reference,paymentSecret:null,...(details?{encryptedDetails:await seal(details)}:{}),updatedAt:new Date()}).where(and(eq(bookings.id,b.id),eq(bookings.status,b.status),eq(bookings.paymentStatus,b.paymentStatus))).returning();
 if(!updated){const [current]=await db().select().from(bookings).where(eq(bookings.id,b.id));return publicBooking(current)}
 await event(updated);
 if(updated.paymentStatus==="CONFIRMED"&&details&&["BOOKING_PENDING","CONFIRMED"].includes(updated.status)&&updated.reference){
  try{await bookingNotification(updated,details,updated.status==="CONFIRMED"?"confirmation":"payment")}catch{/* Email failure must never reverse payment or booking state. */}
 }
 return publicBooking(updated);
}
export async function finalize(id:string,owner:string){
 const b=await ownedBooking(id,owner);ensureSettlement();
 if(b.status!=="PAYMENT_PENDING"||b.paymentStatus!=="AWAITING_CUSTOMER")return publicBooking(b);
 // A browser return is not proof of payment. Only Book with the stored transactionId can confirm it.
 // An atomic claim ensures at most one call; ambiguous outcomes remain pending for reconciliation.
 const [claimed]=await db().update(bookings).set({status:"BOOKING_PENDING",paymentStatus:"VERIFYING",updatedAt:new Date()}).where(and(eq(bookings.id,id),eq(bookings.status,"PAYMENT_PENDING"),eq(bookings.paymentStatus,"AWAITING_CUSTOMER"))).returning();
 if(!claimed)return publicBooking(await ownedBooking(id,owner));
 await event(claimed);
 try{
  const payment={method:"TRANSACTION_ID",transactionId:b.transactionId};
  if(!b.prebookId||!b.transactionId||!b.encryptedDetails)throw new AppError("NOT_CONFIGURED",503);
  const d=await unseal<Details>(b.encryptedDetails);
  const r=b.kind==="flights"?data(await provider("/flights/bookings",{prebookId:b.prebookId,clientReference:b.id,customTags:{NASHMI_ID:b.id},payment})):data(await provider("/rates/book",{prebookId:b.prebookId,clientReference:b.id,holder:{firstName:d.contact.firstName,lastName:d.contact.lastName,email:d.contact.email},guests:d.guests.map(g=>({...g,email:d.contact.email})),payment},{bookingHost:true}));
  return await applyProviderResult(claimed,r)
 }catch{await db().update(bookings).set({paymentSecret:null}).where(and(eq(bookings.id,id),eq(bookings.status,"BOOKING_PENDING"),eq(bookings.paymentStatus,"VERIFYING")));return publicBooking(await ownedBooking(id,owner))}
}
export async function refresh(id:string,owner:string,emailHash?:string){
 const b=await ownedBooking(id,owner,emailHash);return reconcile(b)
}
// Reconciliation only reads existing provider bookings; it never creates another charge or booking.
export async function reconcile(b:Row){
 if(!["BOOKING_PENDING","CANCEL_PENDING"].includes(b.status)&&!(b.status==="CONFIRMED"&&b.paymentStatus==="VERIFYING"))return publicBooking(b);
 let pid=b.providerId;
 if(!pid&&b.status==="BOOKING_PENDING"){
  const q=b.kind==="flights"?"/flights/bookings?"+new URLSearchParams({customTags:"NASHMI_ID:"+b.id}):"/bookings?"+new URLSearchParams({clientReference:b.id});
  const result=await provider(q);
  const items=Array.isArray(result.data)?result.data:(Array.isArray(result.data?.bookings)?result.data.bookings:[]);
  const candidates=items.map((x:any)=>x.booking??x).filter((x:any)=>x.clientReference===b.id&&typeof x.bookingId==="string");
  if(candidates.length!==1)return publicBooking(b);
  pid=candidates[0].bookingId;
 }
 if(!pid)return publicBooking(b);
 const r=data(await provider((b.kind==="flights"?"/flights/bookings/":"/bookings/")+encodeURIComponent(pid)));
 if(b.status==="CANCEL_PENDING"&&normalizeStatus(r,b.kind).status!=="CANCELLED")return publicBooking(b);
 return applyProviderResult(b,r);
}
export function hotelRefund(price:number,currency:string,p:any[],now=Date.now()):number|null{
 if(!p.length)return null;
 let penalty=0;
 for(const x of p){
  if(!["RFN","NRFN"].includes(x.tag))return null;
  if(!x.rules.length){if(x.tag==="NRFN")return 0;continue}
  const parsed=x.rules.map((r:any)=>({time:Date.parse(r.cancelTime.replace(" ","T")+(/Z$|[+-]\d\d:\d\d$/.test(r.cancelTime)?"":"Z")),amount:r.amount,currency:r.currency})).sort((a:any,b:any)=>b.time-a.time);
  if(parsed.some((r:any)=>!Number.isFinite(r.time)||r.currency!==currency||!Number.isFinite(r.amount)))return null;
  penalty+=parsed.find((r:any)=>r.time<=now)?.amount??0;
 }
 return round(Math.max(0,price-penalty),currency)
}
export async function cancelQuote(id:string,owner:string,emailHash?:string){
 const b=await ownedBooking(id,owner,emailHash);if(b.status!=="CONFIRMED"||!b.providerId)throw new AppError("OFFER_UNAVAILABLE",409);
 let quote:any;
 if(b.kind==="flights"){
  const r=await provider("/flights/bookings/"+encodeURIComponent(b.providerId)+"/cancellations");const items=Array.isArray(r.data)?r.data:[];
  if(!items.length||items.some((x:any)=>!["confirmed","estimated"].includes(x.confidence)||typeof x.refund?.display?.amount!=="number"||x.refund.display.currency!==b.currency||!Number.isFinite(Date.parse(x.expiresAt))))throw new AppError("QUOTE_UNAVAILABLE",409);
  quote={refund:{amount:items.reduce((a:number,x:any)=>a+x.refund.display.amount,0),currency:b.currency},expiresAt:Math.min(...items.map((x:any)=>Date.parse(x.expiresAt)),Date.now()+300000),estimated:true};
 }else{
  const r=data(await provider("/bookings/"+encodeURIComponent(b.providerId)));const rooms=r?.bookedRooms??r?.rooms??[];
  const policies=rooms.length?policy(rooms.map((x:any)=>({cancellationPolicies:x.cancellationPolicies??x.rate?.cancellationPolicies}))):[];
  const amount=hotelRefund(Number(b.price),b.currency,policies);
  if(amount===null)throw new AppError("QUOTE_UNAVAILABLE",409);
  quote={refund:{amount,currency:b.currency},expiresAt:Date.now()+180000,estimated:true};
 }
 if(quote.expiresAt<=Date.now())throw new AppError("QUOTE_UNAVAILABLE",409);
 const token=randomUUID();await db().insert(cancellationQuotes).values({bookingId:id,quote,token:hash(token),expiresAt:new Date(quote.expiresAt)}).onConflictDoUpdate({target:cancellationQuotes.bookingId,set:{quote,token:hash(token),expiresAt:new Date(quote.expiresAt)}});
 return {...quote,token}
}
export async function cancel(id:string,token:string,owner:string,emailHash?:string){
 const b=await ownedBooking(id,owner,emailHash);ensureSettlement();
 const [q]=await db().select().from(cancellationQuotes).where(eq(cancellationQuotes.bookingId,id));if(!q||q.token!==hash(token)||q.expiresAt.getTime()<Date.now()||!b.providerId)throw new AppError("QUOTE_UNAVAILABLE",409);
 const [claim]=await db().update(bookings).set({status:"CANCEL_PENDING",updatedAt:new Date()}).where(and(eq(bookings.id,id),eq(bookings.status,"CONFIRMED"))).returning();if(!claim)return publicBooking(await ownedBooking(id,owner,emailHash));
 await event(claim);
 try{
  const r=data(await (b.kind==="flights"?provider("/flights/bookings/"+encodeURIComponent(b.providerId)+"/cancellations",{},{}):provider("/bookings/"+encodeURIComponent(b.providerId),undefined,{bookingHost:true,method:"PUT"})));
  const state=String(r?.status??"").toUpperCase();const final=["CANCELLED","CANCELLED_WITH_CHARGES","CANCELED"].includes(state);
  const refund=r?.refundedAmount??r?.refundAmount??r?.refund?.display?.amount;
  // Record only explicitly reported refund amount; settlement is not assumed.
  return publicBooking(await patch(id,{status:final?"CANCELLED":"CANCEL_PENDING",paymentStatus:final?"REFUND_PENDING":b.paymentStatus,refund:typeof refund==="number"?String(refund):null,refundCurrency:typeof refund==="number"?(r?.currency??r?.refund?.display?.currency??b.currency):null}))
 }catch{return publicBooking(await ownedBooking(id,owner,emailHash))}
}

