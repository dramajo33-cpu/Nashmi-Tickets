import {config} from "@/config/env";
import {AppError} from "../../errors";
export async function provider(path:string,body?:unknown,options:{bookingHost?:boolean;method?:string}={}):Promise<any>{
 const s=config();
 if(!s.NUITEE_API_KEY)throw new AppError("NOT_CONFIGURED",503);
 const host=options.bookingHost?"https://book.liteapi.travel/v3.0":"https://api.liteapi.travel/v3.0";
 let r:Response;
 try{r=await fetch(host+path,{method:options.method??(body===undefined?"GET":"POST"),headers:{"X-API-Key":s.NUITEE_API_KEY,accept:"application/json","Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(65000)})}catch{throw new AppError("PROVIDER_TIMEOUT",504)}
 if(!r.ok){console.warn("provider_error",r.status,path.split("/").slice(0,3).join("/"));throw new AppError(r.status===403||r.status===401?"SERVICE_UNAVAILABLE":r.status===429?"RATE_LIMIT":r.status===400||r.status===404||r.status===409?"OFFER_UNAVAILABLE":"PROVIDER_UNAVAILABLE",r.status===429?429:r.status>=500?502:409)}
 const j=await r.json();if(j.error)throw new AppError("OFFER_UNAVAILABLE",409);
 return j;
}
