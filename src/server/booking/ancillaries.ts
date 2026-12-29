import {AppError} from "../errors";
import {safe,money} from "../providers/nuitee/search";
import type {Money} from "../pricing/money";
import {z} from "zod";
export const selectionSchema=z.array(z.object({key:z.string().uuid(),passengerIndex:z.number().int().min(0).max(20),quantity:z.number().int().min(1).max(10)})).max(100);
export type Selection=z.infer<typeof selectionSchema>[number];
export type BagOption={key:string;serviceId:string;name:string;bagType:string;weight?:number;segmentKey?:string;passengerType:string;maxQuantity:number;price:Money};
export type ExtraState={options:BagOption[];passengerTypes:number[];selected:Selection[];version:number;expiresAt?:number};
export type ExtrasView=Omit<ExtraState,"options">&{options:Omit<BagOption,"serviceId">[]};
export function readCatalog(raw:any,currency:string,key:()=>string):BagOption[]{
 if(!Array.isArray(raw?.groups)){console.info("baggage_catalog",JSON.stringify({present:raw!=null,groupsArray:false}));return [];}
 const options:BagOption[]=[];const seen=new Set<string>();const rejected={group:0,service:0,passenger:0,currency:0,price:0};
 for(const g of raw.groups){
  if(g?.available===false||String(g?.category??g?.type).toLowerCase()!=="baggage"||!Array.isArray(g.services)){rejected.group++;continue;}
  for(const s of g.services){
   if(s?.available===false||typeof s?.serviceId!=="string"||seen.has(s.serviceId)||String(s.category??g.category??g.type).toLowerCase()!=="baggage"){rejected.service++;continue;}
   const passengerType=String(s.passengerType??"").toUpperCase();
   if(!["ALL","ADT","CHD","INF"].includes(passengerType)){rejected.passenger++;continue;}
   try{
    const price=money(s.pricing?.display?.amount,s.pricing?.display?.currency);
    if(price.currency!==currency){rejected.currency++;continue;}
    const bag=s.metadata?.baggage??{};const max=bag.maxQuantity??s.maxQuantity;
    options.push({key:key(),serviceId:s.serviceId,name:safe(s.name),bagType:safe(bag.bagType),segmentKey:safe(s.segmentKey??g.segmentKey)||undefined,passengerType,maxQuantity:Number.isInteger(max)&&max>0?Math.min(max,10):1,price,weight:typeof bag.weightKg==="number"&&Number.isFinite(bag.weightKg)&&bag.weightKg>0?bag.weightKg:undefined});
    seen.add(s.serviceId);
   }catch{rejected.price++;/* never expose unpriced services */}
  }
 }
 console.info("baggage_catalog",JSON.stringify({groups:raw.groups.length,accepted:options.length,rejected}));
 return options;
}
export function eligible(option:Pick<BagOption,"passengerType">,type:number){return option.passengerType==="ALL"||option.passengerType===["ADT","CHD","INF"][type]}
export function validateSelections(state:ExtraState,selected:Selection[]){
 const seen=new Set<string>();
 return selected.map(s=>{
  const option=state.options.find(x=>x.key===s.key),id=s.key+":"+s.passengerIndex;
  if(!option||seen.has(id)||!Number.isInteger(s.passengerIndex)||!Number.isInteger(s.quantity)||s.quantity<1||s.quantity>option.maxQuantity||s.passengerIndex<0||s.passengerIndex>=state.passengerTypes.length||!eligible(option,state.passengerTypes[s.passengerIndex]))throw new AppError("EXTRAS_INVALID",400);
  seen.add(id);return {serviceId:option.serviceId,passengerIndex:s.passengerIndex,quantity:s.quantity};
 })
}
export function publicExtras(state:ExtraState):ExtrasView{return {...state,options:state.options.map(({serviceId,...rest})=>rest)}}
export function sameSelections(a:Selection[],b:Selection[]){const str=(items:Selection[])=>items.map(x=>x.key+":"+x.passengerIndex+":"+x.quantity).sort().join(",");return str(a)===str(b)}
