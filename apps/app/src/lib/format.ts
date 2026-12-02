/** Date and time in the organisation's time zone (spec §12), with Latin digits in both languages. */
export function formatDateTime(iso: string, timeZone: string, lang: string) {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function formatDate(iso: string, timeZone: string, lang: string) {
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone, dateStyle: "medium" }).format(
    new Date(iso),
  );
}

/** Piastres → "1,110.00 EGP" / "‏1,110.00 ج.م.‏" with Latin digits. */
export function formatMoney(piastres: number, lang: string) {
  return new Intl.NumberFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-EG", { style: "currency", currency: "EGP", maximumFractionDigits: piastres % 100 ? 2 : 0 }).format(piastres / 100);
}
