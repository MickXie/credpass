// Reference implementation of the CredPass score rules (see ../SPEC.md).
// The circuit, frontend and evaluation scripts must match this bit-for-bit.

export const N = 32;
export const BASE = 50n;
export const NEG_MULTIPLIER = 3n;
export const DAY = 86400n;
export const DECAY_90 = 90n * DAY;
export const DECAY_180 = 180n * DAY;
export const DECAY_365 = 365n * DAY;
export const SNARK_SCALAR_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export const TIER_WEIGHT: Record<number, bigint> = { 1: 1n, 2: 2n, 3: 4n };
export const VALID_WEIGHTS = [1n, 2n, 4n] as const;

export const KIND = {
  RENT_ON_TIME: 1,
  EVENT_ATTENDANCE: 2,
  DELIVERY_ON_TIME: 3,
  LOAN_REPAID: 4,
  LOAN_DEFAULT: 5,
  DEMO_DAY: 6,
  CORRECTION: 100,
} as const;

export interface AttestationPlain {
  kind: bigint;
  outcome: bigint; // 0 negative, 1 positive
  salt: bigint;
  weight: bigint; // 1, 2 or 4
  t: bigint; // unix seconds
}

export function decayOf(age: bigint): bigint {
  if (age < 0n) throw new Error("attestation timestamp is in the future");
  if (age < DECAY_90) return 4n;
  if (age < DECAY_180) return 2n;
  if (age < DECAY_365) return 1n;
  return 0n;
}

export interface ScoreBreakdown {
  pos: bigint;
  neg: bigint;
  score: bigint; // BASE + pos - neg, may be negative
}

export function computeScore(
  records: Pick<AttestationPlain, "outcome" | "weight" | "t">[],
  now: bigint,
): ScoreBreakdown {
  if (records.length > N) throw new Error(`more than ${N} attestations`);
  let pos = 0n;
  let neg = 0n;
  for (const r of records) {
    if (r.outcome !== 0n && r.outcome !== 1n) throw new Error("outcome must be 0 or 1");
    if (!VALID_WEIGHTS.includes(r.weight as 1n | 2n | 4n)) throw new Error("invalid weight");
    const c = r.weight * decayOf(now - r.t);
    if (r.outcome === 1n) pos += c;
    else neg += c * NEG_MULTIPLIER;
  }
  return { pos, neg, score: BASE + pos - neg };
}

/** Threshold check exactly as constrained in the circuit: BASE + pos >= neg + threshold */
export function passesThreshold(
  records: Pick<AttestationPlain, "outcome" | "weight" | "t">[],
  now: bigint,
  threshold: bigint,
): boolean {
  const { pos, neg } = computeScore(records, now);
  return BASE + pos >= neg + threshold;
}
