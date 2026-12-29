"use client";
import {useEffect,useState} from "react";
import {AlertTriangle,CheckCircle2,Clock,ShieldCheck} from "lucide-react";
import {usePreferences} from "./Preferences";
import type {CancellationDetails,Quote,Destination} from "@/server/booking/cancellation-model";
import type {Money} from "@/server/pricing/money";
export type CancellationOffer=Quote&{token:string};
function MoneyText({value}:{value:Money|null|undefined}){const {t,lang}=usePreferences();return value?<b dir="ltr">{new Intl.NumberFormat(lang==="ar"?"ar-JO":"en",{style:"currency",currency:value.currency,currencyDisplay:"code"}).format(value.amount)}</b>:<span>{t("لم يحدده المزود","Not yet reported")}</span>}
function DestinationText({value}:{value:Destination}){const {t}=usePreferences();return <>{({original_payment:t("وسيلة الدفع الأصلية","Original payment method"),agency_deposit:t("رصيد الوكالة – مراجعة الدعم","Agency balance – support review"),voucher:t("قسيمة سفر","Travel voucher"),bsp_settlement:t("تسوية عبر الوكالة","Agency settlement"),manual:t("معالجة يدوية","Manual processing"),unknown:t("بانتظار تحديد المزود","Awaiting provider determination")})[value]}</>}
export function CancellationReview({quote,busy,close,refresh,confirm,changed=false}:{quote:CancellationOffer;busy:boolean;close:()=>void;refresh:()=>void;confirm:()=>void;changed?:boolean}){
 const {t}=usePreferences(),[consent,setConsent]=useState(false),[now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const remaining=Math.max(0,Math.ceil((quote.expiresAt-now)/1000));
 const label=quote.eligibility==="full"?t("قابلة للاسترداد بالكامل","Fully refundable"):quote.eligibility==="partial"?t("قابلة للاسترداد جزئيًا","Partially refundable"):t("غير قابلة للاسترداد","Non-refundable");
 return <section className="cancel-review" aria-label={t("شروط الإلغاء","Cancellation conditions")}>
 <div className="cancel-title"><ShieldCheck size={25}/><h3>{t("مراجعة الإلغاء والاسترداد","Review cancellation & refund")}</h3></div>
 {changed&&<p className="cancel-warning" role="alert">{t("حدّث المزود شروط الإلغاء. راجع المبلغ الجديد وأكد من جديد.","The provider updated the terms. Review the new amount and confirm again.")}</p>}
 <div className={"cancel-eligibility "+quote.eligibility}><b>{label}</b><span>{quote.eligibility==="full"?t("استرداد المبلغ وفق شروط المزود.","Refund according to provider conditions."):quote.eligibility==="partial"?t("يُخصم مبلغ وفق رسوم الإلغاء والشروط.","Cancellation fees and conditions reduce your refund."):t("لن تسترد مبلغًا وفق العرض الحالي.","No refund under the current quote.")}</span></div>
 <dl className="cancel-amounts"><div><dt>{t("المبلغ المدفوع","Paid amount")}</dt><dd><MoneyText value={quote.paid}/></dd></div><div><dt>{t("رسوم الإلغاء المقدرة","Estimated cancellation fees")}</dt><dd><MoneyText value={quote.penalty}/></dd></div><div className="cancel-total"><dt>{t("الاسترداد المحتمل","Potential refund")}</dt><dd><MoneyText value={quote.refund}/></dd></div></dl>
 <p>{t("طريقة الاسترداد المتوقعة","Expected refund destination")}: <DestinationText value={quote.destination}/></p>
 <p className="cancel-warning"><AlertTriangle size={18}/>{t("هذه قيمة محتملة وليست ضمانًا. قد يختلف المبلغ النهائي وفق شروط المزود. لا يمكن التراجع عن طلب الإلغاء بعد إرساله.","This is a potential amount, not a guarantee. Final provider terms may change it. Cancellation cannot be undone after submission.")}</p>
 <p className="cancel-expiry"><Clock size={17}/>{remaining?t("العرض صالح لمدة","Quote valid for")+" "+Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0"):t("انتهت صلاحية العرض. حدّث الشروط.","Quote expired. Refresh the terms.")}</p>
 <label className="cancel-consent"><input type="checkbox" checked={consent} disabled={!remaining||busy} onChange={e=>setConsent(e.target.checked)}/><span>{t("قرأت الشروط وأوافق على الإلغاء والرسوم والنتيجة المحتملة الموضحة أعلاه.","I have read and accept the cancellation terms, fees and potential outcome above.")}</span></label>
 <div className="cancel-buttons"><button type="button" className="secondary" disabled={busy} onClick={close}>{t("الاحتفاظ بالحجز","Keep booking")}</button>{remaining?<button type="button" className="danger" disabled={busy||!consent} onClick={confirm}>{t("تأكيد إلغاء الحجز","Confirm cancellation")}</button>:<button type="button" className="primary" disabled={busy} onClick={refresh}>{t("تحديث شروط الإلغاء","Refresh cancellation quote")}</button>}</div>
 </section>
}
export function CancellationProgress({details,status,paymentStatus,admin=false}:{details:CancellationDetails|null|undefined;status:string;paymentStatus:string;admin?:boolean}){
 const {t,lang}=usePreferences();if(!["CANCEL_PENDING","CANCELLED"].includes(status))return null;
 const cancelled=status==="CANCELLED",issued=paymentStatus==="REFUND_ISSUED",none=paymentStatus==="NO_REFUND";
 const stamp=(d:string|null|undefined)=>d?new Date(d).toLocaleString(lang==="ar"?"ar-JO":"en"):null;
 const steps=[{title:t("استلام طلب الإلغاء","Cancellation requested"),done:!!details?.requestedAt||cancelled,date:details?.requestedAt},{title:t("تأكيد الإلغاء لدى المزود","Provider cancellation confirmed"),done:cancelled,date:details?.confirmedAt},{title:none?t("لا يوجد مبلغ قابل للاسترداد","No refundable amount"):t("تحديد مبلغ الاسترداد","Refund amount determination"),done:cancelled&&(!!details?.final?.refund),date:null},{title:none?t("أُغلقت عملية الاسترداد","Refund process closed"):t("تأكيد إصدار الاسترداد","Provider refund issuance confirmed"),done:issued||none,date:details?.refundIssuedAt}];
 const age=Date.now()-Date.parse((cancelled?details?.confirmedAt:details?.requestedAt)??"");
 const late=admin&&!issued&&!none&&age>(cancelled?7:1)*86400000;
 return <section className="cancel-progress"><h3>{t("متابعة الإلغاء والاسترداد","Cancellation & refund tracking")}</h3><ol>{steps.map((s,i)=><li className={s.done?"complete":""} key={i}>{s.done?<CheckCircle2 size={21}/>:<Clock size={21}/>}<div><b>{s.title}</b>{s.date&&<small>{stamp(s.date)}</small>}</div></li>)}</ol>
 {details?.quote&&<p>{t("الاسترداد المحتمل عند الطلب","Estimated refund at request")}: <MoneyText value={details.quote.refund}/></p>}
 {cancelled&&<dl className="cancel-amounts"><div><dt>{t("رسوم الإلغاء المبلغ عنها","Reported cancellation fees")}</dt><dd><MoneyText value={details?.final?.penalty}/></dd></div><div className="cancel-total"><dt>{t("مبلغ الاسترداد المبلغ عنه","Reported refund amount")}</dt><dd><MoneyText value={details?.final?.refund}/></dd></div></dl>}
 {details?.final&&<p>{t("وجهة الاسترداد","Refund destination")}: <DestinationText value={details.final.destination}/></p>}
 {!cancelled?<p>{t("ننتظر تأكيد المزود. لا ترسل طلب إلغاء آخر.","Awaiting provider confirmation. Do not submit another cancellation.")}</p>:issued?<p>{t("أكد المزود إصدار الاسترداد. قد يتأخر ظهوره في حسابك.","The provider confirmed refund issuance. It may take additional time to appear in your account.")}</p>:none?<p>{t("أكد المزود عدم وجود مبلغ مسترد.","The provider reported no refundable amount.")}</p>:<p>{t("لم يثبت إصدار الاسترداد بعد. تتم متابعة الحالة تلقائيًا.","Refund issuance has not yet been verified. Status is checked automatically.")}</p>}
 {details?.checkedAt&&<small>{t("آخر تحقق","Last checked")}: {stamp(details.checkedAt)}</small>}{late&&<p className="cancel-warning">{t("متأخر – يحتاج متابعة الدعم","Overdue – support follow-up required")}</p>}
 {admin&&details?.attention&&<p className="cancel-warning">{t("تحتاج العملية إلى مراجعة نتيجة المزود.","Provider outcome requires review.")}</p>}
 </section>
}
