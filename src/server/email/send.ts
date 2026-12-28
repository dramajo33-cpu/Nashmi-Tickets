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
export async function confirmation(id:string,to:string,reference:string,language:string){
 const key="confirmation/"+id;
 const [event]=await db().insert(emailEvents).values({key,bookingId:id,status:"SENDING"}).onConflictDoUpdate({target:emailEvents.key,set:{status:"SENDING"},where:eq(emailEvents.status,"NEEDS_RETRY")}).returning();
 if(!event)return;
 try{await sendEmail(to,language==="ar"?"تأكيد حجز Nashmi Tickets":"Nashmi Tickets booking confirmed",language==="ar"?"تم تأكيد حجزك. الرقم المرجعي: "+reference:"Your booking is confirmed. Reference: "+reference,key);await db().update(emailEvents).set({status:"SENT"}).where(eq(emailEvents.key,key))}
 catch{await db().update(emailEvents).set({status:"NEEDS_RETRY"}).where(eq(emailEvents.key,key))}
}
