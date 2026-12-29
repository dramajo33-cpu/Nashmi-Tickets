import type {CalendarQuote} from "@/server/pricing/calendar";
import type {SearchInput} from "@/server/providers/nuitee/validation";

export type CalendarEntry={day:string;input:SearchInput};
export type CalendarLookup={quotes:CalendarQuote[];canLoad:boolean};
type Result="complete"|"cached"|"partial"|"limited"|"cancelled";
type LoaderOptions={
 entries:CalendarEntry[];
 selected:string;
 signal:AbortSignal;
 lookup:(inputs:SearchInput[])=>Promise<CalendarLookup>;
 fetchDay:(input:SearchInput)=>Promise<CalendarQuote>;
 onQuote:(entry:CalendarEntry,quote:CalendarQuote)=>void;
 sleep?:(ms:number,signal:AbortSignal)=>Promise<void>;
};
const terminal=(quote:CalendarQuote|undefined)=>quote?.status==="PRICE"||quote?.status==="NO_OFFER";
const message=(e:unknown)=>e instanceof Error?e.message:"UNAVAILABLE";
function pause(ms:number,signal:AbortSignal):Promise<void>{
 return new Promise(resolve=>{if(signal.aborted){resolve();return}const done=()=>{clearTimeout(timer);signal.removeEventListener("abort",done);resolve()};const timer=setTimeout(done,ms);signal.addEventListener("abort",done,{once:true})});
}

/** One visible month: cached rates first, then bounded real Sandbox searches, automatically.
 * Switching month, route, or closing the dialog cancels the remaining queue. */
export async function loadCalendarMonth({entries,selected,signal,lookup,fetchDay,onQuote,sleep=pause}:LoaderOptions):Promise<Result>{
 const state=new Map<string,CalendarQuote>();
 const publish=(entry:CalendarEntry,quote:CalendarQuote)=>{if(!signal.aborted){state.set(entry.day,quote);onQuote(entry,quote)}};
 const sync=async()=>{const result=await lookup(entries.map(e=>e.input));if(!signal.aborted)entries.forEach((e,i)=>publish(e,result.quotes[i]??{status:"MISSING"}));return result.canLoad};
 if(signal.aborted||!entries.length)return signal.aborted?"cancelled":"complete";
 let canLoad:boolean;
 try{canLoad=await sync()}catch(e){
  if(signal.aborted)return "cancelled";if(message(e)==="RATE_LIMIT")return "limited";
  await sleep(600,signal);if(signal.aborted)return "cancelled";
  try{canLoad=await sync()}catch(e){return signal.aborted?"cancelled":message(e)==="RATE_LIMIT"?"limited":"partial"}
 }
 if(signal.aborted)return "cancelled";
 if(!canLoad)return "cached";
 let limited=false,consecutiveFailures=0,stopped=false;
 // A selected date is useful immediately; fill the rest in chronological order.
 const pending=entries.filter(e=>state.get(e.day)?.status==="MISSING").sort((a,b)=>a.day===selected?-1:b.day===selected?1:a.day.localeCompare(b.day));
 let cursor=0;
 async function worker(){
  while(!signal.aborted&&!stopped&&cursor<pending.length){
   const e=pending[cursor++];publish(e,{status:"LOADING"});
   try{
    let quote:CalendarQuote;
    try{quote=await fetchDay(e.input)}catch(error){
     // Retry a transient transport failure once. The server claim prevents a duplicate provider call.
     if(signal.aborted||message(error)!=="UNAVAILABLE")throw error;
     await sleep(1200,signal);if(signal.aborted)return;quote=await fetchDay(e.input);
    }
    publish(e,quote);consecutiveFailures=0;
   }catch(error){
    if(signal.aborted)return;publish(e,{status:"ERROR"});
    if(message(error)==="RATE_LIMIT"){limited=true;stopped=true}
    else if(++consecutiveFailures>=3){stopped=true}
   }
  }
 }
 await Promise.all([worker(),worker()]);
 if(signal.aborted)return "cancelled";
 if(limited)return "limited";
 // A second visitor or interrupted previous request can already own a date's claim.
 // Read its progress from the shared cache without issuing another provider query.
 for(const delay of [1500,3000,6000]){
  if(![...state.values()].some(q=>q.status==="LOADING"))break;
  await sleep(delay,signal);if(signal.aborted)return "cancelled";
  try{await sync()}catch(e){if(message(e)==="RATE_LIMIT")return "limited";break}
 }
 return signal.aborted?"cancelled":entries.every(e=>terminal(state.get(e.day)))?"complete":"partial";
}
