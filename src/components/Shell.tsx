"use client";
import Link from "next/link";
import {House,Tickets,Plane,Hotel,Compass,Globe,Menu,X,ShieldCheck,MapPin,BriefcaseBusiness,ChevronDown,Sun,Moon} from "lucide-react";
import {currencies,type Currency} from "@/server/pricing/money";
import {pageLabel,type Page} from "@/translations";
import {usePreferences} from "./Preferences";
import {InstallApp} from "./InstallApp";
import {useEffect,useState,type ReactNode} from "react";
export function Logo(){return <Link href="/" className="jet-brand" aria-label="Nashmi Tickets"><img width="38" height="38" src="/nashmi.svg" alt=""/><span dir="ltr">Nashmi<span> Tickets</span></span></Link>}
const services=[["flights",Plane],["hotels",Hotel],["adventures",Compass]] as const;
export function Shell({page,children,sandbox=false}:{page:Page;children:ReactNode;sandbox?:boolean}){
 const [welcome,setWelcome]=useState(false);
 useEffect(()=>{if(page!=="home"){setWelcome(false);return}if(window.matchMedia("(display-mode: standalone)").matches&&!localStorage.getItem("nt_welcome_v2"))setWelcome(true)},[page]);
 const {lang,setLang,currency,setCurrency,t,settings,theme,setTheme}=usePreferences();const [menu,setMenu]=useState(false);
 useEffect(()=>{if("serviceWorker"in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{})},[]);
 return <><div className="nt-storefront" data-page={page}>{welcome&&<section role="dialog" aria-modal="true" aria-labelledby="jet-intro-title" className="jet-welcome">
 <img src="/nashmi.svg" width="56" height="56" alt="Nashmi Tickets"/>
 <h1 id="jet-intro-title">{t("اعثر على رحلتك القادمة","Find your next flight")}</h1>
 <button autoFocus className="primary" onClick={()=>{setWelcome(false);localStorage.setItem("nt_welcome_v2","1")}}>{t("ابدأ","Start")}</button></section>}
 <header className="site-header"><div className="nav-wrap"><Logo/><nav className={menu?"nav-links open":"nav-links"} aria-label={t("التنقل","Navigation")}>{services.map(([key,Icon])=><Link className={page===key?"active":""} href={"/"+key} key={key} onClick={()=>setMenu(false)}><Icon size={18}/>{pageLabel(lang,key)}</Link>)}<Link href="/my-bookings" className={page==="my-bookings"?"active":""}><BriefcaseBusiness size={18}/>{pageLabel(lang,"my-bookings")}</Link></nav><div className="header-controls"><button className="theme-toggle" type="button" aria-label={theme==="dark"?t("الوضع الفاتح","Light mode"):t("الوضع الغامق","Dark mode")} title={theme==="dark"?t("الوضع الفاتح","Light mode"):t("الوضع الغامق","Dark mode")} onClick={()=>setTheme(theme==="dark"?"light":"dark")}>{theme==="dark"?<Sun size={20}/>:<Moon size={20}/>}</button><label className="currency-select"><select aria-label={t("العملة","Currency")} value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{settings.currencies.map(c=><option key={c}>{c}</option>)}</select><ChevronDown size={14}/></label><button className="language" onClick={()=>setLang(lang==="ar"?"en":"ar")}><Globe size={18}/>{lang==="ar"?"English":"عربي"}</button><button className="menu-toggle" onClick={()=>setMenu(!menu)} aria-expanded={menu} aria-label={t("القائمة","Menu")}>{menu?<X/>:<Menu/>}</button></div></div><InstallApp visible={page==="home"}/></header>
 {sandbox&&<div role="status" className="sandbox-notice">{t("الوضع التجريبي — لا تُستخدم بطاقات دفع حقيقية ولا تُصدر تذاكر فعلية.","Test mode — do not enter real payment card details. No real tickets are issued.")}</div>}<main>{children}</main>
 <nav className="jet-dock" aria-label={t("التنقل السريع","Quick navigation")}>
 {([["home",House],["flights",Plane],["hotels",Hotel],["my-bookings",Tickets]] as const).map(([key,Icon])=><Link key={key} href={key==="home"?"/":"/"+key} aria-current={page===key?"page":undefined} onClick={()=>{setMenu(false);if(page===key)window.scrollTo({top:0})}}><Icon size={21}/>{pageLabel(lang,key)}</Link>)}
 </nav><footer><div className="footer-inner"><section><Logo/><p>{t("رحلاتك وحجوزاتك في مكان واحد.","Your trips and bookings in one place.")}</p><small><MapPin size={14}/>{t("الأردن","Jordan")}</small></section><section><h3>{t("اكتشف","Explore")}</h3>{["flights","hotels","adventures","my-bookings"].map(p=><Link key={p} href={"/"+p}>{pageLabel(lang,p)}</Link>)}</section><section><h3>{t("المساعدة","Support")}</h3>{["about","contact","faq"].map(p=><Link key={p} href={"/"+p}>{pageLabel(lang,p)}</Link>)}</section><section><h3>{t("المعلومات القانونية","Legal")}</h3>{["terms","privacy","refund-policy","cookies"].map(p=><Link key={p} href={"/"+p}>{pageLabel(lang,p)}</Link>)}</section></div><div className="footer-bottom"><span>© {new Date().getFullYear()} Nashmi Tickets</span><span><ShieldCheck size={17}/>{t("الدفع الآمن عبر أداة الدفع المعتمدة","Secure payments via the official payment form")}</span><a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Exchange rates by ExchangeRate-API</a></div></footer></div></>
}

