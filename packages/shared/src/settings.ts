import { z } from "zod";
import { DEFAULT_PLANS, PLAN_IDS, planCatalogSchema, type PlanCatalog } from "./plans.js";
import { STORE_RULES } from "./store.js";

const optionalUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), { error: "الرابط يجب أن يبدأ بـ https://" });

/** Platform-wide settings the Tapioo team edits from the admin panel. */
export const platformSettingsSchema = z.object({
  signupsOpen: z.boolean(),
  banner: z.object({
    text: z.string().trim().max(200),
    tone: z.enum(["info", "warning"]),
  }),
  store: z.object({
    shipping: z.number().int().min(0).max(1_000_000),
    designFee: z.number().int().min(0).max(1_000_000),
    designFreeFrom: z.number().int().min(1).max(1000),
    bulkPercent: z.number().int().min(0).max(90),
    bulkFrom: z.number().int().min(1).max(1000),
  }),
  links: z.object({ terms: optionalUrl, privacy: optionalUrl }),
  support: z.object({
    whatsapp: z.string().trim().max(20).refine((v) => v === "" || /^\+?[0-9]{8,15}$/.test(v), { error: "رقم واتساب غير صحيح" }),
    email: z.union([z.literal(""), z.email({ error: "البريد غير صحيح" })]),
  }),
  plans: planCatalogSchema,
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

export const DEFAULT_SETTINGS: PlatformSettings = {
  signupsOpen: true,
  banner: { text: "", tone: "info" },
  store: {
    shipping: STORE_RULES.shipping,
    designFee: STORE_RULES.designFee,
    designFreeFrom: STORE_RULES.designFreeFrom,
    bulkPercent: STORE_RULES.bulkPercent,
    bulkFrom: STORE_RULES.bulkFrom,
  },
  links: { terms: "", privacy: "" },
  support: { whatsapp: "", email: "" },
  plans: DEFAULT_PLANS,
};

/** Saved settings over the defaults, so a setting added later still has a value. */
export function withDefaults(saved: unknown): PlatformSettings {
  const s = (saved ?? {}) as Partial<PlatformSettings>;
  return {
    signupsOpen: s.signupsOpen ?? DEFAULT_SETTINGS.signupsOpen,
    banner: { ...DEFAULT_SETTINGS.banner, ...s.banner },
    store: { ...DEFAULT_SETTINGS.store, ...s.store },
    links: { ...DEFAULT_SETTINGS.links, ...s.links },
    support: { ...DEFAULT_SETTINGS.support, ...s.support },
    plans: Object.fromEntries(
      PLAN_IDS.map((id) => {
        const d = DEFAULT_PLANS[id];
        const p = s.plans?.[id];
        return [id, { ...d, ...p, features: { ...d.features, ...p?.features }, limits: { ...d.limits, ...p?.limits } }];
      }),
    ) as PlanCatalog,
  };
}
