export type Kind = 'recognition' | 'image';

export interface Limits {
  perMinute: number;
  concurrent: number;
  /** Paid calls per code and UTC day. */
  daily: Record<Kind, number>;
}

export const DEFAULT_LIMITS: Limits = { perMinute: 30, concurrent: 4, daily: { recognition: 200, image: 40 } };

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Use made of one access code. It lives in memory: a restart clears it, so the provider's own spend cap stays the last word. */
export class Usage {
  private minute = 0;
  private requests = 0;
  private day = 0;
  private spent: Record<Kind, number> = { recognition: 0, image: 0 };
  private running = 0;
  private readonly limits: Limits;
  private readonly now: () => number;

  constructor(limits: Limits, now: () => number) {
    this.limits = limits;
    this.now = now;
  }

  /** Admits a request, which must call `leave` when it ends, or says why not. */
  enter(): 'rate_limited' | 'busy' | null {
    const minute = Math.floor(this.now() / MINUTE);
    if (minute !== this.minute) {
      this.minute = minute;
      this.requests = 0;
    }
    if (this.requests >= this.limits.perMinute) return 'rate_limited';
    if (this.running >= this.limits.concurrent) return 'busy';
    this.requests += 1;
    this.running += 1;
    return null;
  }

  leave(): void {
    this.running -= 1;
  }

  /** Charged before the call: a failed or abandoned one can still be billed by the provider. */
  spend(kind: Kind): boolean {
    const day = Math.floor(this.now() / DAY);
    if (day !== this.day) {
      this.day = day;
      this.spent = { recognition: 0, image: 0 };
    }
    if (this.spent[kind] >= this.limits.daily[kind]) return false;
    this.spent[kind] += 1;
    return true;
  }
}
