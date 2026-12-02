/**
 * Small in-memory limiter for sign-in attempts (per email + IP).
 * Fine for one API instance; move to Postgres/Redis when scaling out.
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private max: number,
    private windowMs: number,
  ) {}

  /** Records an attempt. Returns seconds to wait, or 0 when allowed. */
  hit(key: string, now = Date.now()): number {
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (list.length >= this.max) {
      this.hits.set(key, list);
      return Math.ceil((this.windowMs - (now - list[0]!)) / 1000);
    }
    list.push(now);
    this.hits.set(key, list);
    return 0;
  }

  reset(key: string) {
    this.hits.delete(key);
  }
}
