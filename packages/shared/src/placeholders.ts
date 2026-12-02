/**
 * Detects unfilled template placeholders in AI-generated text, e.g.
 * "[أدخل الرقم]", "{phone}", "<اسم المحل>", "XXX". A reply containing any of
 * these must never be published (spec §7).
 */
const PATTERNS: RegExp[] = [
  /\[[^\]\n]{1,40}\]/u,
  /\{[^}\n]{1,40}\}/u,
  /<[^>\n]{1,40}>/u,
  /\b[Xx]{3,}\b/u,
  /_{3,}/u,
];

export function findPlaceholders(text: string): string[] {
  const found: string[] = [];
  for (const re of PATTERNS) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of text.matchAll(g)) found.push(m[0]);
  }
  return found;
}

export function hasPlaceholders(text: string): boolean {
  return findPlaceholders(text).length > 0;
}
