import {cookies} from "next/headers";
import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import {config} from "@/config/env";
import {AppError} from "../errors";
import {sign,unsign,hash} from "./session";
import {limit} from "./rate-limit";
import {db} from "@/database/db";
import {bookings} from "@/database/schema";
import {desc} from "drizzle-orm";
function bytes(base32:string){let bits=0,value=0;const out:number[]=[];for(const c of base32){const index="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c);if(index<0)throw new Error("INVALID_SECRET");value=(value<<5)|index;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8}}return Buffer.from(out)}
export function totp(secret:string,step:number){
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));const digest=createHmac("sha1",bytes(secret)).update(counter).digest();const offset=digest[digest.length-1]&15;return ((digest.readUInt32BE(offset)&0x7fffffff)%1000000).toString().padStart(6,"0")
}
function eq(a:string,b:string){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
export async function adminLogin(access:string,otp:string,owner:string){
 const c=config();if(!c.ADMIN_ACCESS_HASH||!c.ADMIN_TOTP_SECRET)throw new AppError("ADMIN_UNAVAILABLE",503);
 await limit("admin-auth:"+owner,5,300); // session and IP are restricted by preview gate
 const actual=createHash("sha256").update(access).digest("hex");
 const step=Math.floor(Date.now()/30000);const matched=[step-1,step,step+1].find(s=>eq(totp(c.ADMIN_TOTP_SECRET!,s),otp));
 if(!eq(actual,c.ADMIN_ACCESS_HASH.toLowerCase())||matched===undefined)throw new AppError("ACCESS_DENIED",403);
 await limit("admin-totp:"+matched,1,100);
 let payload=JSON.stringify({owner,expires:Date.now()+30*60000,configHash:hash(c.ADMIN_ACCESS_HASH+":"+c.ADMIN_TOTP_SECRET)});
 (await cookies()).set("nt_admin",sign(payload),{httpOnly:true,secure:c.APP_URL.startsWith("https://"),sameSite:"strict",path:"/",maxAge:1800});
}
export async function adminAuthorized(owner:string){
 const c=config();if(!c.ADMIN_ACCESS_HASH||!c.ADMIN_TOTP_SECRET)return false;
 try{const p=JSON.parse(unsign((await cookies()).get("nt_admin")?.value)??"null");return !!p&&p.owner===owner&&p.expires>Date.now()&&p.configHash===hash(c.ADMIN_ACCESS_HASH+":"+c.ADMIN_TOTP_SECRET)}catch{return false}
}
export async function adminDashboard(owner:string){
 if(!await adminAuthorized(owner))throw new AppError("ACCESS_DENIED",403);
 const list=await db().select({id:bookings.id,kind:bookings.kind,status:bookings.status,paymentStatus:bookings.paymentStatus,ticketStatus:bookings.ticketStatus,reference:bookings.reference,price:bookings.price,currency:bookings.currency,refund:bookings.refund,createdAt:bookings.createdAt}).from(bookings).orderBy(desc(bookings.createdAt)).limit(200);
 const totals:Record<string,{confirmed:number;amount:number;pending:number}>={};
 for(const r of list){const t=totals[r.currency]??={confirmed:0,amount:0,pending:0};if(r.status==="CONFIRMED"&&r.paymentStatus==="CONFIRMED"){t.confirmed++;t.amount+=Number(r.price)}else if(["BOOKING_PENDING","CANCEL_PENDING","PAYMENT_PENDING"].includes(r.status))t.pending++}
 return {bookings:list,totals,markup:config().MARKUP_PERCENT,flights:config().FLIGHTS_ENABLED==="true",hotels:config().HOTELS_ENABLED==="true",adventures:false}
}
