import { z } from "zod";

/**
 * Plans and what they allow. The numbers are placeholders until the pricing is final;
 * an admin can override any limit or feature for one account.
 */
export const PLAN_IDS = ["basic", "pro", "business"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const FEATURES = ["ai", "google", "pos", "widget"] as const;
export type Feature = (typeof FEATURES)[number];

export const LIMIT_KEYS = ["surveys", "members", "stands", "posKeys"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

/** null = no limit. */
export type Limits = Record<LimitKey, number | null>;
export type Features = Record<Feature, boolean>;

const text = (max: number) => z.string().trim().max(max);

/**
 * One plan as the Tapioo team sets it in the admin panel. The same record feeds the
 * marketing site's pricing table, the customer's plan page, and the limits the API enforces.
 */
export const planConfigSchema = z.object({
  nameAr: text(40).min(1, { error: "اكتب اسم الباقة" }),
  nameEn: text(40).min(1, { error: "اكتب اسم الباقة بالإنجليزي" }),
  descAr: text(160),
  descEn: text(160),
  /** Piastres a month; null = "contact us" instead of a price. */
  monthly: z.number().int().min(0).max(100_000_000).nullable(),
  /** Piastres a year; null = no yearly option. */
  yearly: z.number().int().min(0).max(1_000_000_000).nullable(),
  /** Shown on the marketing site and the customer's plan page. */
  visible: z.boolean(),
  /** The one plan the pricing table points at. */
  highlighted: z.boolean(),
  perksAr: z.array(text(100).min(1)).max(12),
  perksEn: z.array(text(100).min(1)).max(12),
  features: z.object({ ai: z.boolean(), google: z.boolean(), pos: z.boolean(), widget: z.boolean() }),
  limits: z.object({
    surveys: z.number().int().min(0).max(100000).nullable(),
    members: z.number().int().min(0).max(100000).nullable(),
    stands: z.number().int().min(0).max(100000).nullable(),
    posKeys: z.number().int().min(0).max(100000).nullable(),
  }),
});
export type PlanConfig = z.infer<typeof planConfigSchema>;
export const planCatalogSchema = z.object({ basic: planConfigSchema, pro: planConfigSchema, business: planConfigSchema });
export type PlanCatalog = z.infer<typeof planCatalogSchema>;

const ALL_ON: Features = { ai: true, google: true, pos: true, widget: true };

/** Starting point until the team sets real prices in the admin panel. */
export const DEFAULT_PLANS: PlanCatalog = {
  basic: {
    nameAr: "الأساسية",
    nameEn: "Basic",
    descAr: "لمحل واحد يبدأ يسمع عملاءه",
    descEn: "For a single location getting started",
    monthly: 49900,
    yearly: 479900,
    visible: true,
    highlighted: false,
    perksAr: ["استبيانات وروابط QR", "تنبيهات فورية بالشكاوى"],
    perksEn: ["Surveys and QR links", "Instant complaint alerts"],
    features: { ...ALL_ON },
    limits: { surveys: 10, members: 5, stands: 20, posKeys: 5 },
  },
  pro: {
    nameAr: "الاحترافية",
    nameEn: "Pro",
    descAr: "لفروع متعددة وفريق كامل",
    descEn: "For multiple branches and a full team",
    monthly: 99900,
    yearly: 959900,
    visible: true,
    highlighted: true,
    perksAr: ["كل مزايا الأساسية", "تقارير بالذكاء الاصطناعي", "ربط مراجعات جوجل"],
    perksEn: ["Everything in Basic", "AI reports", "Google reviews"],
    features: { ...ALL_ON },
    limits: { surveys: 50, members: 20, stands: 100, posKeys: 20 },
  },
  business: {
    nameAr: "الشركات",
    nameEn: "Business",
    descAr: "للسلاسل الكبيرة باحتياجات خاصة",
    descEn: "For large chains with custom needs",
    monthly: null,
    yearly: null,
    visible: true,
    highlighted: false,
    perksAr: ["كل مزايا الاحترافية", "بدون حدود للاستبيانات والفريق", "دعم مخصص"],
    perksEn: ["Everything in Pro", "Unlimited surveys and team", "Dedicated support"],
    features: { ...ALL_ON },
    limits: { surveys: null, members: null, stands: null, posKeys: 20 },
  },
};

/** @deprecated kept for callers that only need the defaults. */
export const PLANS = DEFAULT_PLANS;

const isPlan = (p: string): p is PlanId => (PLAN_IDS as readonly string[]).includes(p);

/** What one account may do: its plan's defaults with the admin's overrides on top. */
export function entitlements(
  plan: string,
  featureFlags: Record<string, boolean>,
  limits: Record<string, number>,
  catalog: PlanCatalog = DEFAULT_PLANS,
) {
  const base = catalog[isPlan(plan) ? plan : "basic"];
  const features = { ...base.features };
  for (const f of FEATURES) if (typeof featureFlags[f] === "boolean") features[f] = featureFlags[f]!;
  const lim: Limits = { ...base.limits };
  // A negative override means "no limit".
  for (const k of LIMIT_KEYS) if (typeof limits[k] === "number") lim[k] = limits[k]! < 0 ? null : limits[k]!;
  return { plan: isPlan(plan) ? plan : ("basic" as PlanId), features, limits: lim };
}
export type Entitlements = ReturnType<typeof entitlements>;

export const planUpdateSchema = z.object({
  plan: z.enum(PLAN_IDS, { error: "باقة غير معروفة" }),
  /** Only the features that differ from the plan; missing = follow the plan. */
  features: z.partialRecord(z.enum(FEATURES), z.boolean()).default({}),
  /** -1 = no limit; missing = follow the plan. */
  limits: z.partialRecord(z.enum(LIMIT_KEYS), z.number().int().min(-1).max(100000)).default({}),
});
