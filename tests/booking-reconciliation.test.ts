import {describe,it,expect,vi,beforeAll,afterAll,beforeEach} from "vitest";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {eq} from "drizzle-orm";
import * as schema from "../src/database/schema";
const mock=vi.hoisted(()=>({db:null as any,provider:vi.fn(),notify:vi.fn()}));
vi.mock("@/database/db",()=>({db:()=>mock.db}));
vi.mock("@/config/env",()=>({config:()=>({bookingAllowed:true,sandbox:true})}));
vi.mock("../src/server/providers/nuitee/client",()=>({provider:mock.provider}));
vi.mock("../src/server/email/send",()=>({bookingNotification:mock.notify}));
vi.mock("../src/server/security/session",()=>({hash:(s:string)=>s,unseal:async()=>({contact:{email:"delivered@resend.dev",firstName:"Test",lastName:"User"},language:"en",passengers:[],guests:[]}),seal:async()=>"sandbox"}));
import {finalize,reconcileDueBookings} from "../src/server/booking/service";
let client:PGlite;
beforeAll(async()=>{client=new PGlite();await client.exec(readFileSync("migrations/0001_init.sql","utf8"));await client.exec(readFileSync("migrations/0004_cancellations.sql","utf8"));mock.db=drizzle(client,{schema})},30000);
afterAll(async()=>client.close());
beforeEach(()=>{mock.provider.mockReset();mock.notify.mockReset()});
async function row(status="BOOKING_PENDING",paymentStatus="VERIFYING",old=true){
 const id=randomUUID();const [b]=await mock.db.insert(schema.bookings).values({id,owner:id,emailHash:id,offerKey:id,kind:"flights",status,paymentStatus,price:"230.71",currency:"USD",markup:"7",providerId:id,reference:"FH-TEST",summary:{title:"Pegasus",date:"2027-01-20"},encryptedDetails:"sandbox",updatedAt:new Date(Date.now()-(old?180000:0))}).returning();return b;
}
const current=async(id:string)=>(await mock.db.select().from(schema.bookings).where(eq(schema.bookings.id,id)))[0];
describe("scheduled booking reconciliation",()=>{
 it("continues after the browser closes; sends pending notice, then separate confirmation only when provider confirms",async()=>{
  const b=await row();
  mock.provider.mockResolvedValue({data:[{booking:{bookingId:b.providerId,bookingRef:"FH-TEST",status:"PENDING_CONFIRMATION",paymentStatus:"pending"}}]});
  await reconcileDueBookings();
  let c=await current(b.id);expect(c.status).toBe("BOOKING_PENDING");expect(c.paymentStatus).toBe("VERIFYING");expect(mock.notify.mock.calls.map(x=>x[2])).toEqual(["pending"]);
  await mock.db.update(schema.bookings).set({updatedAt:new Date(Date.now()-180000)}).where(eq(schema.bookings.id,b.id));
  mock.provider.mockResolvedValue({data:[{booking:{bookingId:b.providerId,bookingRef:"FH-TEST",status:"CONFIRMED",paymentStatus:"completed",ticketData:{tickets:[{number:"test"}]}}}]});
  await reconcileDueBookings();c=await current(b.id);
  expect(c.status).toBe("CONFIRMED");expect(c.paymentStatus).toBe("CONFIRMED");expect(c.ticketStatus).toBe("TICKETED");expect(mock.notify.mock.calls.map(x=>x[2])).toEqual(["pending","confirmation"]);
  expect(mock.provider.mock.calls.every(x=>x[0]==="/flights/bookings/"+b.providerId&&x[1]===undefined&&!x[2]?.method)).toBe(true);
 });
 it("does not interrupt a new finalization or submit another charge",async()=>{
  const b=await row("BOOKING_PENDING","VERIFYING",false);
  await reconcileDueBookings();
  expect(mock.provider).not.toHaveBeenCalled();expect((await current(b.id)).paymentStatus).toBe("VERIFYING");
 });
 it("provider error leaves the payment unconfirmed and continues later",async()=>{
  const b=await row();mock.provider.mockRejectedValue(new Error("provider unavailable"));
  await reconcileDueBookings();const c=await current(b.id);
  expect(c.status).toBe("BOOKING_PENDING");expect(c.paymentStatus).toBe("VERIFYING");expect(c.updatedAt.getTime()).toBeGreaterThan(b.updatedAt.getTime());expect(mock.notify).not.toHaveBeenCalled();
 });
});

it("recovers a lost redirect from the nested flight list with GET only",async()=>{
 const b=await row("PAYMENT_PENDING","AWAITING_CUSTOMER");
 await mock.db.update(schema.bookings).set({providerId:null}).where(eq(schema.bookings.id,b.id));
 mock.provider.mockResolvedValueOnce({data:[{bookings:[{bookingId:"other",clientReference:"wrong"},{bookingId:"match",clientReference:b.id}]}]})
 .mockResolvedValueOnce({data:[{booking:{bookingId:"match",clientReference:b.id,status:"CONFIRMED",paymentStatus:"completed"}}]});
 await reconcileDueBookings();
 expect(await current(b.id)).toMatchObject({status:"CONFIRMED",paymentStatus:"CONFIRMED",ticketStatus:"TICKETED",providerId:"match"});
 expect(mock.provider.mock.calls.map(x=>x[0])).toEqual(["/flights/bookings","/flights/bookings/match"]);
 expect(mock.provider.mock.calls.every(x=>!x[1]&&!x[2]?.method)).toBe(true);
});

it("recovers a hotel booking from the documented list aliases on the booking host",async()=>{
 const b=await row();
 await mock.db.update(schema.bookings).set({kind:"hotels",providerId:null}).where(eq(schema.bookings.id,b.id));
 mock.provider.mockResolvedValueOnce({data:[{booking_Id:"hotel",client_reference:b.id}]})
 .mockResolvedValueOnce({data:{bookingId:"hotel",clientReference:b.id,status:"CONFIRMED",paymentStatus:"succeeded"}});
 await reconcileDueBookings();
 expect(await current(b.id)).toMatchObject({status:"CONFIRMED",paymentStatus:"CONFIRMED",providerId:"hotel"});
 expect(mock.provider.mock.calls.every(x=>x[2]?.bookingHost&&!x[1])).toBe(true);
});

it("checks hotel payment once after concurrent returns and confirms only the matching booking",async()=>{
 const b=await row("PAYMENT_PENDING","AWAITING_CUSTOMER",false);
 await mock.db.update(schema.bookings).set({kind:"hotels",providerId:null,transactionId:"test",prebookId:"pre"}).where(eq(schema.bookings.id,b.id));
 mock.provider.mockResolvedValueOnce({data:{bookingId:"hotel-two",status:"CONFIRMED"}})
 .mockResolvedValueOnce({data:{bookingId:"hotel-two",clientReference:b.id,status:"CONFIRMED",paymentStatus:"succeeded"}});
 await Promise.all([finalize(b.id,b.owner),finalize(b.id,b.owner)]);
 expect(mock.provider.mock.calls.map(x=>x[0])).toEqual(["/rates/book","/bookings/hotel-two"]);
 expect(await current(b.id)).toMatchObject({status:"CONFIRMED",paymentStatus:"CONFIRMED",ticketStatus:"NOT_ISSUED"});
 expect(mock.notify.mock.calls.map(x=>x[2])).toEqual(["confirmation"]);
});
