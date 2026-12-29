import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "nashmi-tickets-sandbox",
    entrypoint: "./src/worker.ts",
    triggers: [triggers.scheduled({schedule: "*/10 * * * *"})],
    compatibilityDate: "2026-12-28",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["nashmitickets.com"],
    workersDev: true,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      ADVENTURES_ENABLED: bindings.text("false"),
      APP_URL: bindings.text("https://nashmitickets.com"),
      ADDITIONAL_APP_ORIGINS: bindings.text("https://nashmi-tickets-sandbox.dramajo33.workers.dev"),
      FLIGHTS_ENABLED: bindings.text("true"),
      HOTELS_ENABLED: bindings.text("true"),
      LIVE_BOOKING_ENABLED: bindings.text("false"),
      PUBLIC_SITE_ENABLED: bindings.text("true"),
      MARKUP_PERCENT: bindings.text("7"),
    },
  }),
});

