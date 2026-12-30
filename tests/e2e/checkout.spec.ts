import {test,expect} from "@playwright/test";
test("mobile checkout retains fields and bags, links policies, and renders the SDK pay button",async({page})=>{
 const price={amount:100,currency:"USD"},summary={kind:"flights",title:"Test flight",subtitle:"AMM → IST",date:"2027-06-01",price,passportRequired:false,refundable:false,stops:0,minutes:120,segments:[]};
 const token="test-token",key="11111111-1111-4111-8111-111111111111";
 let selected:any[]=[],version=0,checkoutCount=0;
 const booking=(status="EXTRAS_PENDING")=>({id:"22222222-2222-4222-8222-222222222222",kind:"flights",status,paymentStatus:status==="PAYMENT_PENDING"?"READY":"NONE",ticketStatus:"NOT_ISSUED",reference:null,price:{...price,amount:100+selected.reduce((a,s)=>a+s.quantity*20,0)},summary:{...summary,price:{...price,amount:100+selected.reduce((a,s)=>a+s.quantity*20,0)}},refund:null,paymentRevision:"a".repeat(64)});
 const extras=()=>({booking:booking(),extras:{options:[{key,name:"23 kg",bagType:"CHECKED",weight:23,passengerType:"ALL",maxQuantity:2,price:{amount:20,currency:"USD"}}],passengerTypes:[0],selected,version},paymentReady:false});
 await page.route("**/api/**",async route=>{
  const path=new URL(route.request().url()).pathname.split("/").pop();
  let payload:any={};
  if(path==="rates")payload={rates:{USD:1,JOD:.709}};
  else if(path==="public-settings")return route.fulfill({status:503,json:{error:"UNAVAILABLE"}});
  else if(path==="search")payload={offers:[{token,summary}]};
  else if(path==="verify")payload={summary,offerToken:token};
  else if(path==="checkout"){checkoutCount++;payload=extras()}
  else if(path==="flight-extras-update"){selected=route.request().postDataJSON().selected;version++;payload=extras()}
  else if(path==="flight-extras-confirm")payload={booking:booking("PAYMENT_PENDING"),paymentReady:true};
  else if(path==="flight-extras-reopen")payload=extras();
  else if(path==="payment")payload={publicKey:"sandbox",secretKey:"test-only"};
  await route.fulfill({json:payload})
 });
 await page.route("https://payment-wrapper.liteapi.travel/**",route=>route.fulfill({contentType:"application/javascript",body:'window.LiteAPIPayment=class{constructor(c){this.c=c} handlePayment(){let b=document.createElement("button");b.className="lp-submit-button";b.textContent=this.c.submitButton.text;document.querySelector(this.c.targetElement).append(b)}}'}));
 await page.goto("/");
 await page.getByRole("button",{name:"ابحث عن الرحلات"}).click();
 await page.getByRole("button",{name:"عرض تفاصيل الرحلة"}).click();
 await page.getByRole("button",{name:"المتابعة إلى بيانات المسافرين"}).click();
 const form=page.locator(".checkout-fields");
 await expect(form.locator('input').first()).toHaveAttribute("name","email");
 await expect(form.locator('[name="p0documentNumber"]')).toHaveCount(0);
 await expect(form.locator('a[href="/terms"]')).toHaveAttribute("target","_blank");
 await expect(form.locator('a[href="/privacy"]')).toBeVisible();
 await expect(form.locator('a[href="/refund-policy"]')).toBeVisible();
 for(const [name,value] of Object.entries({email:"test@example.com",firstName:"Test",lastName:"User",phone:"+962 790123456",p0firstName:"Test",p0lastName:"User",p0birthday:"1990-01-01"}))await form.locator('[name="'+name+'"]').fill(value);
 await form.locator('[name="p0nationality"]').selectOption("JO");
 await form.locator('input[type="checkbox"]').check();
 await page.getByRole("button",{name:"المتابعة لاختيار الأمتعة"}).click();
 await page.getByRole("button",{name:"إضافة حقيبة"}).click();
 await page.getByRole("button",{name:"تحديث السعر"}).click();
 await expect(page.locator(".bag-option")).toHaveCount(1);
 await page.getByRole("button",{name:"الرجوع إلى بيانات المسافرين"}).click();
 await expect(form.locator('[name="email"]')).toHaveValue("test@example.com");
 await page.getByRole("button",{name:"المتابعة لاختيار الأمتعة"}).click();
 await expect(page.locator(".bag-stepper span")).toHaveText("1");
 await page.getByRole("button",{name:"المتابعة إلى الدفع"}).click();
 await page.getByRole("button",{name:"الرجوع إلى الأمتعة"}).click();
 await expect(page.locator(".bag-stepper span")).toHaveText("1");
 await page.getByRole("button",{name:"المتابعة إلى الدفع"}).click();
 await page.getByRole("button",{name:"ادفع الآن"}).click();
 const sdkButton=page.locator(".lp-submit-button");
 await expect(sdkButton).toBeVisible();
 await expect(sdkButton).toHaveCSS("background-color","rgb(47, 59, 171)");
 await expect(page.getByRole("button",{name:"الرجوع إلى الأمتعة"})).toHaveCount(0);
 expect(checkoutCount).toBe(2);
});
