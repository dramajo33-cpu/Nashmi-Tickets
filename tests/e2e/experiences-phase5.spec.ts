import {test,expect} from "@playwright/test";
const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
const settings={flights:true,hotels:true,adventures:false,adventureDiscovery:true,currencies:["JOD","EUR"],defaultCurrency:"EUR",defaultLanguage:"en",company:"Nashmi Tickets",supportEmail:"",phone:"",address:"",pages:{},destinations:[]};
test("mobile discovery uses provider categories and slot price without offering payment",async({page})=>{
 const tour={id:123,title:"City walk",description:"Visit the centre",price:{amount:45,currency:"EUR"}};
 const paths:string[]=[];
 await page.route("**/api/**",async route=>{
  const path=new URL(route.request().url()).pathname;paths.push(path);
  if(path==="/api/public-settings")return route.fulfill({json:settings});
  if(path==="/api/experiences/search"){expect(route.request().postDataJSON()).toMatchObject({text:"Amman",language:"en",currency:"EUR"});return route.fulfill({json:{tours:[tour],hasMore:false}})}
  if(path==="/api/experiences/detail")return route.fulfill({json:{tour,availability:{tourId:123,participantsRange:{min:1,max:4},categories:[{ticketCategory:"adult",name:"Adult",independentlyBookable:true},{ticketCategory:"child",name:"Child",independentlyBookable:false}],availableDates:[{date}]}}});
  if(path==="/api/experiences/options"){expect(route.request().postDataJSON()).toMatchObject({id:123,date,participants:{adult:2}});return route.fulfill({json:{options:[{id:7,title:"Morning",slots:[{dateTime:date+"T09:00:00",price:{amount:90,currency:"EUR"}}]}]}})}
  return route.fulfill({json:{rates:{EUR:1,JOD:.76}}});
 });
 await page.goto("/adventures");await page.getByLabel("Destination or activity").fill("Amman");await page.getByRole("button",{name:"Search activities"}).click();
 await page.getByRole("button",{name:"View details"}).click();await page.getByLabel("Adult",{exact:true}).fill("2");await page.getByRole("button",{name:"Check prices and times"}).click();
 await expect(page.getByText("Morning",{exact:true})).toBeVisible();await expect(page.locator(".experience-option")).toContainText("90.00");await expect(page.getByText("Displayed prices are not confirmed bookings; payment is unavailable.")).toBeVisible();
 expect(paths.some(p=>/\/checkout|\/payment|\/finalize/.test(p))).toBe(false);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test("disabled discovery remains unavailable",async({page})=>{
 await page.route("**/api/**",route=>route.fulfill({json:new URL(route.request().url()).pathname.endsWith("public-settings")?{...settings,adventureDiscovery:false}:{rates:{}}}));
 await page.goto("/adventures");await expect(page.getByText("This service is currently unavailable for booking.")).toBeVisible();await expect(page.getByRole("button",{name:"Search activities"})).toHaveCount(0);
});
