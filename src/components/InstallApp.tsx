"use client";
import {Download,Share,PlusSquare} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {usePreferences} from "./Preferences";

type InstallPrompt = Event & {
 prompt:()=>Promise<unknown>;
 userChoice:Promise<{outcome:"accepted"|"dismissed"}>;
};
type Platform = "ios"|"android"|null;

export function InstallApp({visible}:{visible:boolean}){
 const {t}=usePreferences();
 const [platform,setPlatform]=useState<Platform>(null);
 const [installed,setInstalled]=useState(false);
 const [help,setHelp]=useState(false);
 const [busy,setBusy]=useState(false);
 const deferred=useRef<InstallPrompt|null>(null);
 const attempt=useRef(false);
 useEffect(()=>{
  const ua=navigator.userAgent;
  const ios=/iPad|iPhone|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1);
  setPlatform(ios?"ios":/Android/i.test(ua)?"android":null);
  const standalone=window.matchMedia("(display-mode: standalone)");
  const update=()=>setInstalled(attempt.current||standalone.matches||(navigator as Navigator&{standalone?:boolean}).standalone===true);
  const capture=(event:Event)=>{if(!/Android/i.test(ua)||ios)return;event.preventDefault();deferred.current=event as InstallPrompt;};
  const onInstalled=()=>{attempt.current=true;deferred.current=null;setInstalled(true);setHelp(false);};
  update();
  window.addEventListener("beforeinstallprompt",capture);
  window.addEventListener("appinstalled",onInstalled);
  standalone.addEventListener("change",update);
  return ()=>{window.removeEventListener("beforeinstallprompt",capture);window.removeEventListener("appinstalled",onInstalled);standalone.removeEventListener("change",update);};
 },[]);
 if(!visible||!platform||installed)return null;
 const install=async()=>{
  const prompt=deferred.current;
  if(!prompt){setHelp(v=>!v);return;}
  deferred.current=null;setBusy(true);setHelp(false);
  try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==="accepted"){attempt.current=true;setInstalled(true);}}
  catch{setHelp(true);}
  finally{setBusy(false);}
 };
 return <div className="nt-install-app">
  <button type="button" className="nt-install-button" onClick={install} disabled={busy} aria-expanded={help} aria-controls={help?"nt-install-help":undefined}>
   <Download size={18}/>{t("تثبيت التطبيق","Install app")}
  </button>
  {help&&<div id="nt-install-help" className="nt-install-help" role="status">
   {platform==="ios"?<><p>{t("افتح الموقع في Safari، ثم اضغط على زر المشاركة.","Open the website in Safari, then tap Share.")} <Share size={15}/></p><p>{t("اختر إضافة إلى الشاشة الرئيسية، وفعّل فتح كتطبيق ويب إذا ظهر الخيار، ثم اضغط إضافة.","Choose Add to Home Screen, enable Open as Web App if offered, then tap Add.")} <PlusSquare size={15}/></p></>:<p>{t("افتح الموقع في Chrome، ثم من قائمة المتصفح اختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.","Open the website in Chrome, then choose Install app or Add to Home screen from the browser menu.")}</p>}
  </div>}
 </div>;
}
