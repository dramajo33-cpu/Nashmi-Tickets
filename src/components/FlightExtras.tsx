"use client";
import {useRef,useState} from "react";
import {Luggage,Plus,Minus,CheckCircle2,ArrowLeft,ArrowRight} from "lucide-react";
import {usePreferences} from "./Preferences";
import {api} from "./api";
import {errorLabel} from "@/translations";
import {bagLabel} from "./FlightDetails";
import type {ExtrasView,Selection} from "@/server/booking/ancillaries";
import type {BookingView} from "./Checkout";
export type ExtrasPayload={booking:BookingView;extras:ExtrasView;paymentReady:false};
const signature=(a:Selection[])=>a.map(x=>[x.key,x.passengerIndex,x.quantity].join(":")).sort().join(",");
export function FlightExtras({initial,initialDraft,onDraftChange,onBusyChange,onUpdated,onContinue}:{initial:ExtrasPayload;initialDraft?:Selection[];onDraftChange?:(s:Selection[])=>void;onBusyChange?:(busy:boolean)=>void;onUpdated:(p:ExtrasPayload)=>void;onContinue:(b:BookingView)=>void}){
 const {t,format,lang}=usePreferences(),[current,setCurrent]=useState(initial),[draft,setDraft]=useState(initialDraft??initial.extras.selected),[error,setError]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
 const lock=useRef(false),state=current.extras,dirty=signature(draft)!==signature(state.selected),expired=!!state.expiresAt&&Date.now()>=state.expiresAt;
 const qty=(key:string,index:number)=>draft.find(x=>x.key===key&&x.passengerIndex===index)?.quantity??0;
 function saveDraft(next:Selection[]){setDraft(next);onDraftChange?.(next)}
 function change(key:string,passengerIndex:number,quantity:number){saveDraft([...draft.filter(x=>x.key!==key||x.passengerIndex!==passengerIndex),...(quantity>0?[{key,passengerIndex,quantity}]:[])])}
 async function execute(confirm:boolean){
  if(lock.current||blocked||(confirm&&dirty))return;lock.current=true;setBusy(true);onBusyChange?.(true);setError("");
  try{const r=await api(confirm?"flight-extras-confirm":"flight-extras-update",{bookingId:current.booking.id,version:state.version,...(!confirm?{selected:draft}:{})});if(confirm)onContinue(r.booking);else{setCurrent(r);saveDraft(r.extras.selected);onUpdated(r)}}catch(e){const code=(e as Error).message;setError(code);if(["EXTRAS_UNCERTAIN","EXTRAS_CHANGED","OFFER_UNAVAILABLE"].includes(code))setBlocked(true)}finally{setBusy(false);onBusyChange?.(false);lock.current=false}
 }
 const available=state.options.filter(o=>state.passengerTypes.some(type=>o.passengerType==="ALL"||o.passengerType===["ADT","CHD","INF"][type]));
 return <div className="flight-extras"><h3><Luggage size={23}/>{t("الأمتعة الإضافية","Additional baggage")}</h3><p className="muted">{t("اختر الحقائب لكل مسافر. يمكنك إزالة أي حقيبة إضافية قبل الدفع.","Choose bags for each traveller. You can remove added baggage before payment.")}</p>{!available.length?<div className="no-bag-options"><Luggage size={27}/><div><b>{t("لا توجد حقائب إضافية متاحة لهذا العرض","No additional bags are available for this fare")}</b><p>{t("يمكنك متابعة الدفع بالأمتعة المشمولة في التذكرة.","Continue with the baggage included in your ticket.")}</p></div></div>:state.passengerTypes.map((type,i)=><div className="extras-passenger" key={i}><h4>{t("المسافر","Traveller")} {i+1} · {type===0?t("بالغ","Adult"):type===1?t("طفل","Child"):t("رضيع","Infant")}</h4>{available.filter(o=>o.passengerType==="ALL"||o.passengerType===["ADT","CHD","INF"][type]).map(o=>{
 const seg=current.booking.summary.segments?.find(s=>s.segmentKey===o.segmentKey);const selected=qty(o.key,i);
 return <div className="bag-option" key={o.key}><div><b>{bagLabel(o.bagType,t)} {o.weight?`· ${o.weight} ${t("كغ","kg")}`:""}</b>{o.name&&<small>{o.name}</small>}{seg&&<small dir="ltr">{seg.origin} → {seg.destination}</small>}{o.segmentKey&&!seg&&<small>{t("لمقطع محدد بحسب العرض","For a specified flight segment")}</small>}<strong>{format(o.price)}</strong></div><div className="bag-stepper"><button type="button" disabled={busy||blocked||expired||selected===0} aria-label={t("إزالة حقيبة","Remove bag")} onClick={()=>change(o.key,i,selected-1)}><Minus size={18}/></button><span aria-live="polite">{selected}</span><button type="button" disabled={busy||blocked||expired||selected>=o.maxQuantity} aria-label={t("إضافة حقيبة","Add bag")} onClick={()=>change(o.key,i,selected+1)}><Plus size={18}/></button></div></div>
 })}</div>)}
 {expired&&<p className="warning">{t("انتهت صلاحية خيارات الإضافة؛ يمكنك المتابعة بالاختيارات المثبتة فقط.","Additional options have expired; only saved choices can be used.")}</p>}
 {dirty&&<p className="warning">{t("لم يتم تثبيت تعديلات الأمتعة. حدّث السعر للحصول على المبلغ النهائي.","Baggage changes are not saved. Update the price to get the final total.")}</p>}
 {error&&<p className="error" role="alert">{errorLabel(lang,error)}</p>}
 <div className="extras-total"><span>{t("الإجمالي المثبت","Confirmed total")}</span><strong>{format(current.booking.price)}</strong></div>
 {dirty&&<div className="extras-actions"><button type="button" className="secondary" disabled={busy||blocked} onClick={()=>saveDraft(state.selected)}>{t("التراجع عن التعديلات","Discard changes")}</button><button type="button" className="primary" disabled={busy||blocked||expired} onClick={()=>execute(false)}>{busy?t("جارٍ التحديث…","Updating…"):t("تحديث السعر","Update price")}</button></div>}
 {!dirty&&state.selected.length>0&&<p className="saved-bags"><CheckCircle2 size={18}/>{t("تم تثبيت الحقائب المحددة والسعر النهائي.","Your selections and final total have been saved.")}</p>}
 <button type="button" className="primary full" disabled={busy||blocked||dirty} onClick={()=>execute(true)}>{busy?t("جارٍ التحقق…","Checking…"):t("المتابعة إلى الدفع","Continue to payment")}{lang==="ar"?<ArrowLeft size={18}/>:<ArrowRight size={18}/>}</button></div>
}

