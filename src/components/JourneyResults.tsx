"use client";
import {useState,useRef} from "react";
import {ArrowLeft,Luggage,Plane,SlidersHorizontal,X,Hotel,Ticket,CalendarDays,Sun,Moon} from "lucide-react";
import {allowanceText,bagLabel} from "./FlightDetails";
import {usePreferences} from "./Preferences";
import type {Offer,OfferSummary,Segment} from "@/server/providers/nuitee/types";

function legs(s:OfferSummary){
 const list=s.segments??[];
 const split=list.findIndex(seg=>seg.direction!==list[0].direction);
 return split>0?[list.slice(0,split),list.slice(split)]:list.length?[list]:[];
}
function Leg({list}:{list:Segment[]}){
 const {t,lang}=usePreferences(),a=list[0],z=list[list.length-1];
 const elapsed=(Date.parse(z.arrival)-Date.parse(a.departure))/60000;
 const duration=list.length===1?a.minutes:([a.departure,z.arrival].every(v=>/(?:Z|[+-]\d\d:\d\d)$/.test(v))&&elapsed>0?Math.round(elapsed):0);
 const date=(v:string)=>new Intl.DateTimeFormat(lang==="ar"?"ar-JO":"en-GB",{month:"short",day:"numeric",numberingSystem:"latn",timeZone:"UTC"}).format(new Date(v.slice(0,10)+"T12:00Z"));
 return <div className="jet-leg" dir="ltr">
 <div><b>{a.origin}</b><strong>{a.departure.slice(11,16)}</strong><small>{date(a.departure)}</small></div>
 <div className="jet-course"><small>{duration>0?Math.floor(duration/60)+"h "+duration%60+"m":list.length===1?a.flight:t("مع توقف","Connecting")}</small><i><Plane size={17} fill="currentColor"/></i><small>{list.length===1?t("مباشرة","Nonstop"):list.slice(1).map(s=>s.origin).join(" · ")}</small></div>
 <div><b>{z.destination}</b><strong>{z.arrival.slice(11,16)}</strong><small>{date(z.arrival)}</small></div>
 </div>
}
function Fare({item,select,best,more}:{item:Offer;select:(o:Offer)=>void;best:boolean;more:Offer[]}){
 const {format,t}=usePreferences(),o=item.summary,flight=o.kind==="flights";
 return <article className={"jet-ticket"+(flight?"":" jet-stay")}>
 {!flight&&o.image&&<img src={o.image} alt="" loading="lazy"/>}
 <div className="jet-ticket-body">
 <header><span>{flight?<Plane size={18}/>:<Hotel size={18}/>}</span><h3 dir="auto">{o.title}</h3>
 {best&&<small>{t("الأرخص","Lowest price")}</small>}</header>
 {flight?legs(o).map((list,i)=><Leg key={i} list={list}/>):<><p>{o.subtitle}</p><p><strong className="jet-stars">{"★".repeat(Math.max(0,Math.min(5,Math.round(o.stars||0))))}</strong> {o.board}</p>
 {o.fees?.filter(f=>!f.included).map((fee,i)=><small key={i}>{t("رسوم إضافية في الفندق","Additional property fee")} {fee.amount} {fee.currency}</small>)}</>}
 {flight&&!!o.baggage?.length&&<div className="jet-bags"><Luggage size={14}/>{Array.from(new Set(o.baggage.map(b=>bagLabel(b.type,t)+" · "+allowanceText(b,t)))).join(" / ")}</div>}
 <small className="jet-policy"><Ticket size={15}/>{o.refundable===true?t("قابل للاسترداد وفق الشروط","Refundable subject to terms"):o.refundable===false?t("تطبق قيود الاسترداد","Refund restrictions apply"):t("راجع شروط السعر","Review fare conditions")}</small>
 </div>
 <div className="jet-ticket-foot"><div><small>{t("السعر الإجمالي","Total price")}</small><b>{format(o.price)}</b></div>
 <button className="primary" onClick={()=>select(item)}>{flight?t("عرض تفاصيل الرحلة","View flight details"):t("اختيار العرض","Select offer")}</button></div>
 {more.length>0&&<details className="jet-rooms"><summary>{t("بقية عروض الفندق","Other room offers")} ({more.length})</summary>
 {more.map(option=><div key={option.token}>
 <strong dir="auto">{option.summary.subtitle}</strong><p>{option.summary.board} · {option.summary.refundable===true?t("قابل للاسترداد وفق الشروط","Refundable subject to terms"):option.summary.refundable===false?t("تطبق قيود الاسترداد","Refund restrictions apply"):t("راجع الشروط","Review terms")}</p>
 {option.summary.fees?.filter(f=>!f.included).map((fee,i)=><small key={i}>{t("رسوم إضافية في الفندق","Additional property fee")} {fee.amount} {fee.currency}</small>)}
 <div><b>{format(option.summary.price)}</b><button className="secondary" onClick={()=>select(option)}>{t("اختيار العرض","Select offer")}</button></div>
 </div>)}</details>}
 </article>
}
export function JourneyResults({offers,flight,route,edit,select}:{offers:Offer[];flight:boolean;route:string;edit:()=>void;select:(o:Offer)=>void}){
 const {format,t}=usePreferences(),dialog=useRef<HTMLDialogElement>(null);
 const [fast,setFast]=useState(false),[direct,setDirect]=useState(false),[flex,setFlex]=useState(false);
 const [cap,setCap]=useState(100),[depart,setDepart]=useState(-1),[arrive,setArrive]=useState(-1);
 const prices=offers.map(o=>o.summary.price.amount),lo=prices.length?Math.min(...prices):0,hi=prices.length?Math.max(...prices):0;
 const limit=cap===100?hi:lo+(hi-lo)*cap/100;
 const period=(time:string|undefined)=>Math.floor(Number(time?.slice(11,13))/6);
 const sorted=offers.filter(({summary:s})=>{
  const first=legs(s)[0];
  return s.price.amount<=limit&&(!flex||s.refundable===true)&&(!direct||s.stops===0)&&
    (depart<0||period(first?.[0]?.departure)===depart)&&(arrive<0||period(first?.at(-1)?.arrival)===arrive);
 }).sort(({summary:a},{summary:b})=>fast?(a.minutes??Infinity)-(b.minutes??Infinity):a.price.amount-b.price.amount);
 // Group by supplier property ID only, retaining the exact token for each room rate.
 const groups=new Map<string,Offer[]>();
 for(const o of sorted){
  const key=flight||!o.summary.hotelId?o.token:o.summary.hotelId;
  const group=groups.get(key);
  if(group)group.push(o);else groups.set(key,[o]);
 }
 const first=offers[0]?.summary;
 function reset(){setDirect(false);setFlex(false);setCap(100);setDepart(-1);setArrive(-1);setFast(false)}
 const controls=<><button aria-pressed={!fast} onClick={()=>setFast(false)}>{t("الأرخص","Cheapest")}</button>
 {flight&&<><button aria-pressed={fast} onClick={()=>setFast(true)}>{t("الأسرع","Fastest")}</button><button aria-pressed={direct} onClick={()=>setDirect(!direct)}>{t("مباشرة فقط","Direct only")}</button></>}
 <button aria-pressed={flex} onClick={()=>setFlex(!flex)}>{t("قابلة للاسترداد","Refundable")}</button></>;
 return <section className="jet-results">
 <div className="jet-results-inner">
 <div className="jet-tools"><button onClick={edit}><ArrowLeft size={17}/>{t("تعديل البحث","Edit search")}</button><h1>{flight?t("نتائج الرحلات","Flight results"):t("نتائج الفنادق","Hotel results")}</h1>
 <button onClick={()=>dialog.current?.showModal()}><SlidersHorizontal size={17}/>{t("تصفية","Filter")}</button></div>
 <div className="jet-route" dir={flight?"ltr":"auto"}>{flight?<><b>{route.split(" ")[0]}</b><span className="jet-course"><i><Plane size={19} fill="currentColor"/></i></span><b>{route.split(" ").at(-1)}</b></>:route}</div>
 <p>{sorted.length} {t("من","of")} {offers.length} {t("عرض","offers")} {!flight&&<>· {groups.size} {t("فندق","hotels")}</>} {first&&<>· <bdi dir="ltr">{first.date}{first.endDate?" → "+first.endDate:""}</bdi></>}</p>
 <div className="jet-chips">{controls}</div>
 {sorted.length?<div className="jet-grid">{Array.from(groups.values()).map(([o,...more],i)=><Fare item={o} more={more} select={select} best={!fast&&i===0} key={o.token}/>)}</div>:
 <div className="empty"><h3>{t("لم نجد عروضًا مطابقة","No matching offers")}</h3><button className="primary" onClick={offers.length?reset:edit}>{offers.length?t("مسح الفلاتر","Reset filters"):t("تعديل البحث","Edit search")}</button></div>}
 </div>
 <dialog ref={dialog} className="jet-filter" aria-label={t("تصفية النتائج","Filter results")}>
 <div className="jet-tools"><button onClick={reset}>{t("إعادة ضبط","Reset")}</button><h2>{t("تصفية النتائج","Filter results")}</h2><button aria-label={t("إغلاق","Close")} onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
 {hi>lo&&<label>{t("الحد الأعلى للسعر","Maximum price")} <b>{format({...offers[0].summary.price,amount:limit})}</b><input type="range" min="0" max="100" value={cap} onChange={e=>setCap(+e.target.value)}/></label>}
 {flight&&[depart,arrive].map((current,i)=><fieldset key={i}><legend><CalendarDays size={16}/> {i?t("وصول الذهاب","Outbound arrival"):t("إقلاع الذهاب","Outbound departure")}</legend>
 {[-1,0,1,2,3].map(v=><button key={v} aria-pressed={v===current} onClick={()=>i?setArrive(v):setDepart(v)}>{v===-1?t("أي وقت","Any time"):<>{v===0||v===3?<Moon size={14}/>:<Sun size={14}/>} <bdi dir="ltr">{String(v*6).padStart(2,"0")}:00 – {String(v*6+5).padStart(2,"0")}:59</bdi></>}</button>)}</fieldset>)}
 <div className="jet-chips">{controls}</div>
 <button className="primary full" onClick={()=>dialog.current?.close()}>{t("عرض النتائج","Show results")} ({sorted.length})</button>
 </dialog></section>
}
