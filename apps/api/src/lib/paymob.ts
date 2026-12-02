import { createHmac, timingSafeEqual } from "node:crypto";

/** Paymob keys come from the environment. Without them the store takes no payments. */
export interface PaymobConfig {
  secretKey: string;
  publicKey: string;
  /** Payment integration ids (card, wallet, …) to offer at checkout. */
  integrationIds: number[];
  hmacSecret: string;
  baseUrl?: string;
}

export function paymobFromEnv(env: Record<string, string | undefined>): PaymobConfig | undefined {
  const { PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY, PAYMOB_INTEGRATION_IDS, PAYMOB_HMAC_SECRET } = env;
  if (!PAYMOB_SECRET_KEY || !PAYMOB_PUBLIC_KEY || !PAYMOB_INTEGRATION_IDS || !PAYMOB_HMAC_SECRET) return undefined;
  const integrationIds = PAYMOB_INTEGRATION_IDS.split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0);
  if (!integrationIds.length) return undefined;
  return { secretKey: PAYMOB_SECRET_KEY, publicKey: PAYMOB_PUBLIC_KEY, integrationIds, hmacSecret: PAYMOB_HMAC_SECRET };
}

export interface IntentionInput {
  amountCents: number;
  items: { name: string; amount: number; quantity: number }[];
  billing: { first_name: string; last_name: string; phone_number: string; email: string; city: string; street: string; country: string };
  specialReference: string;
  redirectionUrl: string;
  notificationUrl: string;
}

/** Creates a Paymob payment intention and returns the hosted checkout URL. */
export async function createIntention(cfg: PaymobConfig, input: IntentionInput, fetchImpl: typeof fetch = fetch) {
  const base = cfg.baseUrl ?? "https://accept.paymob.com";
  const res = await fetchImpl(`${base}/v1/intention/`, {
    method: "POST",
    headers: { authorization: `Token ${cfg.secretKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      amount: input.amountCents,
      currency: "EGP",
      payment_methods: cfg.integrationIds,
      items: input.items,
      billing_data: input.billing,
      special_reference: input.specialReference,
      redirection_url: input.redirectionUrl,
      notification_url: input.notificationUrl,
    }),
  });
  if (!res.ok) throw new Error(`Paymob intention failed: ${res.status}`);
  const data = (await res.json()) as { id?: string | number; client_secret?: string };
  if (!data.client_secret) throw new Error("Paymob intention has no client_secret");
  return {
    intentionId: String(data.id ?? ""),
    checkoutUrl: `${base}/unifiedcheckout/?publicKey=${encodeURIComponent(cfg.publicKey)}&clientSecret=${encodeURIComponent(data.client_secret)}`,
  };
}

/** Fields of a processed-transaction callback, in the order Paymob concatenates them for the HMAC. */
const HMAC_FIELDS = [
  "amount_cents",
  "created_at",
  "currency",
  "error_occured",
  "has_parent_transaction",
  "id",
  "integration_id",
  "is_3d_secure",
  "is_auth",
  "is_capture",
  "is_refunded",
  "is_standalone_payment",
  "is_voided",
  "order.id",
  "owner",
  "pending",
  "source_data.pan",
  "source_data.sub_type",
  "source_data.type",
  "success",
] as const;

const pick = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined), o);

export function transactionHmac(obj: Record<string, unknown>, secret: string) {
  const text = HMAC_FIELDS.map((f) => {
    const v = pick(obj, f);
    return v === undefined || v === null ? "" : String(v);
  }).join("");
  return createHmac("sha512", secret).update(text).digest("hex");
}

/** True when the callback really came from Paymob. */
export function verifyTransactionHmac(obj: Record<string, unknown>, hmac: string, secret: string) {
  const want = Buffer.from(transactionHmac(obj, secret), "utf8");
  const got = Buffer.from(hmac.toLowerCase(), "utf8");
  return want.length === got.length && timingSafeEqual(want, got);
}
