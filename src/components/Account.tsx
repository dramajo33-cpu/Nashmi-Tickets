"use client";
import {useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import {UserRound,Mail,LockKeyhole,ShieldCheck,ArrowRight,LogOut} from "lucide-react";
import {api} from "./api";
import {usePreferences} from "./Preferences";
import {errorLabel} from "@/translations";
export function authChanged(){try{localStorage.setItem("nt_auth_revision",String(Date.now())+Math.random())}catch{}}
export function AccountPanel({embedded=false}:{embedded?:boolean}){
 const {t,lang}=usePreferences(),[mode,setMode]=useState<"login"|"signup"|"confirm"|"forgot"|"reset">("login"),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[token,setToken]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 function switchMode(next:typeof mode){setMode(next);setPassword("");setConfirm("");setError("");setNotice("")}
 useEffect(()=>{const params=new URLSearchParams(location.hash.slice(1)),reset=params.get("reset"),confirm=params.get("confirm");if(reset&&/^[a-f0-9]{64}$/.test(reset)){setToken(reset);setMode("reset");history.replaceState(null,"",location.pathname)}else if(confirm&&/^[a-f0-9]{64}$/.test(confirm)){setToken(confirm);setMode("confirm");history.replaceState(null,"",location.pathname)}},[]);
 const creating=mode==="signup"||mode==="reset";
 async function submit(e:FormEvent){e.preventDefault();setError("");setNotice("");if(mode==="reset"&&password!==confirm){setError("PASSWORD_MISMATCH");return}setBusy(true);
 try{
  if(mode==="login"){await api("account/login",{email,password});authChanged();location.assign("/my-bookings")}
  if(mode==="signup"){await api("account/signup-start",{email,password,language:lang});setPassword("");setConfirm("");setNotice(t("إذا كان البريد متاحًا، فسيصلك رابط تأكيد التسجيل. الرابط صالح 10 دقائق.","If this email is available, a registration confirmation link will be sent. The link is valid for 10 minutes."))}
  if(mode==="confirm"){await api("account/signup-confirm",{token});authChanged();location.assign("/my-bookings")}
  if(mode==="forgot"){await api("account/reset-start",{email,language:lang});setNotice(t("إذا كان لديك حساب، ستصلك رسالة لاستعادة كلمة المرور.","If an account exists, we will send a password reset email."))}
  if(mode==="reset"){await api("account/reset-finish",{token,password});authChanged();switchMode("login");setNotice(t("تم تغيير كلمة المرور. سجل الدخول مجددًا.","Password changed. Sign in again."))}
 }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 return <section className="login-card customer-account-card"><div className="customer-account-heading"><span className="customer-icon"><UserRound size={23}/></span><div><h2>{mode==="login"?t("تسجيل الدخول","Sign in"):mode==="forgot"?t("استعادة كلمة المرور","Recover password"):mode==="reset"?t("كلمة مرور جديدة","New password"):mode==="confirm"?t("تأكيد التسجيل","Confirm registration"):t("إنشاء حساب","Create account")}</h2><p>{t("حسابك الشخصي لدى Nashmi Tickets","Your personal Nashmi Tickets account")}</p></div></div>
 <form onSubmit={submit} className="customer-form">
 {mode!=="reset"&&mode!=="confirm"&&<label className="form-field">{t("البريد الإلكتروني","Email")}<input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
 {mode==="confirm"&&<p className="customer-notice">{t("اضغط تأكيد التسجيل لإكمال إنشاء حسابك والدخول مباشرة.","Press confirm registration to complete your account and sign in directly.")}</p>}
 {(mode==="login"||creating)&&<label className="form-field">{t("كلمة المرور","Password")}<input type="password" autoComplete={creating?"new-password":"current-password"} required minLength={creating?8:undefined} maxLength={512} value={password} onChange={e=>setPassword(e.target.value)}/>{creating&&<small>{t("8 حروف على الأقل، وفيها حرف كبير ورقم ورمز","At least 8 characters with an uppercase letter, a number and a symbol")}</small>}</label>}
 {mode==="reset"&&<label className="form-field">{t("تأكيد كلمة المرور","Confirm password")}<input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
 {error&&<p className="error" role="alert">{errorLabel(lang,error)}</p>}{notice&&<p className="customer-notice" role="status">{notice}</p>}
 <button className="primary" disabled={busy}>{mode==="login"?t("دخول","Sign in"):mode==="signup"||mode==="forgot"?t("إرسال","Send"):mode==="reset"?t("حفظ كلمة المرور","Save password"):t("تأكيد التسجيل","Confirm registration")}</button>
 </form>
 <div className="customer-auth-links">{mode==="login"?<><button type="button" onClick={()=>switchMode("forgot")} disabled={busy}>{t("نسيت كلمة المرور؟","Forgot password?")}</button><button type="button" onClick={()=>switchMode("signup")} disabled={busy}>{t("إنشاء حساب جديد","Create an account")}</button></>:<button type="button" onClick={()=>switchMode("login")} disabled={busy}>{t("العودة لتسجيل الدخول","Back to sign in")}</button>}{!embedded&&<Link href="/my-bookings">{t("الوصول للحجوزات برمز البريد","Access bookings with an email code")}</Link>}</div>
 </section>
}
export function AccountPage(){
 const {t,lang}=usePreferences(),[status,setStatus]=useState<{mode:string;email?:string}|null>(null),[current,setCurrent]=useState(""),[password,setPassword]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{if(location.hash.startsWith("#reset=")||location.hash.startsWith("#confirm=")){setStatus({mode:"guest"});return}api("account/status").then(setStatus).catch(()=>setStatus({mode:"guest"}))},[]);
 async function logout(){setBusy(true);try{await api("account/logout",{});authChanged();location.assign("/login")}catch(e){setError((e as Error).message);setBusy(false)}}
 async function change(e:FormEvent){e.preventDefault();if(password!==confirm){setError("PASSWORD_MISMATCH");return}setBusy(true);try{await api("account/change-password",{current,password});authChanged();location.assign("/login")}catch(e){setError((e as Error).message);setBusy(false)}}
 return <section className="container content-page customer-page"><header className="page-heading booking-status-hero"><ShieldCheck size={28}/><h1>{t("حسابي","My account")}</h1><p>{t("إدارة حسابك والوصول إلى حجوزاتك بأمان.","Manage your account and securely access your trips.")}</p></header>
 {!status?<div className="loading"><div className="spinner"/></div>:status.mode!=="account"?<AccountPanel/>:<section className="login-card customer-account-card"><div className="customer-account-heading"><span className="customer-icon"><UserRound size={24}/></span><div><h2>{t("حسابك الشخصي","Your account")}</h2><p dir="ltr">{status.email}</p><small className="customer-notice">{t("البريد الإلكتروني مؤكد","Email verified")}</small></div></div><Link className="primary" href="/my-bookings">{t("حجوزاتي","My bookings")}</Link><form className="customer-form" onSubmit={change}><h3>{t("تغيير كلمة المرور","Change password")}</h3>{[[t("كلمة المرور الحالية","Current password"),current,setCurrent],[t("كلمة المرور الجديدة","New password"),password,setPassword],[t("تأكيد كلمة المرور الجديدة","Confirm new password"),confirm,setConfirm]].map(([label,value,set],i)=><label className="form-field" key={i}>{label as string}<input type="password" autoComplete={i===0?"current-password":"new-password"} required minLength={i===0?undefined:8} value={value as string} onChange={e=>(set as (v:string)=>void)(e.target.value)}/></label>)}{error&&<p role="alert" className="error">{errorLabel(lang,error)}</p>}<button disabled={busy} className="secondary">{t("حفظ كلمة المرور","Save password")}</button></form><button className="secondary" disabled={busy} onClick={logout}><LogOut size={18}/>{t("تسجيل الخروج","Sign out")}</button></section>}
 </section>
}
