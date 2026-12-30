"use client";
import Link from "next/link";
import {House,Tickets,Plane,Hotel,Compass,Menu,X,ShieldCheck,MapPin,BriefcaseBusiness,ChevronDown,Sun,Moon,Headset,FileText} from "lucide-react";
import {currencies,type Currency} from "@/server/pricing/money";
import {pageLabel,type Page} from "@/translations";
import {usePreferences} from "./Preferences";
import {InstallApp} from "./InstallApp";
import {useEffect,useState,useId,type ReactNode,type CSSProperties} from "react";
export function Logo(){return <Link href="/" className="jet-brand" aria-label="Nashmi Tickets"><img width="38" height="38" src="/nashmi.svg" alt=""/><span dir="ltr">Nashmi<span> Tickets</span></span></Link>}
const services=[["flights",Plane],["hotels",Hotel],["adventures",Compass]] as const;
const dockItems=[["home",House],["flights",Plane],["hotels",Hotel],["my-bookings",Tickets]] as const;
function FooterGroup({title,icon:Icon,links,lang}:{title:string;icon:typeof Plane;links:readonly string[];lang:"ar"|"en"}){
 const [open,setOpen]=useState(false),id=useId();
 return <section className="footer-group" data-expanded={open}>
  <h3 className="footer-desktop-title">{title}</h3>
  <h3 className="footer-mobile-title"><button type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}><Icon aria-hidden="true" size={21}/><span>{title}</span><ChevronDown className="footer-chevron" aria-hidden="true" size={17}/></button></h3>
  <div id={id} className="footer-group-links">{links.map(p=><Link key={p} href={"/"+p}>{pageLabel(lang,p)}</Link>)}</div>
 </section>;
}
export function Shell({page,children,sandbox=false}:{page:Page;children:ReactNode;sandbox?:boolean}){
 const [welcome,setWelcome]=useState(false);
 const activeDock=dockItems.findIndex(([key])=>key===page),[dockIndex,setDockIndex]=useState(activeDock);
 useEffect(()=>setDockIndex(activeDock),[activeDock]);
 useEffect(()=>{if(page!=="home"){setWelcome(false);return}if(window.matchMedia("(display-mode: standalone)").matches&&!localStorage.getItem("nt_welcome_v2"))setWelcome(true)},[page]);
 const {lang,setLang,currency,setCurrency,t,settings,theme,setTheme}=usePreferences();const [menu,setMenu]=useState(false);
 useEffect(()=>{if("serviceWorker"in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{})},[]);
 return <><div className="nt-storefront" data-page={page}>{welcome&&<section role="dialog" aria-modal="true" aria-labelledby="jet-intro-title" className="jet-welcome">
 <img src="/nashmi.svg" width="56" height="56" alt="Nashmi Tickets"/>
 <h1 id="jet-intro-title">{t("اعثر على رحلتك القادمة","Find your next flight")}</h1>
 <button autoFocus className="primary" onClick={()=>{setWelcome(false);localStorage.setItem("nt_welcome_v2","1")}}>{t("ابدأ","Start")}</button></section>}
 <header className="site-header"><div className="nav-wrap"><Logo/><nav className={menu?"nav-links open":"nav-links"} aria-label={t("التنقل","Navigation")}>{services.map(([key,Icon])=><Link className={page===key?"active":""} href={"/"+key} key={key} onClick={()=>setMenu(false)}><Icon size={18}/>{pageLabel(lang,key)}</Link>)}<Link href="/my-bookings" className={page==="my-bookings"?"active":""}><BriefcaseBusiness size={18}/>{pageLabel(lang,"my-bookings")}</Link></nav><div className="header-controls"><button className="theme-toggle" type="button" aria-label={theme==="dark"?t("الوضع الفاتح","Light mode"):t("الوضع الغامق","Dark mode")} title={theme==="dark"?t("الوضع الفاتح","Light mode"):t("الوضع الغامق","Dark mode")} onClick={()=>setTheme(theme==="dark"?"light":"dark")}>{theme==="dark"?<Sun size={20}/>:<Moon size={20}/>}</button><label className="currency-select"><select aria-label={t("العملة","Currency")} value={currency} onChange={e=>setCurrency(e.target.value as Currency)}>{settings.currencies.map(c=><option key={c}>{c}</option>)}</select></label><button className="language" type="button" aria-label={lang==="ar"?"English":"العربية"} title={lang==="ar"?"English":"العربية"} onClick={()=>setLang(lang==="ar"?"en":"ar")}>{lang==="ar"?"EN":"AR"}</button><button className="menu-toggle" onClick={()=>setMenu(!menu)} aria-expanded={menu} aria-label={t("القائمة","Menu")}>{menu?<X/>:<Menu/>}</button></div></div><InstallApp visible={page==="home"}/></header>
 {sandbox&&<div role="status" className="sandbox-notice">{t("الوضع التجريبي — لا تُستخدم بطاقات دفع حقيقية ولا تُصدر تذاكر فعلية.","Test mode — do not enter real payment card details. No real tickets are issued.")}</div>}<main>{children}</main>
 <nav className="jet-dock" aria-label={t("التنقل السريع","Quick navigation")} style={{"--dock-index":Math.max(0,dockIndex)} as CSSProperties} data-active={dockIndex>=0}>
 <span aria-hidden="true" className="jet-dock-bump"/>
 {dockItems.map(([key,Icon],index)=><Link key={key} href={key==="home"?"/":"/"+key} aria-current={page===key?"page":undefined} onClick={()=>{setDockIndex(index);setMenu(false);if(page===key)window.scrollTo({top:0})}}><Icon size={21}/><span>{pageLabel(lang,key)}</span></Link>)}
 </nav><footer><div className="footer-inner">
 <section className="footer-brand"><Logo/><p>{t("رحلاتك وحجوزاتك في مكان واحد.","Your trips and bookings in one place.")}</p><small><MapPin size={14}/>{t("الأردن","Jordan")}</small></section>
 <FooterGroup title={t("اكتشف","Explore")} icon={Plane} links={["flights","hotels","adventures","my-bookings"]} lang={lang}/>
 <FooterGroup title={t("المساعدة","Support")} icon={Headset} links={["about","contact","faq"]} lang={lang}/>
 <FooterGroup title={t("المعلومات القانونية","Legal")} icon={FileText} links={["terms","privacy","refund-policy","cookies"]} lang={lang}/>
 </div><div className="footer-bottom"><span>© {new Date().getFullYear()} Nashmi Tickets</span><span className="footer-secure"><ShieldCheck size={17}/>{t("الدفع الآمن عبر أداة الدفع المعتمدة","Secure payments via the official payment form")}</span><a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Exchange rates by ExchangeRate-API</a></div></footer></div></>
}
