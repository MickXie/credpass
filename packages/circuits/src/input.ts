// Build circuit inputs from plaintext records (shared by tests, fixture script, frontend worker).
import { N, accumulatorOf, type AttestationPlain } from "@credpass/score-spec";

export interface CircuitInput {
  meIdKey: string;
  acc: string;
  count: string;
  now: string;
  threshold: string;
  context: string;
  kind: string[];
  outcome: string[];
  salt: string[];
  weight: string[];
  t: string[];
}

export interface BuildOptions {
  meIdKey: bigint;
  now: bigint;
  threshold: bigint;
  context: bigint;
  /** Override the accumulator (defaults to the honest accumulator of `records`). */
  acc?: bigint;
  /** Override count (defaults to records.length). */
  count?: bigint;
}

/** Padding slot: any values that satisfy per-slot range checks (weight must be 1/2/4). */
const PAD: AttestationPlain = { kind: 0n, outcome: 0n, salt: 0n, weight: 1n, t: 0n };

export async function buildInput(records: AttestationPlain[], o: BuildOptions): Promise<CircuitInput> {
  if (records.length > N) throw new Error(`at most ${N} records`);
  const padded = [...records, ...Array.from({ length: N - records.length }, () => PAD)];
  const acc = o.acc ?? (await accumulatorOf(records));
  const s = (x: bigint) => x.toString();
  return {
    meIdKey: s(o.meIdKey),
    acc: s(acc),
    count: s(o.count ?? BigInt(records.length)),
    now: s(o.now),
    threshold: s(o.threshold),
    context: s(o.context),
    kind: padded.map((r) => s(r.kind)),
    outcome: padded.map((r) => s(r.outcome)),
    salt: padded.map((r) => s(r.salt)),
    weight: padded.map((r) => s(r.weight)),
    t: padded.map((r) => s(r.t)),
  };
}

/** Public signals in contract order [meIdKey, acc, count, now, threshold, context]. */
export function publicSignalsOf(input: CircuitInput): string[] {
  return [input.meIdKey, input.acc, input.count, input.now, input.threshold, input.context];
}
