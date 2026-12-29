import {renderBookingEmail,type ReceiptBooking,type ReceiptDetails,type NotificationKind} from "./receipt";
export type {ReceiptDetails} from "./receipt";
import {config} from "@/config/env";
import {AppError} from "../errors";
import {db} from "@/database/db";
import {emailEvents} from "@/database/schema";
import {eq} from "drizzle-orm";
export async function sendEmail(to:string,subject:string,text:string,idempotencyKey:string){
 const c=config();if(!c.RESEND_API_KEY||!c.EMAIL_FROM)throw new AppError("EMAIL_UNAVAILABLE",503);
 const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+c.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},body:JSON.stringify({from:c.EMAIL_FROM,to:[to],subject,text}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new AppError("EMAIL_UNAVAILABLE",503);
}
export async function bookingNotification(b:ReceiptBooking,d:ReceiptDetails,kind:NotificationKind){
 if(kind==="pending"){
  if(b.paymentStatus!=="VERIFYING"||!["BOOKING_PENDING","CONFIRMED"].includes(b.status)||!b.reference)return false;
 }else if(b.paymentStatus!=="CONFIRMED"||!["BOOKING_PENDING","CONFIRMED"].includes(b.status)||kind==="confirmation"&&b.status!=="CONFIRMED")return false;
 return deliverNotification(b.id,d,kind,renderBookingEmail(b,d,kind));
}
export async function deliverNotification(id:string,d:ReceiptDetails,kind:string,message:{subject:string;text:string}){
 const key=kind+"/"+id;
 const [event]=await db().insert(emailEvents).values({key,bookingId:id,status:"SENDING"}).onConflictDoUpdate({target:emailEvents.key,set:{status:"SENDING"},where:eq(emailEvents.status,"NEEDS_RETRY")}).returning();
 if(!event)return false;
 if(config().sandbox){const label=d.language==="ar"?"اختبار فقط — لم يتم إصدار تذكرة فعلية.":"Sandbox test only — no real ticket issued.";message.subject=(d.language==="ar"?"[تجريبي] ":"[TEST] ")+message.subject;message.text=label+"\n\n"+message.text;}
 try{await sendEmail(d.contact.email,message.subject,message.text,key);await db().update(emailEvents).set({status:"SENT"}).where(eq(emailEvents.key,key));return true}
 catch{await db().update(emailEvents).set({status:"NEEDS_RETRY"}).where(eq(emailEvents.key,key));return false}
}
