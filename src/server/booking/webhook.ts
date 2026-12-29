import {timingSafeEqual,randomUUID} from "node:crypto";
import {and,eq} from "drizzle-orm";
import {db} from "@/database/db";
import {bookings,bookingEvents,providerWebhookEvents} from "@/database/schema";
import {config} from "@/config/env";
import {AppError} from "../errors";
import {reconcileCancellation} from "./cancellation";
import {validMoney} from "./cancellation-model";
import {notifyCancellation} from "../email/cancellation";
function equal(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
export async function cancellationWebhook(req:Request){
 const token=process.env.NUITEE_WEBHOOK_TOKEN;if(!token||token.length<32)throw new AppError("SERVICE_UNAVAILABLE",503);
 if(!equal(req.headers.get("authorization")??"",token))throw new AppError("ACCESS_DENIED",403);
 const raw=await req.text();if(raw.length>100000)throw new AppError("INVALID_INPUT",413);
 let event:any;try{event=JSON.parse(raw)}catch{throw new AppError("INVALID_INPUT")}
 if(typeof event.event_id!=="string"||event.event_id.length>200||typeof event.sandbox!=="boolean"||event.sandbox!==config().sandbox)throw new AppError("INVALID_INPUT");
 const allowed=["flight.book.cancelled","booking.cancel","booking.refund","booking.cancel_error"];
 if(!allowed.includes(event.event_name))return {ok:true};
 const [seen]=await db().select().from(providerWebhookEvents).where(eq(providerWebhookEvents.id,event.event_id));if(seen)return {ok:true};
 const decode=(v:any)=>typeof v==="string"?JSON.parse(v):v;
 let request:any,response:any;try{request=decode(event.request);response=decode(event.response)}catch{throw new AppError("INVALID_INPUT")}
 const r=response?.data??response;
 const pid=request?.bookingId??r?.bookingId??r?.booking?.bookingId;
 if(request?.bookingId&&r?.bookingId&&request.bookingId!==r.bookingId)throw new AppError("INVALID_INPUT");
 if(typeof pid!=="string"||pid.length>200)throw new AppError("INVALID_INPUT");
 const [b]=await db().select().from(bookings).where(eq(bookings.providerId,pid));
 if(!b||!["CANCEL_PENDING","CANCELLED"].includes(b.status))return {ok:true};
 if(event.event_name==="booking.refund"){
  // Only an authenticated, matching hotel refund issuance event is settlement evidence.
  const final=b.cancellationDetails?.final;
  const amount=validMoney(r?.refund_amount,r?.currency,{amount:Number(b.price),currency:b.currency});
  if(b.kind==="hotels"&&b.status==="CANCELLED"&&final?.refund&&amount&&amount.amount>0&&amount.amount===final.refund.amount&&final.destination==="original_payment"&&b.paymentStatus==="REFUND_PENDING"){
   const [updated]=await db().update(bookings).set({paymentStatus:"REFUND_ISSUED",cancellationDetails:{...b.cancellationDetails!,refundIssuedAt:new Date().toISOString(),attention:null},updatedAt:new Date()}).where(and(eq(bookings.id,b.id),eq(bookings.paymentStatus,"REFUND_PENDING"),eq(bookings.refund,String(amount.amount)),eq(bookings.refundCurrency,amount.currency))).returning();
   if(updated){await db().insert(bookingEvents).values({id:randomUUID(),bookingId:b.id,status:updated.status,paymentStatus:updated.paymentStatus});try{await notifyCancellation(updated)}catch{}}
  }else if(b.paymentStatus!=="REFUND_ISSUED"){await reconcileCancellation(b);throw new AppError("SERVICE_UNAVAILABLE",503)}
 }else await reconcileCancellation(b);
 await db().insert(providerWebhookEvents).values({id:event.event_id}).onConflictDoNothing();
 return {ok:true};
}
