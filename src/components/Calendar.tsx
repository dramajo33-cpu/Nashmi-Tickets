"use client";
import {usePreferences} from "./Preferences";
import {useEffect,useMemo,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,CalendarDays,X,RefreshCw} from "lucide-react";
import type {Money} from "@/server/pricing/money";
import type {SearchInput} from "@/server/providers/nuitee/validation";
import type {CalendarQuote} from "@/server/pricing/calendar";
import {api} from "./api";
import {loadCalendarMonth,type CalendarLookup} from "./calendar-loader";

export type DateMode="start"|"end";
export const addDays=(d:string,n:number)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
export const nightsBetween=(a:string,b:string)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
export function calendarInput(input:SearchInput,mode:DateMode,day:string):SearchInput{
 if(input.kind==="flights")return mode==="end"?{...input,returnDate:day}:{...input,date:day,returnDate:input.returnDate?addDays(day,nightsBetween(input.date,input.returnDate)):undefined};
 if(input.kind==="hotels")return mode==="end"?{...input,checkout:day}:{...input,date:day,checkout:addDays(day,nightsBetween(input.date,input.checkout))};
 return {...input,date:day};
}
export function CalendarFields({start,end,min,onChange,hasEnd,hotel,input,route,description,selectedPrice}:{start:string;end:string;min:string;onChange:(start:string,end:string)=>void;hasEnd:boolean;hotel:boolean;input:SearchInput|null;route:string;description:string;selectedPrice?:Money}){
 const {t,format,display,lang,currency}=usePreferences();
 const [mode,setMode]=useState<DateMode|null>(null),[month,setMonth]=useState(start.slice(0,7)),[quotes,setQuotes]=useState<Record<string,CalendarQuote>>({}),[loading,setLoading]=useState(false),[message,setMessage]=useState("");
 const [chosen,setChosen]=useState<{key:string;price:Money}|null>(null);
 const activeRequest=useRef<AbortController|null>(null),closeRef=useRef<HTMLButtonElement>(null),lastTrigger=useRef<HTMLElement|null>(null);
 const startLabel=hotel?t("تاريخ الوصول","Check-in"):t("تاريخ الذهاب","Departure date"),endLabel=hotel?t("تاريخ المغادرة","Check-out"):t("تاريخ العودة","Return date");
 const minDate=mode==="end"?addDays(start,hotel?1:0):min;
 const maxDate=addDays(min,(hotel?330:320)-(mode==="start"&&hasEnd?Math.max(0,nightsBetween(start,end)):0));
 const first=new Date(month+"-01T12:00Z");
 const offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 const dates=useMemo(()=>Array.from({length:days},(_,i)=>month+"-"+String(i+1).padStart(2,"0")),[days,month]);
 const validDates=dates.filter(d=>d>=minDate&&d<=maxDate);
 const inputKey=JSON.stringify(input);
 const fareKey=(i:SearchInput|null)=>{if(!i)return "";const {language:_,currency:__,...r}=i;return JSON.stringify(r)};
 const shownPrice=selectedPrice??(chosen?.key===fareKey(input)?chosen.price:undefined);
 const context=JSON.stringify([inputKey,mode,month,minDate,maxDate]);
 // Read the already-cached selected fare on the search card. This never calls the travel provider.
 useEffect(()=>{if(mode||!input)return;let active=true;const timer=setTimeout(()=>{api<{quotes:CalendarQuote[]}>("calendar-prices",{inputs:[input]}).then(r=>{const p=r.quotes[0]?.price;if(active&&p)setChosen({key:fareKey(input),price:p})}).catch(()=>{})},250);return()=>{active=false;clearTimeout(timer)}},[inputKey,!!mode]);
 const stableInputs=useMemo(()=>input&&mode?dates.filter(d=>d>=minDate&&d<=maxDate).map(d=>calendarInput(input,mode,d)):[],[context,dates]);
 function dateText(d:string){return new Intl.DateTimeFormat(lang==="ar"?"ar-EG":"en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC",numberingSystem:"latn"}).format(new Date(d+"T12:00Z"))}
 function shortPrice(p:Money){const m=display(p);return new Intl.NumberFormat(lang==="ar"?"ar-JO":"en",{style:"currency",currency:m.currency,currencyDisplay:"narrowSymbol",maximumFractionDigits:0,minimumFractionDigits:0,numberingSystem:"latn"}).format(m.amount)}
 function open(m:DateMode){lastTrigger.current=document.activeElement as HTMLElement;setMode(m);setMonth((m==="start"?start:end).slice(0,7))}
 function close(){activeRequest.current?.abort();setMode(null);setLoading(false);lastTrigger.current?.focus()}
 useEffect(()=>{if(!mode)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";closeRef.current?.focus();const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"){close();return}if(e.key==="Tab"){const list=Array.from(document.querySelectorAll<HTMLButtonElement>(".nt-calendar-dialog button:not(:disabled)"));if(!list.length)return;const first=list[0],last=list[list.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}};document.addEventListener("keydown",esc);return()=>{document.body.style.overflow=old;document.removeEventListener("keydown",esc)}},[!!mode]);
 useEffect(()=>{
  setQuotes({});setLoading(false);setMessage("");
  if(!mode||!stableInputs.length)return;
  const controller=new AbortController();activeRequest.current=controller;
  const entries=stableInputs.map((q,i)=>({day:validDates[i],input:q}));
  setLoading(true);
  // A short delay avoids starting provider searches for months skipped through quickly.
  const timer=setTimeout(async()=>{
   const result=await loadCalendarMonth({
    entries,selected:mode==="start"?start:end,signal:controller.signal,
    lookup:inputs=>api<CalendarLookup>("calendar-prices",{inputs},controller.signal),
    fetchDay:q=>api<CalendarQuote>("calendar-price",q,controller.signal),
    onQuote:(entry,quote)=>{setQuotes(old=>({...old,[entry.day]:quote}));if(quote.price&&fareKey(entry.input)===fareKey(input))setChosen({key:fareKey(input),price:quote.price})}
   });
   if(controller.signal.aborted)return;
   setLoading(false);
   if(result==="limited")setMessage(t("بعض الأسعار غير متاحة مؤقتًا بسبب حد الطلبات.","Some prices are temporarily unavailable due to request limits."));
   else if(result==="partial")setMessage(t("تعذر جلب بعض الأسعار الآن.","Some prices could not be retrieved right now."));
  },200);
  return()=>{clearTimeout(timer);controller.abort();if(activeRequest.current===controller)activeRequest.current=null};
 },[context]);
 const available=Object.entries(quotes).filter(([d,q])=>q.price&&validDates.includes(d)).map(([,q])=>q.price!.amount);
 const cheapest=available.length?Math.min(...available):Infinity;
 function move(n:number){setMonth(new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+n,1)).toISOString().slice(0,7))}
 function select(d:string){if(mode&&input&&quotes[d]?.price)setChosen({key:fareKey(calendarInput(input,mode,d)),price:quotes[d].price!});if(mode==="start"){const duration=Math.max(hotel?1:0,nightsBetween(start,end));onChange(d,hasEnd?addDays(d,duration):end);if(hasEnd){setMode("end");setMonth(addDays(d,duration).slice(0,7))}else close()}else{onChange(start,d);close()}}
 const duration=Math.max(0,nightsBetween(start,end));
 return <>
  <div className={"nt-dates"+(!hasEnd?" single":"")}>
   <div className="nt-field"><label>{startLabel}</label><button className="nt-date-trigger" type="button" onClick={()=>open("start")}><span><b>{dateText(start)}</b>{shownPrice&&<small>{t("ابتداءً من","From")} {format(shownPrice)}</small>}</span><CalendarDays size={21}/></button></div>
   {hasEnd&&<div className="nt-field"><label>{endLabel}</label><button className="nt-date-trigger" type="button" onClick={()=>open("end")}><span><b>{dateText(end)}</b><small>{duration} {t("ليالٍ","nights")}</small></span><CalendarDays size={21}/></button></div>}
  </div>
  {mode&&<div className="nt-calendar-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><section className="nt-calendar-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-title">
   <div className="nt-calendar-header"><div><h2 id="calendar-title">{t("اختر","Choose")} {mode==="start"?startLabel:endLabel}</h2><p>{route} · {description} · {currency}</p></div><button ref={closeRef} type="button" className="nt-icon-button" aria-label={t("إغلاق","Close")} onClick={close}><X size={24}/></button></div>
   {hasEnd&&<div className="nt-calendar-range">{(["start","end"] as const).map(m=><button type="button" key={m} className={mode===m?"active":""} onClick={()=>{setMode(m);setMonth((m==="start"?start:end).slice(0,7))}}><small>{m==="start"?startLabel:endLabel}</small><b>{dateText(m==="start"?start:end)}</b></button>)}</div>}
   <div className="nt-calendar-explanation"><p><span className="nt-cheap-legend">{t("الأرخص","Lowest")}</span> {t("السعر الإجمالي الأقل للعروض المتاحة في ذلك اليوم، حسب اختيارك الحالي.","Lowest available total for each day, based on your current selection.")}</p><p>{t("الأسعار المتاحة مؤقتة وتُراجع عند البحث.","Available prices may change and are checked when you search.")}</p></div>
   <div className="nt-calendar-nav"><button type="button" disabled={month<=minDate.slice(0,7)} onClick={()=>move(-1)}><ChevronRight className="nt-prev" size={18}/>{t("الشهر السابق","Previous")}</button><button type="button" disabled={month>=maxDate.slice(0,7)} onClick={()=>move(1)}>{t("الشهر التالي","Next")}<ChevronLeft className="nt-next" size={18}/></button></div>
   <h3 className="nt-calendar-month">{new Intl.DateTimeFormat(lang==="ar"?"ar-EG":"en",{month:"long",year:"numeric",timeZone:"UTC",numberingSystem:"latn"}).format(first)}</h3>
   {loading&&<div className="nt-calendar-actions" role="status" aria-live="polite"><RefreshCw size={13} className="nt-spinning"/><small>{t("جارٍ تحميل الأسعار…","Loading prices…")}</small></div>}
   {message&&<p className="nt-calendar-message" role="status">{message}</p>}
   <div className="nt-calendar-days">{(lang==="ar"?["ن","ث","ر","خ","ج","س","ح"]:["Mo","Tu","We","Th","Fr","Sa","Su"]).map(d=><span className="nt-week" key={d}>{d}</span>)}{Array.from({length:offset},(_,i)=><span key={"blank"+i}/>)}{dates.map((d,i)=>{const q=quotes[d],p=q?.price,low=p&&p.amount===cheapest,selected=d===start||hasEnd&&d===end,inRange=hasEnd&&d>start&&d<end;return <button key={d} data-date={d} data-price={p?.amount} type="button" disabled={d<minDate||d>maxDate} className={[selected?"selected":"",inRange?"in-range":"",low?"cheapest":""].join(" ")} onClick={()=>select(d)} aria-label={dateText(d)+(p?" · "+format(p):"")}><b>{i+1}</b><small>{p?shortPrice(p):loading&&q?.status==="LOADING"?"…":"—"}</small></button>})}</div>
  </section></div>}
 </>
}
