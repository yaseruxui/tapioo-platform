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
