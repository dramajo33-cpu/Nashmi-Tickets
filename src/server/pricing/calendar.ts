import {and,eq,inArray,lt} from "drizzle-orm";
import {calendarPrices} from "@/database/schema";
import {db} from "@/database/db";
import {config} from "@/config/env";
import {getSettings} from "@/server/admin/settings";
import {lowestCalendarPrice} from "@/server/providers/nuitee/search";
import type {SearchInput} from "@/server/providers/nuitee/validation";
import {hash} from "@/server/security/session";
import {limit} from "@/server/security/rate-limit";
import {AppError} from "@/server/errors";
import type {Money} from "./money";
export type CalendarQuote={status:"PRICE"|"NO_OFFER"|"LOADING"|"ERROR"|"MISSING";price?:Money};
// Display currency/language do not change the provider's USD quote.
export function calendarIdentity(input:SearchInput,markup:number,sandbox:boolean){
 const {currency:_,language:__,...rest}=input;
 return JSON.stringify([sandbox,markup,Object.entries(rest).sort(([a],[b])=>a.localeCompare(b))]);
}
function key(input:SearchInput,markup:number){return hash("calendar:"+calendarIdentity(input,markup,config().sandbox))}
const ttl=()=>new Date(Date.now()+15*60_000);
function quote(row:typeof calendarPrices.$inferSelect|undefined):CalendarQuote{
 if(!row||row.expiresAt<=new Date())return {status:"MISSING"};
 if(row.status==="PRICE"&&row.amount!==null&&row.currency)return {status:"PRICE",price:{amount:Number(row.amount),currency:row.currency}};
 return {status:row.status as CalendarQuote["status"]};
}
export async function lookupCalendar(inputs:SearchInput[]){
 const {value:c}=await getSettings();const keys=inputs.map(i=>key(i,c.markup));
 const rows=keys.length?await db().select().from(calendarPrices).where(inArray(calendarPrices.key,keys)):[];
 const byKey=new Map(rows.map(r=>[r.key,r]));return {quotes:keys.map(k=>quote(byKey.get(k))),canLoad:config().sandbox};
}
export async function recordCalendar(input:SearchInput,price:Money|null,markup:number){
 if(input.kind==="adventures")return;
 const k=key(input,markup),v={status:price?"PRICE":"NO_OFFER",amount:price?String(price.amount):null,currency:price?.currency??null,claim:null,expiresAt:ttl()};
 await db().insert(calendarPrices).values({key:k,...v}).onConflictDoUpdate({target:calendarPrices.key,set:v});
}
export async function fetchCalendar(input:SearchInput,owner:string):Promise<CalendarQuote>{
 if(!config().sandbox)throw new AppError("SERVICE_UNAVAILABLE",409);
 if(input.kind==="adventures")throw new AppError("SERVICE_UNAVAILABLE",409);
 const {value:c}=await getSettings();if(!c[input.kind]||!c.currencies.includes(input.currency))throw new AppError("SERVICE_UNAVAILABLE",409);
 const k=key(input,c.markup),claim=crypto.randomUUID(),now=new Date(),placeholder={status:"LOADING",amount:null,currency:null,claim,expiresAt:new Date(Date.now()+120_000)};
 const claimed=await db().insert(calendarPrices).values({key:k,...placeholder}).onConflictDoUpdate({target:calendarPrices.key,set:placeholder,where:lt(calendarPrices.expiresAt,now)}).returning({key:calendarPrices.key});
 if(!claimed.length){const [row]=await db().select().from(calendarPrices).where(eq(calendarPrices.key,k));return quote(row)}
 try{
  // Ordinary search endpoints only. No paid calendar/price-index calls.
  await limit("calendar:owner:"+owner,60,3600);await limit("calendar:global:"+now.toISOString().slice(0,10),60,86400);
  const price=await lowestCalendarPrice(input,c),status=price?"PRICE":"NO_OFFER";
  await db().update(calendarPrices).set({status,amount:price?String(price.amount):null,currency:price?.currency??null,claim:null,expiresAt:ttl()}).where(and(eq(calendarPrices.key,k),eq(calendarPrices.claim,claim)));
  return {status,price:price??undefined};
 }catch(e){await db().update(calendarPrices).set({status:"ERROR",claim:null,expiresAt:new Date(Date.now()+60_000)}).where(and(eq(calendarPrices.key,k),eq(calendarPrices.claim,claim)));throw e}
}
