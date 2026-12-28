"use client";
export async function api<T=any>(path:string,body?:unknown):Promise<T>{
 const r=await fetch("/api/"+path,{method:body===undefined?"GET":"POST",headers:body===undefined?{}:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
 let j:any;try{j=await r.json()}catch{throw new Error("UNAVAILABLE")}
 if(!r.ok||j.error)throw new Error(j.error??"UNAVAILABLE");return j
}
