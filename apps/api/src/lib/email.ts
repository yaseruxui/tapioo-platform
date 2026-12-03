/**
 * Outgoing email through Resend (RESEND_API_KEY, EMAIL_FROM such as "Tapioo <no-reply@tapioo.app>").
 * Without them nothing is sent and the features that need email say so.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain text; the HTML version is built from it. */
  text: string;
  /** Optional call-to-action button. */
  action?: { label: string; url: string };
}
export interface Mailer {
  send(msg: EmailMessage): Promise<void>;
}

export function mailerFromEnv(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): Mailer | undefined {
  const key = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM;
  if (!key || !from) return undefined;
  return {
    async send(msg) {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          text: msg.action
            ? `${msg.text}\n\n${msg.action.label}: ${msg.action.url}`
            : msg.text,
          html: emailHtml(msg),
        }),
      });
      if (!res.ok)
        throw new Error(
          `Resend ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`,
        );
    },
  };
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

/** Simple right-to-left layout that renders in every mail client. */
export function emailHtml(msg: EmailMessage) {
  const paras = msg.text
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;line-height:1.7">${esc(p).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
  const button = msg.action
    ? `<p style="margin:22px 0 0"><a href="${esc(msg.action.url)}" style="display:inline-block;background:#2f6bfb;color:#fff;text-decoration:none;padding:11px 22px;border-radius:10px;font-weight:600">${esc(msg.action.label)}</a></p>`
    : "";
  return `<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#f5f7fb;font-family:'IBM Plex Sans Arabic',Tahoma,Arial,sans-serif;color:#0a1220">
<div style="max-width:560px;margin:0 auto;padding:28px 16px"><div style="background:#fff;border-radius:16px;padding:28px;text-align:right">
<p style="margin:0 0 18px;font-weight:700;font-size:18px;color:#2f6bfb">Tapioo</p>${paras}${button}</div>
<p style="text-align:center;font-size:12px;color:#6b7280;margin-top:16px">أُرسلت هذه الرسالة من منصة Tapioo.</p></div></body></html>`;
}

/** Set once by createApp so code outside a request (alerts, cron) can send mail. */
let current: { mailer?: Mailer; appOrigin: string } = {
  appOrigin: "http://localhost:5173",
};
export const configureEmail = (c: { mailer?: Mailer; appOrigin: string }) => {
  current = c;
};
export const emailConfig = () => current;

/** Sends without ever throwing; returns whether it went out. */
export async function trySend(msg: EmailMessage): Promise<boolean> {
  if (!current.mailer) return false;
  try {
    await current.mailer.send(msg);
    return true;
  } catch (e) {
    console.error("email failed", e);
    return false;
  }
}
