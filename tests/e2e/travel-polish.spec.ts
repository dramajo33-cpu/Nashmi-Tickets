import {test,expect} from "@playwright/test";

const gold="rgb(254, 191, 2)";
async function mock(page:import("@playwright/test").Page){
 const payloads:any[]=[];
 await page.route("**/api/**",route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==="/api/search"){payloads.push(route.request().postDataJSON());return route.fulfill({json:{offers:[]}})}
  if(path==="/api/countries")return route.fulfill({json:{countries:[{code:"TR",name:"Turkey"},{code:"DE",name:"Germany"}]}});
  if(path==="/api/cities")return route.fulfill({json:{cities:["Istanbul","Ankara"]}});
  return route.fulfill({status:503,json:{error:"UNAVAILABLE"}});
 });
 return payloads;
}
for(const lang of ["ar","en"])test(`Mobile design: ${lang}, both themes, equal fields and no overlap`,async({page})=>{
 await mock(page);
 await page.addInitScript(l=>localStorage.setItem("nt_lang",l),lang);
 await page.goto("/");
 await expect(page.locator("html")).toHaveAttribute("dir",lang==="ar"?"rtl":"ltr");
 for(const theme of ["light","dark"] as const){
  if(theme==="dark")await page.locator(".theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  for(const kind of ["flights","hotels"] as const){
   await page.locator(".service-tabs").getByRole("button",{name:kind==="flights"?(lang==="ar"?"الطيران":"Flights"):(lang==="ar"?"الفنادق":"Hotels"),exact:true}).click();
   await expect(page.locator(".jet-sky")).toHaveAttribute("data-kind",kind);
   await expect(page.locator(".jet-sky")).toHaveCSS("background-image",new RegExp(`/cards/${kind}\\.webp`));
   for(const width of [320,360,390,430,760]){
    await page.setViewportSize({width,height:900});
    const result=await page.evaluate(()=>{
     const rect=(el:Element)=>el.getBoundingClientRect();
     const dims=(sel:string)=>Array.from(document.querySelectorAll(sel)).map(el=>{const r=rect(el);return [r.width,r.height]});
     const rows=Array.from(document.querySelectorAll(".nt-route .location-trigger")).map(el=>{
      const r=rect(el),name=rect(el.querySelector("b")!),icon=rect(el.querySelector("svg")!),code=el.querySelector("small");
      const c=code?rect(code):null;
      const separated=(a:DOMRect,b:DOMRect)=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1;
      return name.left>=r.left-1&&name.right<=r.right+1&&separated(name,icon)&&(!c||(c.left>=r.left&&c.right<=r.right&&separated(name,c)&&separated(icon,c)));
     });
     const dates=document.querySelector(".nt-dates")!.getBoundingClientRect(),route=document.querySelector(".nt-route")!.getBoundingClientRect(),line=document.querySelector(".nt-search-perforation")!.getBoundingClientRect();
     return {overflow:document.documentElement.scrollWidth>innerWidth,controls:dims(".header-controls :is(.theme-toggle,.currency-select,.language)"),dates:dims(".nt-dates>.nt-field"),party:dims(".nt-party-row>.nt-field"),route:dims(".nt-route>.location-field"),rows,divider:line.top>=route.bottom&&line.bottom<=dates.top,tabs:Array.from(document.querySelectorAll(".service-tabs svg")).map(x=>getComputedStyle(x).color),dock:dims(".jet-dock a")};
    });
    const equal=(values:number[][])=>values.every(x=>Math.abs(x[0]-values[0][0])<1&&Math.abs(x[1]-values[0][1])<1);
    expect(result.overflow,`${lang} ${theme} ${kind} ${width}`).toBe(false);
    expect(result.rows,`route overlap: ${lang} ${theme} ${kind} ${width}`).toEqual([true,true]);
    expect(equal(result.controls)&&result.controls.every(x=>x[0]===x[1])).toBe(true);
    expect(equal(result.dates)&&equal(result.party)&&equal(result.route)&&equal(result.dock),JSON.stringify({lang,theme,kind,width,dates:result.dates,party:result.party,route:result.route,dock:result.dock})).toBe(true);
    expect(result.divider).toBe(true);
    expect(result.tabs).toEqual([gold,gold,gold]);
   }
  }
 }
 await page.setViewportSize({width:1440,height:900});
 await expect(page.locator(".jet-dock")).toBeHidden();
 await expect(page.locator(".footer-group-links").first()).toBeVisible();
 await expect(page.locator(".footer-mobile-title").first()).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test("Travel redesign preserves pickers, swap, one-way search, hotel payload, footer and dock routing",async({page})=>{
 const requests=await mock(page);
 await page.goto("/");
 await expect(page.locator(".language")).toHaveText("EN");
 await page.getByLabel("العملة").selectOption("USD");
 await page.getByRole("button",{name:"تبديل المطارات"}).click();
 await expect(page.locator(".flight-route .location-trigger small").first()).toHaveText("IST");
 await page.locator(".flight-route .location-trigger").first().click();
 await expect(page.getByRole("combobox",{name:"ابحث عن أي مدينة أو مطار"})).toBeVisible();
 await page.getByRole("option").filter({hasText:"عمّان"}).click();
 await page.getByRole("button",{name:"تبديل المطارات"}).click();
 // Restore a distinct pair after exercising both picker and swap.
 await page.locator(".flight-route .location-trigger").last().click();
 await page.getByRole("option").filter({hasText:"إسطنبول"}).click();
 await page.getByRole("button",{name:"ذهاب فقط",exact:true}).click();
 await expect(page.locator(".nt-date-trigger")).toHaveCount(1);
 await page.locator(".nt-date-trigger").click();await expect(page.getByRole("dialog")).toBeVisible();
 await page.getByRole("button",{name:"إغلاق",exact:true}).click();
 await page.locator(".nt-select-button").click();
 await page.getByRole("button",{name:"البالغون +"}).click();
 await page.getByRole("button",{name:"تم",exact:true}).click();
 await page.locator("#nt-cabin").selectOption("BUSINESS");
 await page.getByRole("button",{name:"ابحث عن الرحلات"}).click();
 await expect.poll(()=>requests.length).toBe(1);
 expect(requests[0]).toMatchObject({kind:"flights",origin:"AMM",destination:"IST",currency:"USD",adults:2,cabin:"BUSINESS"});
 expect(requests[0].returnDate).toBeUndefined();
 await page.locator(".jet-dock a[href='/hotels']").click();
 await expect(page).toHaveURL(/\/hotels$/);
 await expect(page.locator(".jet-dock a[href='/hotels']")).toHaveAttribute("aria-current","page");
 await expect(page.locator(".jet-dock")).toHaveCSS("--dock-index","2");
 await page.locator(".location-country .location-trigger").click();
 await page.getByRole("option").filter({hasText:"تركيا"}).click();
 await page.locator(".location-city .location-trigger").click();
 await page.getByRole("option").filter({hasText:"أنقرة"}).click();
 await expect(page.locator(".location-city .location-trigger b")).toHaveText("أنقرة");
 await page.getByRole("button",{name:"ابحث عن الفنادق"}).click();
 await expect.poll(()=>requests.length).toBe(2);
 expect(requests[1]).toMatchObject({kind:"hotels",country:"TR",city:"Ankara",rooms:1});
 const footer=page.locator("footer");
 for(const name of ["اكتشف","المساعدة","المعلومات القانونية"]){
  const button=footer.getByRole("button",{name,exact:true});
  await expect(button).toHaveAttribute("aria-expanded","false");
  await button.click();await expect(button).toHaveAttribute("aria-expanded","true");
  await expect(footer.locator("[data-expanded=true] .footer-group-links")).toBeVisible();
  await button.click();await expect(button).toHaveAttribute("aria-expanded","false");
 }
});
