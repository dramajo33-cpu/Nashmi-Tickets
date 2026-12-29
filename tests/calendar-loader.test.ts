import {describe,it,expect,vi} from "vitest";
import {loadCalendarMonth,type CalendarEntry} from "../src/components/calendar-loader";
import type {CalendarQuote} from "../src/server/pricing/calendar";
import type {SearchInput} from "../src/server/providers/nuitee/validation";
const input:SearchInput={kind:"flights",date:"2027-01-12",origin:"AMM",destination:"IST",children:0,infants:0,adults:1,currency:"JOD",language:"ar",cabin:"ECONOMY"};
const entries:CalendarEntry[]=["2027-01-12","2027-01-13","2027-01-14","2027-01-15"].map(day=>({day,input:{...input,date:day}}));
const price:CalendarQuote={status:"PRICE",price:{amount:148.1,currency:"USD"}},missing:CalendarQuote={status:"MISSING"},noOffer:CalendarQuote={status:"NO_OFFER"};
const base=()=>({entries,selected:entries[2].day,signal:new AbortController().signal,onQuote:vi.fn(),sleep:async()=>{}});
describe("automatic calendar loading",()=>{
 it("loads missing prices immediately after lookup without an action, selected day first",async()=>{
  const lookup=vi.fn(async()=>({quotes:[price,missing,missing,noOffer],canLoad:true}));
  const fetchDay=vi.fn(async(_input:SearchInput)=>price);const args=base();
  expect(await loadCalendarMonth({...args,lookup,fetchDay})).toBe("complete");
  expect(fetchDay.mock.calls.map(c=>c[0])).toEqual([entries[2].input,entries[1].input]);
  expect(args.onQuote).toHaveBeenCalledWith(entries[2],price);
 });
 it("does not fetch an already cached month",async()=>{
  const fetchDay=vi.fn(async()=>price);
  expect(await loadCalendarMonth({...base(),lookup:async()=>({quotes:[price,price,noOffer,price],canLoad:true}),fetchDay})).toBe("complete");
  expect(fetchDay).not.toHaveBeenCalled();
 });
 it("never starts provider probes if server forbids them",async()=>{
  const fetchDay=vi.fn(async()=>price);
  expect(await loadCalendarMonth({...base(),lookup:async()=>({quotes:entries.map(()=>missing),canLoad:false}),fetchDay})).toBe("cached");
  expect(fetchDay).not.toHaveBeenCalled();
 });
 it("stops the old queue when the calendar is cancelled or month changes",async()=>{
  const controller=new AbortController();
  const fetchDay=vi.fn(async()=>{controller.abort();return price});
  expect(await loadCalendarMonth({...base(),signal:controller.signal,lookup:async()=>({quotes:entries.map(()=>missing),canLoad:true}),fetchDay})).toBe("cancelled");
  expect(fetchDay).toHaveBeenCalledTimes(1);
 });
 it("does not continue when the server reports its request limit",async()=>{
  const fetchDay=vi.fn(async()=>{throw new Error("RATE_LIMIT")});
  expect(await loadCalendarMonth({...base(),lookup:async()=>({quotes:entries.map(()=>missing),canLoad:true}),fetchDay})).toBe("limited");
  expect(fetchDay.mock.calls.length).toBeLessThanOrEqual(2);
 });
 it("retries a transient transport failure once",async()=>{
  const fetchDay=vi.fn<(q:SearchInput)=>Promise<CalendarQuote>>().mockRejectedValueOnce(new Error("UNAVAILABLE")).mockResolvedValue(price);
  expect(await loadCalendarMonth({...base(),lookup:async()=>({quotes:[price,price,missing,price],canLoad:true}),fetchDay})).toBe("complete");
  expect(fetchDay).toHaveBeenCalledTimes(2);
 });
 it("reads a date claimed by another visitor instead of creating duplicate searches",async()=>{
  const lookup=vi.fn<()=>Promise<{quotes:CalendarQuote[];canLoad:boolean}>>().mockResolvedValueOnce({quotes:[price,price,{status:"LOADING"},price],canLoad:true}).mockResolvedValue({quotes:[price,price,price,price],canLoad:true});
  const fetchDay=vi.fn(async()=>price);
  expect(await loadCalendarMonth({...base(),lookup,fetchDay})).toBe("complete");
  expect(fetchDay).not.toHaveBeenCalled();expect(lookup).toHaveBeenCalledTimes(2);
 });
});
