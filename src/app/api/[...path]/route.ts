import {z} from "zod";
import {searchSchema,checkoutSchema} from "@/server/providers/nuitee/validation";
import {search,airports} from "@/server/providers/nuitee/search";
import {AppError,errorResponse} from "@/server/errors";
import {authorizePreview,previewAuthorized,session,customerIdentity,checkOrigin,hash} from "@/server/security/session";
import {limit} from "@/server/security/rate-limit";
import {exchangeRates} from "@/server/pricing/fx";
import {prebook,paymentSession,finalize,listBookings,ownedBooking,publicBooking,verifyOffer,cancelQuote,cancel,refresh,reconcile} from "@/server/booking/service";
import {requestCode,verifyCode} from "@/server/security/customer";
import {config} from "@/config/env";
import {adminLogin,adminDashboard,adminAuthorized} from "@/server/security/admin";
import {db} from "@/database/db";
import {bookings} from "@/database/schema";
import {eq} from "drizzle-orm";
export const dynamic="force-dynamic";
const ok=(payload:unknown)=>Response.json(payload,{headers:{"Cache-Control":"no-store"}});
const id=z.uuid();
async function input(req:Request){const text=await req.text();if(text.length>100_000)throw new AppError("INVALID_INPUT",413);try{return JSON.parse(text)}catch{throw new AppError("INVALID_INPUT")}}
function parse<T>(schema:z.ZodType<T>,raw:unknown){const result=schema.safeParse(raw);if(!result.success)throw new AppError("INVALID_INPUT");return result.data}
async function dispatch(req:Request,context:{params:Promise<{path:string[]}>}){
 try{
  const path=(await context.params).path.join("/");const m=req.method;
  if(m==="POST")checkOrigin(req);
  if(path==="access"&&m==="POST"){const body=parse(z.object({code:z.string().min(1).max(200)}),await input(req));await limit("access:"+(req.headers.get("cf-connecting-ip")??"local"),10,300);await authorizePreview(body.code);return ok({ok:true})}
  if(!await previewAuthorized())throw new AppError("ACCESS_DENIED",403);
  const owner=await session();const customer=await customerIdentity();
  await limit("api:"+owner,100,60);
  if(path==="status"&&m==="GET"){const c=config();return ok({flights:c.FLIGHTS_ENABLED==="true",hotels:c.HOTELS_ENABLED==="true",adventures:false,email:!!(c.RESEND_API_KEY&&c.EMAIL_FROM)})}
  if(path==="rates"&&m==="GET"){const r=await exchangeRates();return ok({rates:r.rates,updated:r.updated})}
  if(path==="airports"&&m==="GET"){await limit("airport:"+owner,20,60);const q=parse(z.string().trim().min(2).max(60),new URL(req.url).searchParams.get("q"));return ok({airports:await airports(q)})}
  if(path==="search"&&m==="POST"){await limit("search:"+owner,8,60);return ok({offers:await search(parse(searchSchema,await input(req)),owner)})}
  if(path==="verify"&&m==="POST"){const {offerToken}=parse(z.object({offerToken:z.string().max(20000)}),await input(req));return ok(await verifyOffer(offerToken,owner))}
  if(path==="checkout"&&m==="POST"){await limit("checkout:"+owner,5,300);return ok(await prebook(parse(checkoutSchema,await input(req)),owner))}
  if(path==="payment"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await paymentSession(bookingId,owner))}
  if(path==="finalize"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await finalize(bookingId,owner))}
  if(path==="bookings"&&m==="GET")return ok({bookings:await listBookings(owner,customer?.emailHash)});
  if(path==="booking"&&m==="GET"){const bookingId=parse(id,new URL(req.url).searchParams.get("id"));return ok(publicBooking(await ownedBooking(bookingId,owner,customer?.emailHash)))}
  if(path==="refresh"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await refresh(bookingId,owner,customer?.emailHash))}
  if(path==="cancel-quote"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await cancelQuote(bookingId,owner,customer?.emailHash))}
  if(path==="cancel"&&m==="POST"){const {bookingId,token}=parse(z.object({bookingId:id,token:z.uuid()}),await input(req));return ok(await cancel(bookingId,token,owner,customer?.emailHash))}
  if(path==="otp"&&m==="POST"){await limit("otp:"+owner,3,300);const b=parse(z.object({email:z.email().transform(s=>s.toLowerCase()),language:z.enum(["ar","en"])}),await input(req));await requestCode(b.email,b.language);return ok({ok:true})}
  if(path==="otp-verify"&&m==="POST"){await limit("otp-verify:"+owner,10,300);const b=parse(z.object({email:z.email().transform(s=>s.toLowerCase()),code:z.string().regex(/^\d{6}$/)}),await input(req));await verifyCode(b.email,b.code);return ok({ok:true})}
  if(path==="admin/login"&&m==="POST"){const b=parse(z.object({access:z.string().min(20).max(200),otp:z.string().regex(/^\d{6}$/)}),await input(req));await limit("admin-ip:"+(req.headers.get("cf-connecting-ip")??"local"),8,300);await adminLogin(b.access,b.otp,owner);return ok({ok:true})}
  if(path==="admin/dashboard"&&m==="GET")return ok(await adminDashboard(owner));
  if(path==="admin/reconcile"&&m==="POST"){if(!await adminAuthorized(owner))throw new AppError("ACCESS_DENIED",403);const {bookingId}=parse(z.object({bookingId:id}),await input(req));await limit("admin-reconcile:"+owner,8,60);const [row]=await db().select().from(bookings).where(eq(bookings.id,bookingId));if(!row)throw new AppError("NOT_FOUND",404);return ok(await reconcile(row))}
  throw new AppError("NOT_FOUND",404)
 }catch(error){return errorResponse(error)}
}
export const GET=dispatch;
export const POST=dispatch;
