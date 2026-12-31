import {test,expect} from "@playwright/test";
test.use({serviceWorkers:"block"});
for(const english of [false,true])test((english?"English":"Arabic")+" finance reports separate provider entitlements from confirmed issuance",async({page})=>{
 await page.route("**/api/**",route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==="/api/admin/me")return route.fulfill({json:{id:"test",name:"Test",role:"finance",permissions:["finance"],environment:"sandbox"}});
  if(path==="/api/admin/report")return route.fulfill({json:{currencies:[],refunds:[{currency:"USD",count:5,amount:"150",issued:"80",pending:"40",review:"30",unknown:1,reviewCount:3}]}});
  return route.fulfill({status:403,json:{error:"ACCESS_DENIED"}});
 });
 await page.goto("/admin?tab=finance");
 if(english)await page.getByRole("button",{name:"English",exact:true}).click();
 await expect(page.getByText(english?"Provider-confirmed refund issuance":"إصدار الاسترداد المؤكد من المزود",{exact:true})).toBeVisible();
 for(const [label,ar,value] of [["Total reported refund entitlements","إجمالي مبالغ الاسترداد المبلغ عنها","150"],["Provider-confirmed refund issuance","إصدار الاسترداد المؤكد من المزود","80"],["Amounts awaiting issuance","مبالغ بانتظار الإصدار","40"],["Amounts under review","مبالغ قيد المراجعة","30"],["Cases without a known amount","الحالات التي لم يحدد مبلغها","1"]]){
  await expect(page.locator(".ad-finance-item").filter({hasText:english?label:ar})).toContainText(value);
 }
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:850});
  expect(await page.locator(".ad-main").evaluate(el=>el.scrollWidth<=el.clientWidth+2)).toBe(true);
 }
});
