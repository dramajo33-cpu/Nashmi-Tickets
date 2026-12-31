import {withConfirmationEmail,withBookingConfirmationEmail} from "@/server/email/confirmation-status";
import {cancellationWebhook} from "@/server/booking/webhook";
import {z} from "zod";
import {selectionSchema} from "@/server/booking/ancillaries";
import {searchSchema,checkoutSchema} from "@/server/providers/nuitee/validation";
import {search} from "@/server/providers/nuitee/search";
import {airports,countries,cities} from "@/server/providers/nuitee/destinations";
import {AppError,errorResponse} from "@/server/errors";
import {authorizePreview,previewAuthorized,session,customerIdentity,checkOrigin,hash} from "@/server/security/session";
import {limit} from "@/server/security/rate-limit";
import {exchangeRates} from "@/server/pricing/fx";
import {prebook,paymentSession,finalize,listBookings,ownedBooking,publicBooking,verifyOffer,cancelQuote,cancel,refresh,reconcile,getExtras,updateExtras,confirmExtras,reopenExtras} from "@/server/booking/service";
import {requestCode,verifyCode} from "@/server/security/customer";
import {config} from "@/config/env";
import {adminRoute} from "@/server/admin/routes";
import {publicSettings} from "@/server/admin/settings";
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
  if(path==="nuitee-webhook"&&m==="POST")return ok(await cancellationWebhook(req));
  if(m==="POST")checkOrigin(req);
  if(path==="access"&&m==="POST"){const body=parse(z.object({code:z.string().min(1).max(200)}),await input(req));await limit("access:"+(req.headers.get("cf-connecting-ip")??"local"),10,300);await authorizePreview(body.code);return ok({ok:true})}
  if(!await previewAuthorized())throw new AppError("ACCESS_DENIED",403);
  const owner=await session();const customer=await customerIdentity();
  await limit("api:"+owner,100,60);
  const ip=req.headers.get("cf-connecting-ip");if(ip&&config().PUBLIC_SITE_ENABLED==="true"){await limit("public-ip:"+ip,180,60);if(path==="search")await limit("public-search-ip:"+ip,24,60);if(path==="otp")await limit("public-otp-ip:"+ip,8,300);}
  if(path.startsWith("admin/"))return await adminRoute(req,path,owner);
  if(path==="public-settings"&&m==="GET")return ok(await publicSettings());
  if(path==="status"&&m==="GET"){const c=config(),s=await publicSettings();return ok({flights:s.flights,hotels:s.hotels,adventures:false,email:!!(c.RESEND_API_KEY&&c.EMAIL_FROM)})}
  if(path==="rates"&&m==="GET"){const r=await exchangeRates();return ok({rates:r.rates,updated:r.updated})}
  if(path==="airports"&&m==="GET"){await limit("airport:"+owner,35,60);const q=parse(z.string().trim().min(2).max(60),new URL(req.url).searchParams.get("q"));return ok({airports:await airports(q)})}
  if(path==="countries"&&m==="GET"){await limit("countries:"+owner,10,60);return ok({countries:await countries()})}
  if(path==="cities"&&m==="GET"){await limit("cities:"+owner,20,60);const country=parse(z.string().regex(/^[A-Z]{2}$/),new URL(req.url).searchParams.get("country"));return ok({cities:await cities(country)})}
  if(path==="search"&&m==="POST"){await limit("search:"+owner,8,60);const query=parse(searchSchema,await input(req));const {offers}=await search(query,owner);return ok({offers})}
  if(path==="verify"&&m==="POST"){const {offerToken}=parse(z.object({offerToken:z.string().max(20000)}),await input(req));return ok(await verifyOffer(offerToken,owner))}
  if(path==="checkout"&&m==="POST"){await limit("checkout:"+owner,5,300);return ok(await prebook(parse(checkoutSchema,await input(req)),owner))}
  if(path==="flight-extras"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await getExtras(bookingId,owner))}
  if(path==="flight-extras-update"&&m==="POST"){await limit("extras:"+owner,8,300);const b=parse(z.object({bookingId:id,version:z.number().int().nonnegative(),selected:selectionSchema}),await input(req));return ok(await updateExtras(b.bookingId,owner,b.version,b.selected))}
  if(path==="flight-extras-confirm"&&m==="POST"){const b=parse(z.object({bookingId:id,version:z.number().int().nonnegative()}),await input(req));return ok(await confirmExtras(b.bookingId,owner,b.version))}
  if(path==="flight-extras-reopen"&&m==="POST"){const {bookingId,revision}=parse(z.object({bookingId:id,revision:z.string().length(64)}),await input(req));return ok(await reopenExtras(bookingId,owner,revision))}
  if(path==="payment"&&m==="POST"){const {bookingId,revision}=parse(z.object({bookingId:id,revision:z.string().length(64)}),await input(req));return ok(await paymentSession(bookingId,owner,revision))}
  if(path==="finalize"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await withBookingConfirmationEmail(await finalize(bookingId,owner)))}
  if(path==="bookings"&&m==="GET")return ok({bookings:await withConfirmationEmail(await listBookings(owner,customer?.emailHash))});
  if(path==="booking"&&m==="GET"){const bookingId=parse(id,new URL(req.url).searchParams.get("id"));return ok(await withBookingConfirmationEmail(publicBooking(await ownedBooking(bookingId,owner,customer?.emailHash))))}
  if(path==="refresh"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await withBookingConfirmationEmail(await refresh(bookingId,owner,customer?.emailHash)))}
  if(path==="cancel-quote"&&m==="POST"){const {bookingId}=parse(z.object({bookingId:id}),await input(req));return ok(await cancelQuote(bookingId,owner,customer?.emailHash))}
  if(path==="cancel"&&m==="POST"){const {bookingId,token}=parse(z.object({bookingId:id,token:z.uuid(),confirm:z.literal(true)}),await input(req));return ok(await cancel(bookingId,token,owner,customer?.emailHash))}
  if(path==="otp"&&m==="POST"){await limit("otp:"+owner,3,300);const b=parse(z.object({email:z.email().transform(s=>s.toLowerCase()),language:z.enum(["ar","en"])}),await input(req));await requestCode(b.email,b.language);return ok({ok:true})}
  if(path==="otp-verify"&&m==="POST"){await limit("otp-verify:"+owner,10,300);const b=parse(z.object({email:z.email().transform(s=>s.toLowerCase()),code:z.string().regex(/^\d{6}$/)}),await input(req));await verifyCode(b.email,b.code);return ok({ok:true})}
  throw new AppError("NOT_FOUND",404)
 }catch(error){return errorResponse(error)}
}
export const GET=dispatch;
export const POST=dispatch;

