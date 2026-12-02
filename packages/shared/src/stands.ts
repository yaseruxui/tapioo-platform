import { z } from "zod";

export const STAND_TYPES = ["nfc_card", "table_stand", "sticker", "wall_sign"] as const;
export type StandType = (typeof STAND_TYPES)[number];

/** How a stand was read: tapped (NFC), scanned (QR), or opened as a plain link. */
export const STAND_CHANNELS = ["nfc", "qr", "link"] as const;
export type StandChannel = (typeof STAND_CHANNELS)[number];
export const toChannel = (v: string | undefined | null): StandChannel => (STAND_CHANNELS as readonly string[]).includes(v ?? "") ? (v as StandChannel) : "link";

/** Only http(s) destinations: a stand must never point at javascript:, data: or similar. */
export const isSafeUrl = (v: string) => {
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname && !u.username && !u.password;
  } catch {
    return false;
  }
};

export const standBodySchema = z
  .object({
    name: z.string().trim().min(2, { error: "اكتب اسمًا للاستاند" }).max(80, { error: "الاسم طويل جدًا" }),
    type: z.enum(STAND_TYPES, { error: "اختر نوع الاستاند" }),
    destinationType: z.enum(["survey", "url"]),
    surveyId: z.uuid().nullable().default(null),
    destinationUrl: z.string().trim().max(2000).nullable().default(null),
    location: z.string().trim().max(120).nullable().default(null),
    holderId: z.uuid().nullable().default(null),
  })
  .superRefine((b, ctx) => {
    if (b.destinationType === "survey" && !b.surveyId) ctx.addIssue({ code: "custom", path: ["surveyId"], message: "اختر الاستبيان" });
    if (b.destinationType === "url" && !(b.destinationUrl && isSafeUrl(b.destinationUrl)))
      ctx.addIssue({ code: "custom", path: ["destinationUrl"], message: "اكتب رابطًا صحيحًا يبدأ بـ https://" });
  });
export type StandBody = z.infer<typeof standBodySchema>;
