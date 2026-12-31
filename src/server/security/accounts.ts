import {randomBytes,randomUUID} from "node:crypto";
import {cookies} from "next/headers";
import {and,eq,gt,lt,sql} from "drizzle-orm";
import {db} from "@/database/db";
import {customerAccounts as accounts,customerAuthSessions as sessions,customerSignupChallenges as challenges,customerAuthEvents as events} from "@/database/schema";
import {hash,seal,unseal,customerCookieOptions,rotateCustomerOwner} from "./session";
import {makePasswordHash,verifyPassword,validatePassword} from "./password";
import {sendEmail} from "../email/send";
import {AppError} from "../errors";
import {limit} from "./rate-limit";
import {config} from "@/config/env";
type Language="ar"|"en";
type Account=typeof accounts.$inferSelect;
export type CustomerIdentity={emailHash:string;accountId:string|null;mode:"account"|"otp";email?:string};
const cookie="nt_customer_v2",tokenHash=(t:string)=>hash("customer-session:"+t),emailHash=(e:string)=>hash("email:"+e.trim().toLowerCase()),resetHash=(t:string)=>hash("customer-reset:"+t),signupHash=(t:string)=>hash("customer-signup:"+t);
const tokenPattern=/^[a-f0-9]{64}$/;
async function audit(event:string,emailHash?:string){try{await db().insert(events).values({id:randomUUID(),emailHash,event})}catch{/* logging must not expose credentials or fail an authenticated response */}}
async function findAccount(h:string){return (await db().select().from(accounts).where(eq(accounts.emailHash,h)).limit(1))[0]}
async function removeSession(){const jar=await cookies(),raw=jar.get(cookie)?.value;if(raw&&tokenPattern.test(raw))await db().delete(sessions).where(eq(sessions.tokenHash,tokenHash(raw)));jar.set(cookie,"",{...customerCookieOptions(),maxAge:0})}
export async function setCustomerSession(h:string,account?:Account){
 // Revoke the prior browser identity and rotate its guest cookie, preventing shared-browser cross-account history.
 await removeSession();const owner=await rotateCustomerOwner(),raw=randomBytes(32).toString("hex"),ttl=86400;
 await db().insert(sessions).values({tokenHash:tokenHash(raw),emailHash:h,accountId:account?.id,authVersion:account?.authVersion,ownerHash:owner,expiresAt:new Date(Date.now()+ttl*1000)});
 (await cookies()).set(cookie,raw,{...customerCookieOptions(),maxAge:ttl});
}
export async function customerIdentity(owner:string):Promise<CustomerIdentity|null>{
 const raw=(await cookies()).get(cookie)?.value;if(!raw||!tokenPattern.test(raw))return null;
 const [s]=await db().select().from(sessions).where(and(eq(sessions.tokenHash,tokenHash(raw)),eq(sessions.ownerHash,owner),gt(sessions.expiresAt,new Date()))).limit(1);
 if(!s)return null;if(!s.accountId)return {emailHash:s.emailHash,accountId:null,mode:"otp"};
 const a=await findAccount(s.emailHash);if(!a||a.id!==s.accountId||a.authVersion!==s.authVersion)return null;
 return {emailHash:s.emailHash,accountId:a.id,mode:"account",email:await unseal<string>(a.encryptedEmail)};
}
export async function logoutCustomer(){await removeSession();await rotateCustomerOwner()}
export async function signupStart(email:string,password:string,lang:Language){
 validatePassword(password);const h=emailHash(email);await limit("signup-email:"+h,4,3600);
 if(await findAccount(h))return;
 const [pending]=await db().select().from(challenges).where(eq(challenges.emailHash,h)).limit(1);
 const keep=pending&&pending.expiresAt>new Date()&&pending.encryptedEmail&&pending.passwordHash?pending:null;
 const encryptedEmail=keep?keep.encryptedEmail!:await seal(email.trim().toLowerCase());
 const passwordHash=keep?keep.passwordHash!:await makePasswordHash(password);
 const token=randomBytes(32).toString("hex"),digest=signupHash(token),expiresAt=new Date(Date.now()+600000);
 const [row]=await db().insert(challenges).values({emailHash:h,encryptedEmail,passwordHash,tokenHash:digest,expiresAt}).onConflictDoUpdate({target:challenges.emailHash,set:{encryptedEmail,passwordHash,tokenHash:digest,codeHash:null,attempts:0,expiresAt,sentAt:new Date()},where:lt(challenges.sentAt,new Date(Date.now()-60000))}).returning();
 if(!row)return;
 const url=new URL("/login",config().APP_URL);url.hash="confirm="+token;
 try{await sendEmail(email,lang==="ar"?"تأكيد إنشاء حساب Nashmi Tickets":"Confirm your Nashmi Tickets account",lang==="ar"?"رابط تأكيد التسجيل صالح لمدة 10 دقائق ويستخدم مرة واحدة:\n"+url.href:"This single-use registration confirmation link expires in 10 minutes:\n"+url.href,"signup/"+h+"/"+Date.now())}catch{await audit("signup_email_failed",h)}
}
export async function signupConfirm(token:string){
 if(!tokenPattern.test(token))throw new AppError("INVALID_SIGNUP_LINK",403);
 const digest=signupHash(token);
 const [used]=await db().delete(challenges).where(and(eq(challenges.tokenHash,digest),gt(challenges.expiresAt,new Date()))).returning();
 if(!used||!used.encryptedEmail||!used.passwordHash)throw new AppError("INVALID_SIGNUP_LINK",403);
 const [a]=await db().insert(accounts).values({id:randomUUID(),emailHash:used.emailHash,encryptedEmail:used.encryptedEmail,passwordHash:used.passwordHash}).onConflictDoNothing().returning();
 if(!a)throw new AppError("ACCOUNT_EXISTS",409);await audit("signup",used.emailHash);await setCustomerSession(used.emailHash,a)
}
export async function loginCustomer(email:string,password:string){
 const h=emailHash(email);await limit("login-email:"+h,8,900);const a=await findAccount(h);
 if(!await verifyPassword(password,a?.passwordHash)||!a){await audit("login_failed",h);throw new AppError("INVALID_CREDENTIALS",401)}
 await setCustomerSession(h,a);await audit("login",h);
}
export async function resetStart(email:string,lang:Language){
 const h=emailHash(email);await limit("reset-email:"+h,4,3600);
 const a=await findAccount(h);if(!a)return;
 const token=randomBytes(32).toString("hex"),expires=new Date(Date.now()+15*60000);
 await db().update(accounts).set({resetTokenHash:resetHash(token),resetExpiresAt:expires}).where(eq(accounts.id,a.id));
 const url=new URL("/login",config().APP_URL);url.hash="reset="+token;
 // Fragment keeps the secret out of server URLs, logs and referrers. Generic outward response.
 try{await sendEmail(email,lang==="ar"?"استعادة كلمة مرور Nashmi Tickets":"Reset your Nashmi Tickets password",lang==="ar"?"رابط صالح لمدة 15 دقيقة ويستخدم مرة واحدة:\n"+url.href:"This single-use link expires in 15 minutes:\n"+url.href,"reset/"+h+"/"+Date.now())}catch{await audit("reset_email_failed",h)}
}
export async function resetFinish(token:string,password:string){
 validatePassword(password);if(!tokenPattern.test(token))throw new AppError("INVALID_RESET",403);
 const digest=resetHash(token),[found]=await db().select({id:accounts.id}).from(accounts).where(and(eq(accounts.resetTokenHash,digest),gt(accounts.resetExpiresAt,new Date()))).limit(1);
 if(!found)throw new AppError("INVALID_RESET",403);
 const passwordHash=await makePasswordHash(password);
 const [a]=await db().update(accounts).set({passwordHash,authVersion:sql`${accounts.authVersion}+1`,resetTokenHash:null,resetExpiresAt:null,updatedAt:new Date()}).where(and(eq(accounts.id,found.id),eq(accounts.resetTokenHash,digest),gt(accounts.resetExpiresAt,new Date()))).returning();
 if(!a)throw new AppError("INVALID_RESET",403);await db().delete(sessions).where(eq(sessions.emailHash,a.emailHash));await audit("password_reset",a.emailHash);await logoutCustomer();
}
export async function changePassword(identity:CustomerIdentity,current:string,password:string){
 if(identity.mode!=="account")throw new AppError("AUTH_REQUIRED",401);
 validatePassword(password);await limit("password-change:"+identity.emailHash,5,900);const a=await findAccount(identity.emailHash);
 if(!a||!await verifyPassword(current,a.passwordHash))throw new AppError("INVALID_CREDENTIALS",401);
 const [changed]=await db().update(accounts).set({passwordHash:await makePasswordHash(password),authVersion:sql`${accounts.authVersion}+1`,resetTokenHash:null,resetExpiresAt:null,updatedAt:new Date()}).where(and(eq(accounts.id,a.id),eq(accounts.authVersion,a.authVersion))).returning();
 if(!changed)throw new AppError("INVALID_CREDENTIALS",401);
 await db().delete(sessions).where(eq(sessions.emailHash,a.emailHash));await audit("password_changed",a.emailHash);await logoutCustomer()
}
