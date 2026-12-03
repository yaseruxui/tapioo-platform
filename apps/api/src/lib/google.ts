import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Google Business Profile access. Needs an OAuth client (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)
 * whose project Google has approved for the Business Profile APIs. Without it the page explains what's missing.
 */
export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  /** Test hook. */
  fetch?: typeof fetch;
}

export function googleFromEnv(
  env: Record<string, string | undefined>,
): GoogleConfig | undefined {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return undefined;
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  };
}

export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/business.manage";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ACCOUNTS_URL =
  "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
const INFO_URL = "https://mybusinessbusinessinformation.googleapis.com/v1";
const REVIEWS_URL = "https://mybusiness.googleapis.com/v4";

const keyOf = (cfg: GoogleConfig) =>
  createHash("sha256")
    .update(`tapioo-google-token:${cfg.clientSecret}`)
    .digest();

/** Refresh tokens are stored encrypted (AES-256-GCM), never in plain text. */
export function sealToken(cfg: GoogleConfig, token: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyOf(cfg), iv);
  const body = Buffer.concat([c.update(token, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body]
    .map((b) => b.toString("base64url"))
    .join(".");
}
export function openToken(cfg: GoogleConfig, sealed: string) {
  const [iv, tag, body] = sealed
    .split(".")
    .map((x) => Buffer.from(x, "base64url"));
  const d = createDecipheriv("aes-256-gcm", keyOf(cfg), iv!);
  d.setAuthTag(tag!);
  return Buffer.concat([d.update(body!), d.final()]).toString("utf8");
}

/** OAuth state: who started the connection, signed so the callback can trust it. Valid for 15 minutes. */
export function signState(
  cfg: GoogleConfig,
  customerId: string,
  userId: string,
  now = Date.now(),
) {
  const payload = Buffer.from(
    JSON.stringify({
      c: customerId,
      u: userId,
      t: now,
      n: randomBytes(8).toString("hex"),
    }),
  ).toString("base64url");
  const sig = createHmac("sha256", cfg.clientSecret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}
export function readState(
  cfg: GoogleConfig,
  state: string,
  now = Date.now(),
): { customerId: string; userId: string } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(
    createHmac("sha256", cfg.clientSecret).update(payload).digest("base64url"),
  );
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { c: string; u: string; t: number };
    if (now - p.t > 15 * 60_000) return null;
    return { customerId: p.c, userId: p.u };
  } catch {
    return null;
  }
}

export function authUrl(cfg: GoogleConfig, redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTH_URL}?${q}`;
}

export class GoogleError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(
  cfg: GoogleConfig,
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await (cfg.fetch ?? fetch)(url, init);
  if (!res.ok)
    throw new GoogleError(
      res.status,
      `Google ${init.method ?? "GET"} ${url.split("?")[0]} → ${res.status}: ${(await res.text().catch(() => "")).slice(0, 300)}`,
    );
  return (res.status === 204 ? {} : await res.json()) as T;
}

export async function exchangeCode(
  cfg: GoogleConfig,
  code: string,
  redirectUri: string,
) {
  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  return call<{
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    id_token?: string;
  }>(cfg, TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
}

export async function accessToken(cfg: GoogleConfig, refreshToken: string) {
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
  });
  const r = await call<{ access_token: string }>(cfg, TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  return r.access_token;
}

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export interface GoogleLocation {
  /** "accounts/1/locations/2" */
  name: string;
  title: string;
  address: string | null;
}

export async function listLocations(
  cfg: GoogleConfig,
  token: string,
): Promise<GoogleLocation[]> {
  const { accounts = [] } = await call<{ accounts?: { name: string }[] }>(
    cfg,
    ACCOUNTS_URL,
    { headers: auth(token) },
  );
  const out: GoogleLocation[] = [];
  for (const a of accounts.slice(0, 20)) {
    let pageToken = "";
    for (let i = 0; i < 10; i++) {
      const q = new URLSearchParams({
        readMask: "name,title,storefrontAddress",
        pageSize: "100",
        ...(pageToken ? { pageToken } : {}),
      });
      const r = await call<{
        locations?: {
          name: string;
          title?: string;
          storefrontAddress?: { addressLines?: string[]; locality?: string };
        }[];
        nextPageToken?: string;
      }>(cfg, `${INFO_URL}/${a.name}/locations?${q}`, { headers: auth(token) });
      for (const l of r.locations ?? []) {
        // Business Information returns "locations/2"; the reviews API wants "accounts/1/locations/2".
        const id = l.name.split("/").pop()!;
        const addr = [
          ...(l.storefrontAddress?.addressLines ?? []),
          l.storefrontAddress?.locality,
        ]
          .filter(Boolean)
          .join("، ");
        out.push({
          name: `${a.name}/locations/${id}`,
          title: l.title ?? id,
          address: addr || null,
        });
      }
      if (!r.nextPageToken) break;
      pageToken = r.nextPageToken;
    }
  }
  return out;
}

const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 } as const;

export interface GoogleReview {
  /** "accounts/1/locations/2/reviews/abc" */
  name: string;
  reviewer: string | null;
  stars: number;
  comment: string | null;
  createTime: string;
  updateTime: string;
  reply: { comment: string; updateTime: string } | null;
}

/** Newest first; stops after `max` reviews. */
export async function listReviews(
  cfg: GoogleConfig,
  token: string,
  location: string,
  max = 200,
): Promise<GoogleReview[]> {
  const out: GoogleReview[] = [];
  let pageToken = "";
  while (out.length < max) {
    const q = new URLSearchParams({
      pageSize: "50",
      orderBy: "updateTime desc",
      ...(pageToken ? { pageToken } : {}),
    });
    const r = await call<{
      reviews?: {
        name: string;
        reviewer?: { displayName?: string; isAnonymous?: boolean };
        starRating?: keyof typeof STARS;
        comment?: string;
        createTime: string;
        updateTime: string;
        reviewReply?: { comment: string; updateTime: string };
      }[];
      nextPageToken?: string;
    }>(cfg, `${REVIEWS_URL}/${location}/reviews?${q}`, {
      headers: auth(token),
    });
    for (const x of r.reviews ?? [])
      out.push({
        name: x.name,
        reviewer: x.reviewer?.isAnonymous
          ? null
          : (x.reviewer?.displayName ?? null),
        stars: STARS[x.starRating ?? "FIVE"] ?? 5,
        comment: x.comment ?? null,
        createTime: x.createTime,
        updateTime: x.updateTime,
        reply: x.reviewReply ?? null,
      });
    if (!r.nextPageToken) break;
    pageToken = r.nextPageToken;
  }
  return out.slice(0, max);
}

export async function putReply(
  cfg: GoogleConfig,
  token: string,
  review: string,
  comment: string,
) {
  return call<{ comment: string; updateTime: string }>(
    cfg,
    `${REVIEWS_URL}/${review}/reply`,
    {
      method: "PUT",
      headers: { ...auth(token), "content-type": "application/json" },
      body: JSON.stringify({ comment }),
    },
  );
}

export async function deleteReply(
  cfg: GoogleConfig,
  token: string,
  review: string,
) {
  await call(cfg, `${REVIEWS_URL}/${review}/reply`, {
    method: "DELETE",
    headers: auth(token),
  });
}
