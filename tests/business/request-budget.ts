/** Observe the global API limiter; never retry a write or relax server limits. */
export class RequestBudget {
  private remaining = Infinity;
  private resetsAt = 0;

  observe(headers: Record<string, string>, now = Date.now()) {
    // Nested auth/public limiters have different budgets and must not overwrite this one.
    if (Number(headers['ratelimit-limit']) !== 1000) return;
    const remaining = Number(headers['ratelimit-remaining']);
    const reset = Number(headers['ratelimit-reset']);
    if (!Number.isFinite(remaining) || !Number.isFinite(reset) || reset < 0 || reset > 900) return;
    const deadline = now + reset * 1000;
    // Relative reset headers are rounded to seconds. A substantially later
    // deadline identifies a new server window (including a local restart).
    if (deadline < this.resetsAt - 2000) return;
    if (now >= this.resetsAt || deadline > this.resetsAt + 2000) this.remaining = remaining;
    else this.remaining = Math.min(this.remaining, remaining);
    this.resetsAt = Math.max(this.resetsAt, deadline);
  }

  delay(now = Date.now()) {
    // Leave room for the longest transactional journey; only pause between cases.
    return this.remaining < 350 && now < this.resetsAt ? this.resetsAt - now + 1000 : 0;
  }
}
