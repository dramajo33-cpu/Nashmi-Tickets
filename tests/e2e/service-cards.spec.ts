import {test,expect} from "@playwright/test";

test("Illustrated service cards load and preserve navigation in both languages",async({page})=>{
 await page.route("**/api/**",route=>route.abort());
 await page.setViewportSize({width:390,height:844});
 await page.goto("/");
 const cards=page.locator(".jet-services .jet-service-card");
 await expect(cards).toHaveCount(3);
 for(const name of ["flights","hotels","adventures"]){
  const card=cards.filter({has:page.locator(".jet-service-icon")}).and(page.locator(`[data-service="${name}"]`));
  await expect(card).toBeVisible();
  const path=await card.evaluate(e=>getComputedStyle(e,"::before").backgroundImage);
  expect(path).toContain(`/cards/${name}.webp`);
  const response=await page.request.get(`/cards/${name}.webp`);
  expect(response.ok()).toBeTruthy();
  expect(response.headers()["content-type"]).toContain("image/webp");
 }
 await cards.filter({hasText:"الفنادق"}).click();
 await expect(page.getByRole("heading",{level:1})).toContainText("أين تودّ الإقامة؟");
 await cards.filter({hasText:"الطيران"}).click();
 await expect(page.getByRole("heading",{level:1})).toContainText("إلى أين نسافر؟");
 await page.getByRole("button",{name:"English",exact:true}).click();
 await expect(page.locator("html")).toHaveAttribute("dir","ltr");
 await cards.filter({hasText:"Coming soon"}).click();
 await expect(page.getByText("This service is currently unavailable for booking.")).toBeVisible();
 await page.setViewportSize({width:1440,height:900});
 await expect(cards).toHaveCount(3);
 const top=await cards.evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().top)));
 expect(new Set(top).size).toBe(1);
});
