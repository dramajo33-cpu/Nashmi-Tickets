import {z} from "zod";
import {config} from "@/config/env";
import {getSettings} from "@/server/admin/settings";
import {AppError} from "@/server/errors";
import {currencies} from "@/server/pricing/money";
import {provider} from "./client";

const day=z.iso.date().refine(d=>d>=new Date().toISOString().slice(0,10));
const locale=z.object({language:z.enum(["ar","en"]),currency:z.enum(currencies)});
const tourId=z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const categoryKey=z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/).refine(k=>!["constructor","prototype","__proto__"].includes(k));
export const experienceSearch=locale.extend({text:z.string().trim().min(2).max(100),date:day,offset:z.number().int().min(0).max(1000).default(0)}).strict();
export const experienceDetail=locale.extend({id:tourId}).strict();
export const experienceOptions=experienceDetail.extend({date:day,participants:z.record(categoryKey,z.number().int().min(1).max(30)).refine(v=>Object.keys(v).length>0&&Object.keys(v).length<=12&&Object.values(v).reduce((a,b)=>a+b,0)<=30)}).strict();

// Keep discovery disabled until a sandbox API key and explicit deployment flag are present.
// Never enable payments or the existing flight/hotel checkout from this surface.
export function experienceDiscoveryEnabled(){const c=config();return c.sandbox&&c.ADVENTURES_ENABLED==="true"}
async function gate(currency:string){if(!experienceDiscoveryEnabled())throw new AppError("SERVICE_UNAVAILABLE",503);const {value}=await getSettings();if(!value.currencies.includes(currency as typeof currencies[number]))throw new AppError("INVALID_INPUT")}
const text=z.string().max(40000);
const picture=z.object({url:z.url().refine(u=>u.startsWith("https://")),copyright:z.string().nullish()});
const price=z.object({amount:z.number().finite().nonnegative(),currency:z.string()});
const tour=z.object({id:tourId,title:z.string().trim().min(1).max(500),description:text.nullish(),placeDetails:text.nullish(),additionalInfo:text.nullish(),included:text.nullish(),excluded:text.nullish(),highlights:z.array(text).nullish(),pictures:z.array(picture).nullish(),overallRating:z.number().min(0).max(5).nullish(),numberOfRatings:z.number().int().nonnegative().nullish(),price:price.nullish(),priceDescription:text.nullish(),durations:z.array(z.object({value:z.number().positive(),unit:z.string().max(30)})).nullish(),availableLanguages:z.array(z.string().max(40)).nullish(),categories:z.array(z.object({id:z.number().int(),name:z.string().max(200)})).nullish()});
const availability=z.object({tourId,participantsRange:z.object({min:z.number().int().nonnegative(),max:z.number().int().positive()}).refine(r=>r.min<=r.max),categories:z.array(z.object({ticketCategory:categoryKey,name:z.string().min(1).max(200),ageRange:z.object({min:z.number().int().nonnegative(),max:z.number().int().nonnegative()}).nullish(),independentlyBookable:z.boolean()})),availableDates:z.array(z.object({date:z.iso.date(),hasDeal:z.boolean().optional()}))});
const options=z.object({tourId,date:z.iso.date(),currency:z.string(),options:z.array(z.object({optionId:tourId,title:z.string().min(1).max(500),slots:z.array(z.object({dateTime:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/),isAvailable:z.boolean(),pricing:z.object({totals:z.object({net:z.number().finite().nonnegative(),currency:z.string()})}).nullish()}))}))});
function read<T>(schema:z.ZodType<T>,raw:unknown):T{const p=schema.safeParse(raw);if(!p.success)throw new AppError("PROVIDER_UNAVAILABLE",502);return p.data}
export function normalizeTour(raw:unknown,currency:string){const t=read(tour,raw);return {...t,price:t.price?.currency===currency?t.price:undefined,pictures:t.pictures?.slice(0,8),description:t.description?.slice(0,12000)}}
export function normalizeAvailability(raw:unknown,id:number){const a=read(availability,raw);if(a.tourId!==id||new Set(a.categories.map(c=>c.ticketCategory)).size!==a.categories.length)throw new AppError("PROVIDER_UNAVAILABLE",502);return {...a,availableDates:a.availableDates.filter(d=>d.date>=new Date().toISOString().slice(0,10))}}
export function validateParticipants(a:ReturnType<typeof normalizeAvailability>,date:string,participants:Record<string,number>){
 const count=Object.values(participants).reduce((x,y)=>x+y,0);
 if(!a.availableDates.some(d=>d.date===date)||count<Math.max(a.participantsRange.min,1)||count>a.participantsRange.max||Object.keys(participants).some(k=>!a.categories.some(c=>c.ticketCategory===k))||!a.categories.some(c=>c.independentlyBookable&&(participants[c.ticketCategory]??0)>0))throw new AppError("INVALID_INPUT");
}
export function normalizeOptions(raw:unknown,query:z.infer<typeof experienceOptions>){const q=read(options,raw);if(q.tourId!==query.id||q.currency!==query.currency||q.date!==query.date)throw new AppError("PROVIDER_UNAVAILABLE",502);return q.options.map(o=>({id:o.optionId,title:o.title,slots:o.slots.flatMap(s=>s.isAvailable&&s.dateTime.startsWith(query.date+"T")&&s.pricing?.totals.currency===query.currency?[{dateTime:s.dateTime,price:{amount:s.pricing.totals.net,currency:q.currency}}]:[])})).filter(o=>o.slots.length)}
const localeParams=(input:z.infer<typeof locale>)=>new URLSearchParams({language:input.language,currency:input.currency});
export async function searchExperiences(input:z.infer<typeof experienceSearch>){
 await gate(input.currency);const q=localeParams(input);q.set("textSearch",input.text);q.set("dateRange[from]",input.date);q.set("dateRange[to]",input.date);q.set("pagination[limit]","12");q.set("pagination[offset]",String(input.offset));
 const r=await provider("/experiences/tours?"+q);const data=read(z.object({tours:z.array(z.unknown())}),r.data);
 return {tours:data.tours.map(t=>normalizeTour(t,input.currency)),hasMore:data.tours.length===12&&input.offset+12<=1000};
}
async function loadAvailability(input:z.infer<typeof experienceDetail>){const r=await provider("/experiences/tours/"+input.id+"/availability?"+new URLSearchParams({language:input.language}));return normalizeAvailability(r.data,input.id)}
export async function detailExperience(input:z.infer<typeof experienceDetail>){
 await gate(input.currency);const [r,a]=await Promise.all([provider("/experiences/tours/"+input.id+"?"+localeParams(input)),loadAvailability(input)]);const detail=normalizeTour(r.data,input.currency);if(detail.id!==input.id)throw new AppError("PROVIDER_UNAVAILABLE",502);return {tour:detail,availability:a};
}
export async function priceExperience(input:z.infer<typeof experienceOptions>){
 await gate(input.currency);const a=await loadAvailability(input);validateParticipants(a,input.date,input.participants);
 const r=await provider("/experiences/tours/"+input.id+"/booking-options",{language:input.language,currency:input.currency,date:input.date,participants:input.participants});
 return {options:normalizeOptions(r.data,input)};
}
export type ExperienceTour=ReturnType<typeof normalizeTour>;
export type ExperienceAvailability=ReturnType<typeof normalizeAvailability>;
export type ExperienceOption=ReturnType<typeof normalizeOptions>[number];
