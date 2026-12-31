"use client";
import {useEffect,useState,useRef} from "react";
import {AccountPanel,authChanged} from "./Account";
import Link from "next/link";
import {CancellationReview,CancellationProgress,type CancellationOffer} from "./Cancellation";
import {api} from "./api";
import {usePreferences} from "./Preferences";
import {errorLabel,statusLabel} from "@/translations";
import {BriefcaseBusiness,CheckCircle2,Clock,Mail,Plane,RefreshCw,Building2,BedDouble,UsersRound} from "lucide-react";
import {StayDates,HotelRating} from "./HotelDetails";
import {FlightExtras,type ExtrasPayload} from "./FlightExtras";
import {PaymentForm,type BookingView} from "./Checkout";

const confirmed=(b:BookingView)=>b.status==="CONFIRMED"&&b.paymentStatus==="CONFIRMED";
const canRefresh=(b:BookingView)=>(b.status==="PAYMENT_PENDING"&&b.paymentStatus==="AWAITING_CUSTOMER")||["BOOKING_PENDING","CANCEL_PENDING"].includes(b.status)||(b.status==="CANCELLED"&&!["NO_REFUND","REFUND_ISSUED"].includes(b.paymentStatus))||(b.status==="CONFIRMED"&&(b.paymentStatus==="VERIFYING"||b.kind==="flights"&&b.ticketStatus!=="TICKETED"));
const pollBooking=(b:BookingView)=>(b.status==="PAYMENT_PENDING"&&b.paymentStatus==="AWAITING_CUSTOMER")||["BOOKING_PENDING","CANCEL_PENDING"].includes(b.status)||(b.status==="CANCELLED"&&["REFUND_REVIEW","REFUND_PENDING"].includes(b.paymentStatus))||(b.status==="CONFIRMED"&&(b.paymentStatus==="VERIFYING"||b.kind==="flights"&&b.ticketStatus!=="TICKETED"));
function BookingTicket({booking:b}:{booking:BookingView}){
 const {t,lang,display,settings}=usePreferences(),summary=b.summary,flight=b.kind==="flights";
 const route=flight?summary.subtitle?.match(/^([A-Z]{3})\s*(?:→|–|-)\s*([A-Z]{3})$/):null;
 const outbound=summary.segments?.filter(s=>s.direction==="OUTBOUND"),origin=route?.[1]??outbound?.[0]?.origin,destination=route?.[2]??outbound?.at(-1)?.destination;
 const city=(code:string)=>settings.destinations.find(d=>d.code===code)?.[lang];
 const date=Number.isFinite(Date.parse(summary.date?.slice(0,10)))?new Intl.DateTimeFormat(lang==="ar"?"ar":"en-GB",{calendar:"gregory",day:"numeric",month:"short",year:"numeric",numberingSystem:"latn",timeZone:"UTC"}).format(new Date(summary.date.slice(0,10)+"T12:00Z")):summary.date;
 const money=display(b.price),price=new Intl.NumberFormat(lang,{style:"currency",currency:money.currency,currencyDisplay:"code",numberingSystem:"latn"}).format(money.amount);
 const ok=confirmed(b),cancelled=["CANCELLED","CANCEL_PENDING"].includes(b.status);
 return <div className={"booking-ticket"+(!flight?" hotel-receipt":"")}>
  <header className="booking-ticket-head"><h2>{!flight&&<Building2 size={20}/>}<bdi>{summary.title}</bdi></h2><span className={"booking-state "+(ok?"is-confirmed":cancelled?"is-cancelled":"is-pending")}>{statusLabel(lang,b.status)}</span></header>
  {flight&&origin&&destination?<div className="booking-ticket-route jet-book-route" dir="ltr"><div><b>{origin}</b>{city(origin)&&<small dir="auto">{city(origin)}</small>}</div><div className="booking-route-line"><Plane size={26} fill="currentColor" aria-hidden="true"/></div><div><b>{destination}</b>{city(destination)&&<small dir="auto">{city(destination)}</small>}</div></div>:!flight?<div className="hotel-receipt-stay"><HotelRating summary={summary}/><StayDates start={summary.date} end={summary.endDate}/>{summary.subtitle&&<p><BedDouble size={18}/><span dir="auto">{summary.subtitle}</span></p>}{(summary.stayRooms||summary.stayGuests)&&<div className="hotel-stay-occupancy">{summary.stayRooms&&<span><BedDouble size={17}/>{summary.stayRooms} {t("غرفة","rooms")}</span>}{summary.stayGuests&&<span><UsersRound size={17}/>{summary.stayGuests} {t("نزيل","guests")}</span>}</div>}</div>:summary.subtitle&&<strong className="booking-ticket-subtitle" dir="auto">{summary.subtitle}</strong>}
  <div className="booking-perforation" aria-hidden="true"/>
  <dl className="booking-ticket-data">{flight&&<div><dt>{t("تاريخ الرحلة","Flight date")}</dt><dd>{date}</dd></div>}{b.reference&&<div><dt>{t("الرقم المرجعي","Booking reference")}</dt><dd><bdi>{b.reference}</bdi></dd></div>}<div className="booking-ticket-price"><dt>{t("قيمة الحجز","Booking value")}</dt><dd dir="ltr">{price}</dd></div></dl>
  <div className="booking-ticket-status"><div><span>{t("الدفع","Payment")}: {statusLabel(lang,b.paymentStatus)}</span>{b.paymentStatus==="CONFIRMED"?<CheckCircle2 className="status-ok" size={22}/>:<Clock size={21}/>}</div>{flight&&b.status!=="CANCELLED"&&<div><span>{statusLabel(lang,b.ticketStatus)}</span>{b.ticketStatus==="TICKETED"?<CheckCircle2 className="status-ok" size={22}/>:<Clock size={21}/>}</div>}</div>
 </div>
}
export function BookingPage({paymentReturn=false}:{paymentReturn?:boolean}){
 const {t,lang}=usePreferences();const [items,setItems]=useState<BookingView[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[email,setEmail]=useState(""),[code,setCode]=useState(""),[otp,setOtp]=useState(false),[quote,setQuote]=useState<(CancellationOffer&{id:string;changed?:boolean})|null>(null),[busy,setBusy]=useState(false),[cardError,setCardError]=useState<{id:string;code:string}|null>(null),[payment,setPayment]=useState<BookingView|null>(null);const [authorized,setAuthorized]=useState(false);const active=useRef(false);const [extras,setExtras]=useState<ExtrasPayload|null>(null);
 async function load(){const r=await api("bookings");setItems(r.bookings);setAuthorized(true)}
 useEffect(()=>{if(active.current)return;active.current=true;(async()=>{try{if(paymentReturn){const id=new URL(location.href).searchParams.get("id");if(id){history.replaceState(null,"","/payment-return?id="+encodeURIComponent(id));const b=await api("finalize",{bookingId:id});setItems([b]);setAuthorized(true);return}}await load()}catch(e){if((e as Error).message!=="AUTH_REQUIRED"||paymentReturn)setError((e as Error).message);setItems([]);setAuthorized(false)}finally{setLoading(false)}})()},[paymentReturn]);
 const pollKey=items.map(x=>x.id+":"+x.status+":"+x.paymentStatus+":"+x.ticketStatus+":"+x.confirmationEmailSent).join(",");
 useEffect(()=>{const tasks=items.filter(b=>pollBooking(b)||paymentReturn&&confirmed(b)&&b.confirmationEmailSent!==true).map(b=>({id:b.id,refresh:pollBooking(b)}));if(!tasks.length)return;let runs=0,stopped=false,timer:ReturnType<typeof setTimeout>;
 const poll=async()=>{if(stopped)return;if(document.visibilityState==="visible"){runs++;await Promise.allSettled(tasks.map(async task=>{const r:BookingView=task.refresh?await api("refresh",{bookingId:task.id}):await api("booking?id="+encodeURIComponent(task.id));if(!stopped)setItems(old=>old.map(x=>x.id===task.id?r:x))}))}if(!stopped)timer=setTimeout(poll,runs<12?8000:60000)};
 timer=setTimeout(poll,8000);return()=>{stopped=true;clearTimeout(timer)}},[pollKey,paymentReturn]);
 const execute=async(fn:()=>Promise<void>,id?:string)=>{setBusy(true);setError("");setCardError(null);try{await fn()}catch(e){const code=(e as Error).message;if(id)setCardError({id,code});else setError(code)}finally{setBusy(false)}};
 const refreshBooking=(id:string)=>execute(async()=>{const r=await api("refresh",{bookingId:id});setItems(old=>old.map(x=>x.id===id?r:x))},id);
 const single=paymentReturn&&items.length===1?items[0]:undefined,success=!!single&&confirmed(single);
 return <section className="container content-page booking-status-page">
  <header className={"page-heading booking-status-hero"+(single?.kind==="hotels"?" booking-hotel-hero":"")}><BriefcaseBusiness size={26} aria-hidden="true"/><h1>{paymentReturn?t("حالة الحجز","Booking status"):t("حجوزاتي","My bookings")}</h1>{success?<strong className="booking-success" role="status"><CheckCircle2 size={26}/>{t("تم تأكيد حجزك","Your booking is confirmed")}</strong>:<p>{t("تابع حجوزاتك وحالة الدفع والإلغاء من مكان واحد.","Track bookings, payments and cancellations in one place.")}</p>}</header>
  {!paymentReturn&&!loading&&!authorized&&<><AccountPanel embedded/><form className="login-card" onSubmit={e=>{e.preventDefault();execute(async()=>{if(!otp){await api("otp",{email,language:lang});setOtp(true)}else{await api("otp-verify",{email,code});authChanged();location.assign("/my-bookings")}})}}><h3>{t("الدخول دون حساب","Access without an account")}</h3><p>{t("أدخل بريد الحجز وسنرسل رمز تحقق من 6 أرقام.","Enter the booking email to receive a six-digit code.")}</p><div className="form-grid"><label className="form-field">{t("البريد الإلكتروني","Email")}<input type="email" required value={email} readOnly={otp} onChange={e=>setEmail(e.target.value)}/></label>{otp&&<label className="form-field">{t("رمز التحقق","Verification code")}<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={code} onChange={e=>setCode(e.target.value)}/></label>}<button className="primary" disabled={busy}>{otp?t("تحقق","Verify"):t("إرسال رمز الدخول","Send sign-in code")}</button></div>{otp&&<button type="button" className="secondary" onClick={()=>{setOtp(false);setCode("")}}>{t("تغيير البريد","Change email")}</button>}</form></>}
  {authorized&&!paymentReturn&&<button className="secondary customer-signout" disabled={busy} onClick={()=>execute(async()=>{await api("account/logout",{});authChanged();location.assign("/my-bookings")})}>{t("تسجيل الخروج","Sign out")}</button>}
  {error&&<p className="error" role="alert">{errorLabel(lang,error)}</p>}
  {loading?<div className="loading"><div className="spinner"/></div>:!authorized?null:!items.length?<div className="empty"><BriefcaseBusiness size={35}/><h3>{t("لا توجد حجوزات لهذا البريد","No bookings for this email")}</h3></div>:items.map(b=><article className={"booking-card booking-status-card"+(b.kind==="hotels"?" hotel-booking-card":"")} key={b.id}>
   {confirmed(b)&&b.confirmationEmailSent===true&&<div className="booking-email-notice" role="status"><Mail size={27} aria-hidden="true"/><div><b>{t("تم إرسال رسالة التأكيد إلى بريدك الإلكتروني","Your confirmation email has been sent")}</b><p>{t("يرجى مراجعة صندوق الوارد.","Please check your inbox.")}</p></div></div>}
   {paymentReturn&&confirmed(b)&&b.confirmationEmailSent!==true&&<div className="booking-email-notice email-awaiting" role="status"><Clock size={24}/><div><b>{t("لم يتأكد إرسال رسالة التأكيد بعد","Confirmation email not yet verified")}</b><p>{t("يمكنك متابعة تفاصيل حجزك أدناه، وسنتحقق من حالة الإرسال.","You can review your booking below while we check the email status.")}</p></div></div>}
   <BookingTicket booking={b}/>
   {b.paymentStatus==="VERIFYING"&&["BOOKING_PENDING","CONFIRMED"].includes(b.status)&&<p className="booking-status-message" role="status">{t("استلمنا طلب حجزك. لم يؤكد مزود السفر الدفع بعد. لا تدفع مرة أخرى؛ سنتابع الحالة تلقائيًا حتى لو أغلقت الصفحة.","We received your booking request. The travel provider has not confirmed payment yet. Do not pay again; we will keep checking even if you close this page.")}</p>}
   {b.paymentStatus==="CONFIRMED"&&b.status==="BOOKING_PENDING"&&<p className="booking-status-message" role="status">{t("تم استلام الدفع بنجاح. بانتظار تأكيد شركة السفر. لا تدفع مرة أخرى.","Payment received. Awaiting travel provider confirmation. Do not pay again.")}</p>}
   <div className="booking-actions booking-ticket-actions">
    {b.status==="EXTRAS_PENDING"&&<button disabled={busy} className="primary" onClick={()=>execute(async()=>setExtras(await api("flight-extras",{bookingId:b.id})),b.id)}>{t("متابعة اختيار الخدمات الإضافية","Continue extras selection")}</button>}
    {b.status==="PAYMENT_PENDING"&&!!b.expiresAt&&Date.parse(b.expiresAt)>Date.now()&&<button disabled={busy} className="primary" onClick={()=>setPayment(b)}>{t("متابعة الدفع","Continue payment")}</button>}
    {canRefresh(b)&&!["CANCEL_PENDING","CANCELLED"].includes(b.status)&&<button disabled={busy} className="secondary" onClick={()=>refreshBooking(b.id)}><RefreshCw size={17}/>{t("تحديث الحالة","Refresh status")}</button>}
    {confirmed(b)&&<button disabled={busy} className="secondary" onClick={()=>execute(async()=>setQuote({id:b.id,...await api<CancellationOffer>("cancel-quote",{bookingId:b.id})}),b.id)}>{t("عرض شروط الإلغاء","Review cancellation")}</button>}
    {paymentReturn&&<Link className="primary booking-list-link" href="/my-bookings">{t("حجوزاتي","My bookings")}</Link>}
   </div>
   {cardError?.id===b.id&&<p className="error" role="alert">{errorLabel(lang,cardError.code)}</p>}
   {b.status==="PAYMENT_PENDING"&&b.paymentStatus==="AWAITING_CUSTOMER"&&(!b.expiresAt||Date.parse(b.expiresAt)<=Date.now())&&<p role="status">{t("انتهت جلسة الدفع. نتحقق من النتيجة لدى المزود؛ لا تدفع من جديد قبل تأكيد الحالة.","The payment session expired. We are checking the outcome with the provider; do not pay again until it is verified.")}</p>}
   {extras?.booking.id===b.id&&b.status==="EXTRAS_PENDING"&&<FlightExtras key={b.id} initial={extras} onUpdated={r=>{setExtras(r);setItems(old=>old.map(x=>x.id===b.id?r.booking:x))}} onContinue={r=>{setExtras(null);setItems(old=>old.map(x=>x.id===b.id?r:x));setPayment(r)}}/>}
   {payment?.id===b.id&&b.status==="PAYMENT_PENDING"&&!!b.expiresAt&&Date.parse(b.expiresAt)>Date.now()&&<PaymentForm booking={b}/>}
   <CancellationProgress details={b.cancellation} status={b.status} paymentStatus={b.paymentStatus} onRefresh={canRefresh(b)?()=>refreshBooking(b.id):undefined} busy={busy}/>
   {quote?.id===b.id&&b.status==="CONFIRMED"&&<CancellationReview key={quote.token} quote={quote} busy={busy} changed={quote.changed} close={()=>setQuote(null)} refresh={()=>execute(async()=>setQuote({id:b.id,...await api<CancellationOffer>("cancel-quote",{bookingId:b.id})}))} confirm={()=>execute(async()=>{const r=await api("cancel",{bookingId:b.id,token:quote.token,confirm:true});if(r.quoteChanged){setQuote({id:b.id,...r.quote,changed:true});return}setItems(old=>old.map(x=>x.id===b.id?r:x));setQuote(null)},b.id)}/>}
  </article>)}
 </section>
}
