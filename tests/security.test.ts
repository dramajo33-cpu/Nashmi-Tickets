import {describe,it,expect,beforeAll} from "vitest";
import {sign,unsign,seal,unseal,hash,checkOrigin} from "../src/server/security/session";
import {readOffer} from "../src/server/providers/nuitee/search";
beforeAll(()=>{process.env.SESSION_SECRET="a".repeat(64);process.env.PII_ENCRYPTION_KEY="b".repeat(64)});
describe("security",()=>{
 it("rejects tampered cookie",()=>{const v=sign("session");expect(unsign(v)).toBe("session");expect(unsign(v+"a")).toBeNull()});
 it("encrypts records and authenticates them",async()=>{const value=await seal({data:"private"});expect(value).not.toContain("private");expect(await unseal(value)).toEqual({data:"private"});await expect(unseal(value.slice(0,-5))).rejects.toThrow()});
 it("cannot use a different customer's offer",async()=>{const token=await seal({providerOfferId:"offer",owner:"a",expires:Date.now()+10000});await expect(readOffer(token,"b")).rejects.toThrow("OFFER_UNAVAILABLE");expect((await readOffer(token,"a")).owner).toBe("a")});
 it("blocks third-party write requests",()=>{expect(()=>checkOrigin(new Request("http://localhost:3000/api/x",{headers:{origin:"https://evil.example"}}))).toThrow("ACCESS_DENIED");expect(()=>checkOrigin(new Request("http://localhost:3000/api/x",{headers:{origin:"http://localhost:3000"}}))).not.toThrow()});
});
import {totp} from "../src/server/security/admin";
it("validates the standard TOTP counter vector",()=>expect(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",1)).toBe("287082"));
