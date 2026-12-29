import type {CancellationDetails} from "@/server/booking/cancellation-model";
import {pgTable,boolean,text,uuid,timestamp,integer,jsonb,numeric,uniqueIndex,index} from "drizzle-orm/pg-core";
export const bookings=pgTable("bookings",{
 id:uuid("id").primaryKey(),owner:text("owner").notNull(),emailHash:text("email_hash").notNull(),offerKey:text("offer_key").notNull(),
 kind:text("kind").notNull(),status:text("status").notNull(),paymentStatus:text("payment_status").notNull().default("NONE"),
 ticketStatus:text("ticket_status").notNull().default("NOT_ISSUED"),price:numeric("price",{precision:15,scale:3}).notNull(),currency:text("currency").notNull(),
 markup:numeric("markup",{precision:5,scale:2}).notNull(),summary:jsonb("summary").notNull(),encryptedDetails:text("encrypted_details"),
 prebookId:text("prebook_id").unique(),transactionId:text("transaction_id").unique(),paymentSecret:text("payment_secret"),providerId:text("provider_id").unique(),reference:text("reference"),refund:numeric("refund",{precision:15,scale:3}),refundCurrency:text("refund_currency"),
 cancellationDetails:jsonb("cancellation_details").$type<CancellationDetails>(),cancellationCheckAt:timestamp("cancellation_check_at",{withTimezone:true}),
 expiresAt:timestamp("expires_at",{withTimezone:true}),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull()
},t=>[uniqueIndex("booking_offer_owner").on(t.owner,t.offerKey),index("booking_email").on(t.emailHash)]);
export const bookingEvents=pgTable("booking_events",{id:uuid("id").primaryKey(),bookingId:uuid("booking_id").notNull().references(()=>bookings.id),status:text("status").notNull(),paymentStatus:text("payment_status").notNull(),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()});
export const otpChallenges=pgTable("otp_challenges",{emailHash:text("email_hash").primaryKey(),codeHash:text("code_hash").notNull(),attempts:integer("attempts").notNull().default(0),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),sentAt:timestamp("sent_at",{withTimezone:true}).defaultNow().notNull()});
export const rateLimits=pgTable("rate_limits",{key:text("key").primaryKey(),count:integer("count").notNull(),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull()});
export const emailEvents=pgTable("email_events",{key:text("key").primaryKey(),bookingId:uuid("booking_id").references(()=>bookings.id),status:text("status").notNull(),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()});
export const cancellationQuotes=pgTable("cancellation_quotes",{bookingId:uuid("booking_id").primaryKey().references(()=>bookings.id),quote:jsonb("quote").notNull(),token:text("token").notNull(),expiresAt:timestamp("expires_at",{withTimezone:true}).notNull()});
export const siteSettings=pgTable("site_settings",{id:text("id").primaryKey(),value:jsonb("value").notNull(),version:integer("version").notNull().default(1),updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull()});
export const adminStaff=pgTable("admin_staff",{id:uuid("id").primaryKey(),username:text("username").unique().notNull(),displayName:text("display_name").notNull(),role:text("role").notNull(),accessHash:text("access_hash").notNull(),encryptedTotp:text("encrypted_totp").notNull(),enabled:boolean("enabled").notNull().default(true),version:integer("version").notNull().default(1),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()});
export const adminAudit=pgTable("admin_audit",{id:uuid("id").primaryKey(),actor:text("actor").notNull(),action:text("action").notNull(),target:text("target").notNull(),detail:jsonb("detail").notNull(),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()});


export const providerWebhookEvents=pgTable("provider_webhook_events",{id:text("id").primaryKey(),createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()});
