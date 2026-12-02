export interface NpsResult {
  /** −100 … 100, null when there are no answers. */
  nps: number | null;
  promoters: number;
  passives: number;
  detractors: number;
  total: number;
}

/** NPS from 0–10 answers: 9–10 promoters, 7–8 passives, 0–6 detractors. */
export function computeNps(values: readonly number[]): NpsResult {
  let promoters = 0;
  let passives = 0;
  let detractors = 0;
  for (const v of values) {
    if (!Number.isFinite(v) || v < 0 || v > 10) continue;
    if (v >= 9) promoters++;
    else if (v >= 7) passives++;
    else detractors++;
  }
  const total = promoters + passives + detractors;
  const nps = total === 0 ? null : Math.round(((promoters - detractors) / total) * 100);
  return { nps, promoters, passives, detractors, total };
}

/** NPS only applies to an opinion scale that runs 0–10. */
export function isNpsScale(q: { type: string; max?: number; startAtZero?: boolean }): boolean {
  return q.type === "OPINION_SCALE" && q.max === 10 && q.startAtZero === true;
}
