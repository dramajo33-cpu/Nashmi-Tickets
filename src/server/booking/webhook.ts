import {timingSafeEqual,randomUUID} from "node:crypto";
import {and,eq,or} from "drizzle-orm";
import {db} from "@/database/db";
import {bookings,bookingEvents,providerWebhookEvents} from "@/database/schema";
import {config} from "@/config/env";
import {AppError} from "../errors";
import {reconcile} from "./service";
import {reconcileCancellation} from "./cancellation";
import {validMoney} from "./cancellation-model";
import {notifyCancellation} from "../email/cancellation";
function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
export async function cancellationWebhook(req:Request){
 const token=process.env.NUITEE_WEBHOOK_TOKEN;if(!token||token.length<32)throw new AppError("SERVICE_UNAVAILABLE",503);
 if(!equal(req.headers.get("authorization")??"",token))throw new AppError("ACCESS_DENIED",403);
 const raw=await req.text();if(raw.length>100000)throw new AppError("INVALID_INPUT",413);
 let event:any;try{event=JSON.parse(raw)}catch{throw new AppError("INVALID_INPUT")}
 if(!event||typeof event.event_id!=="string"||!event.event_id.length||event.event_id.length>200||typeof event.sandbox!=="boolean"||event.sandbox!==config().sandbox)throw new AppError("INVALID_INPUT");
 const confirmation=["flight.book.created","flight.book.pending.confirmation","flight.book.confirmed","booking.book"];
 const allowed=[...confirmation,"flight.book.cancelled","booking.cancel","booking.refund","booking.cancel_error"];
 if(!allowed.includes(event.event_name))return {ok:true};
 const [seen]=await db().select().from(providerWebhookEvents).where(eq(providerWebhookEvents.id,event.event_id));if(seen)return {ok:true};
 const decode=(v:any)=>typeof v==="string"?JSON.parse(v):v;
 let request:any,response:any;try{request=decode(event.request);response=decode(event.response)}catch{throw new AppError("INVALID_INPUT")}
 const payload=response?.data??response;
 if(Array.isArray(payload)&&payload.length!==1)throw new AppError("INVALID_INPUT");
 const r=Array.isArray(payload)?payload[0]:payload;
 const pid=request?.bookingId??r?.bookingId??r?.booking?.bookingId;
 const ref=request?.clientReference??r?.clientReference??r?.booking?.clientReference;
 if([r?.bookingId,r?.booking?.bookingId].some(id=>id!=null&&id!==pid)||[r?.clientReference,r?.booking?.clientReference].some(id=>id!=null&&id!==ref))throw new AppError("INVALID_INPUT");
 if(typeof pid!=="string"||pid.length>200)throw new AppError("INVALID_INPUT");
 const remember=()=>db().insert(providerWebhookEvents).values({id:event.event_id}).onConflictDoNothing();
 // Synthetic dashboard tests acknowledge reachability but never alter bookings.
 if(event.sandbox&&pid.startsWith("sbx_test_")){await remember();return {ok:true}}
 const isUUID=typeof ref==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref);
 const [b]=await db().select().from(bookings).where(isUUID?or(eq(bookings.providerId,pid),eq(bookings.id,ref)):eq(bookings.providerId,pid));
 if(!b)return {ok:true};
 const flight=event.event_name.startsWith("flight.");
 if(b.kind!==(flight?"flights":"hotels")||(b.providerId&&b.providerId!==pid)||(isUUID&&b.id!==ref))throw new AppError("INVALID_INPUT");
 if(confirmation.includes(event.event_name)){
  // An event is only a signal. Reconcile from the provider API; never create a booking or charge.
  if(b.status==="BOOKING_PENDING"||b.status==="CONFIRMED"||b.status==="PAYMENT_PENDING"&&b.paymentStatus==="AWAITING_CUSTOMER"){
   const updated=await reconcile(b,undefined,pid);
   if(updated.status==="PAYMENT_PENDING"||updated.status==="BOOKING_PENDING"&&(event.event_name==="flight.book.confirmed"||event.event_name==="booking.book"))throw new AppError("SERVICE_UNAVAILABLE",503);
  }
  await remember();return {ok:true};
 }
 if(!["CANCEL_PENDING","CANCELLED"].includes(b.status))return {ok:true};
 if(event.event_name==="booking.refund"){
  // Only an authenticated, matching hotel refund issuance event is settlement evidence.
  const final=b.cancellationDetails?.final;
  const amount=validMoney(r?.refund_amount??r?.amountRefunded,r?.currency,{amount:Number(b.price),currency:b.currency});
  if(b.kind==="hotels"&&b.status==="CANCELLED"&&final?.refund&&amount&&amount.amount>0&&amount.amount===final.refund.amount&&final.destination==="original_payment"&&b.paymentStatus==="REFUND_PENDING"){
   const [updated]=await db().update(bookings).set({paymentStatus:"REFUND_ISSUED",cancellationDetails:{...b.cancellationDetails!,refundIssuedAt:new Date().toISOString(),attention:null},updatedAt:new Date()}).where(and(eq(bookings.id,b.id),eq(bookings.paymentStatus,"REFUND_PENDING"),eq(bookings.refund,String(amount.amount)),eq(bookings.refundCurrency,amount.currency))).returning();
   if(updated){await db().insert(bookingEvents).values({id:randomUUID(),bookingId:b.id,status:updated.status,paymentStatus:updated.paymentStatus});try{await notifyCancellation(updated)}catch{}}
  }else if(b.paymentStatus!=="REFUND_ISSUED"){await reconcileCancellation(b);throw new AppError("SERVICE_UNAVAILABLE",503)}
 }else {
  const update=await reconcileCancellation(b, event.event_name==="flight.book.cancelled"||event.event_name==="booking.cancel");
  // If a concurrent read held the lease, do not acknowledge a corrected amount until the
  // provider GET agrees (or a later webhook / cron can retry). An event alone never proves payment.
  if(event.event_name==="flight.book.cancelled"&&b.paymentStatus!=="REFUND_ISSUED"){
   const reported=validMoney(r?.refund_amount??r?.amountRefunded,r?.currency,{amount:Number(b.price),currency:b.currency});
   const actual=update.cancellationDetails?.final?.refund;
   if(reported&&(!actual||actual.amount!==reported.amount||actual.currency!==reported.currency))throw new AppError("SERVICE_UNAVAILABLE",503);
  }
 }
 await remember();
 return {ok:true};
}
