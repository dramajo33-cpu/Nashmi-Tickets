"use client";
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {currencies,convert,type Money,type Currency} from "@/server/pricing/money";
import {type Lang,tr} from "@/translations";
import {api} from "./api";
type Pref={lang:Lang;currency:Currency;setLang:(l:Lang)=>void;setCurrency:(c:Currency)=>void;rates:Record<string,number>;format:(m:Money)=>string;display:(m:Money)=>Money;t:(a:string,b:string)=>string};
const C=createContext<Pref|null>(null);
export function usePreferences(){const p=useContext(C);if(!p)throw new Error("Preferences missing");return p}
export function Preferences({children}:{children:ReactNode}){
 const [lang,setLang]=useState<Lang>("ar"),[currency,setCurrency]=useState<Currency>("JOD"),[rates,setRates]=useState<Record<string,number>>({});
 useEffect(()=>{const l=localStorage.getItem("nt_lang"),c=localStorage.getItem("nt_currency");if(l==="ar"||l==="en")setLang(l);if(currencies.includes(c as Currency))setCurrency(c as Currency);api("rates").then(r=>setRates(r.rates)).catch(()=>{})},[]);
 useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr"},[lang]);
 const display=(m:Money)=>{try{return convert(m,currency,rates)}catch{return m}};
 const format=(m:Money)=>new Intl.NumberFormat(lang==="ar"?"ar-JO":"en",{style:"currency",currency:display(m).currency}).format(display(m).amount);
 return <C.Provider value={{lang,currency,setLang:l=>{setLang(l);localStorage.setItem("nt_lang",l)},setCurrency:c=>{setCurrency(c);localStorage.setItem("nt_currency",c)},rates,display,format,t:(a,b)=>tr(lang,a,b)}}>{children}</C.Provider>
}
