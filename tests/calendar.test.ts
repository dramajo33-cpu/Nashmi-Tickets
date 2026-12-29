import {describe,it,expect} from "vitest";
import {calendarInput,addDays,nightsBetween} from "../src/components/Calendar";
import {calendarIdentity} from "../src/server/pricing/calendar";
import type {SearchInput} from "../src/server/providers/nuitee/validation";
const flight:SearchInput={kind:"flights",date:"2027-01-12",returnDate:"2027-01-19",origin:"AMM",destination:"IST",children:1,infants:0,adults:2,currency:"JOD",language:"ar",cabin:"ECONOMY"};
const hotel:SearchInput={kind:"hotels",date:"2027-01-12",checkout:"2027-01-15",country:"TR",city:"Istanbul",rooms:1,adults:2,childrenAges:[5],currency:"JOD",language:"ar"};
describe("real daily calendar",()=>{
 it("preserves trip duration when probing departure dates",()=>expect(calendarInput(flight,"start","2027-01-20")).toEqual({...flight,date:"2027-01-20",returnDate:"2027-01-27"}));
 it("holds departure fixed for return quotes",()=>expect(calendarInput(flight,"end","2027-01-25")).toEqual({...flight,returnDate:"2027-01-25"}));
 it("preserves hotel stay length",()=>expect(calendarInput(hotel,"start","2027-02-01")).toEqual({...hotel,date:"2027-02-01",checkout:"2027-02-04"}));
 it("holds check-in fixed for check-out quotes",()=>expect(calendarInput(hotel,"end","2027-01-20")).toEqual({...hotel,checkout:"2027-01-20"}));
 it("handles UTC month boundaries",()=>{expect(addDays("2027-01-30",3)).toBe("2027-02-02");expect(nightsBetween("2027-01-30","2027-02-02")).toBe(3)});
 it("shares only equivalent USD quotes across display currencies and languages",()=>expect(calendarIdentity(flight,7,true)).toBe(calendarIdentity({...flight,currency:"EUR",language:"en"},7,true)));
 it("isolates route, dates, party, price markup and environment",()=>{const key=calendarIdentity(flight,7,true);for(const q of [{...flight,origin:"DXB"},{...flight,returnDate:"2027-01-22"},{...flight,adults:3}])expect(calendarIdentity(q,7,true)).not.toBe(key);expect(calendarIdentity(flight,8,true)).not.toBe(key);expect(calendarIdentity(flight,7,false)).not.toBe(key)});
});
