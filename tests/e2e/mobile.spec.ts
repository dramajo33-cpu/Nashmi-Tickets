import {test,expect} from "@playwright/test";
test("protected site, Arabic first, English and selectable currencies, live service navigation",async({page})=>{
 await page.goto("/");
 const access=process.env.TEST_ACCESS_CODE;
 if(await page.getByLabel("رمز الوصول").isVisible()){expect(access).toBeTruthy();await page.getByLabel("رمز الوصول").fill(access!);await page.getByRole("button",{name:"دخول",exact:true}).click()}
 await expect(page.getByRole("heading",{level:1})).toContainText("الأردن");
 await page.getByRole("button",{name:"EN",exact:true}).click();
 await expect(page.getByRole("heading",{level:1})).toContainText("Jordan");
 await page.getByLabel("Currency").selectOption("EUR");
 await expect(page.getByLabel("Currency")).toHaveValue("EUR");
 await page.getByRole("button",{name:"Adventure",exact:true}).click();
 await expect(page.getByText("This service is currently unavailable for booking.")).toBeVisible();
 await expect(page.locator("html")).toHaveAttribute("dir","ltr");
});
