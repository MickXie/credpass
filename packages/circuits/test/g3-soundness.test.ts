// G3: the holder cannot hide, reorder or tamper with records, or use out-of-range values.
// Each category runs >= 20 random cases; every tampered input must be rejected by the
// witness calculator (constraint failure). Results -> reports/g3.json
import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { accumulatorOf, computeScore, randomSalt, type AttestationPlain } from "@credpass/score-spec";
import { buildInput, type CircuitInput } from "../src/input.js";
import { NOW, randomRecords, rng, witnessOk } from "./helpers.js";
import { paths } from "../scripts/paths.js";

const PER_CATEGORY = Number(process.env.G3_CASES ?? 20);

type Recs = AttestationPlain[];
interface Baseline {
  recs: Recs;
  acc: bigint;
  threshold: bigint;
}

/** A baseline that the circuit accepts: threshold = max(score, 0) so it passes exactly. */
async function baseline(r: ReturnType<typeof rng>, minCount = 2): Promise<Baseline> {
  for (;;) {
    const recs = randomRecords(r, r.int(minCount, 32));
    const { score } = computeScore(recs, NOW);
    if (score < 0n) continue;
    return { recs, acc: await accumulatorOf(recs), threshold: score };
  }
}

const opts = (b: Baseline, extra: Partial<Parameters<typeof buildInput>[1]> = {}) => ({
  meIdKey: 111n,
  now: NOW,
  context: 7n,
  threshold: b.threshold,
  acc: b.acc,
  ...extra,
});

// Each category returns the tampered circuit input (honest on-chain acc unless stated).
const categories: Record<string, (b: Baseline, r: ReturnType<typeof rng>) => Promise<CircuitInput>> = {
  // drop one record but claim the on-chain acc/count
  omitOneRecordKeepCount: async (b, r) => {
    const i = r.int(0, b.recs.length - 1);
    const recs = b.recs.filter((_, j) => j !== i);
    return buildInput(recs, opts(b, { count: BigInt(b.recs.length) }));
  },
  // drop one record and lower count (on-chain acc unchanged)
  omitOneRecordLowerCount: async (b, r) => {
    const i = r.int(0, b.recs.length - 1);
    return buildInput(b.recs.filter((_, j) => j !== i), opts(b, { threshold: 0n }));
  },
  // specifically drop a negative record (adds one if needed) — the attack the design targets
  omitNegativeRecord: async (b, r) => {
    const recs = [...b.recs];
    let idx = recs.findIndex((x) => x.outcome === 0n);
    if (idx < 0) {
      idx = r.int(0, recs.length - 1);
      recs[idx] = { ...recs[idx], outcome: 0n };
    }
    const acc = await accumulatorOf(recs);
    return buildInput(recs.filter((_, j) => j !== idx), { ...opts(b), acc, threshold: 0n });
  },
  swapTwoRecords: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 2);
    [recs[i], recs[i + 1]] = [recs[i + 1], recs[i]];
    if (recs[i].salt === recs[i + 1].salt) recs[i] = { ...recs[i], salt: randomSalt() };
    return buildInput(recs, opts(b, { threshold: 0n }));
  },
  flipOutcome: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], outcome: 1n - recs[i].outcome };
    return buildInput(recs, opts(b, { threshold: 0n }));
  },
  changeWeight: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    const others = ([1n, 2n, 4n] as const).filter((w) => w !== recs[i].weight);
    recs[i] = { ...recs[i], weight: r.pick(others) };
    return buildInput(recs, opts(b, { threshold: 0n }));
  },
  changeTimestamp: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], t: recs[i].t - BigInt(r.int(1, 86400)) };
    return buildInput(recs, opts(b, { threshold: 0n }));
  },
  changeSalt: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], salt: randomSalt() };
    return buildInput(recs, opts(b, { threshold: 0n }));
  },
  changeKind: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], kind: recs[i].kind + 1n };
    return buildInput(recs, opts(b, { threshold: 0n }));
  },
  // records match an OLD accumulator, but the chain already has one more record
  staleAccumulator: async (b) => {
    const old = b.recs.slice(0, -1);
    return buildInput(old, { ...opts(b), acc: b.acc, count: BigInt(old.length), threshold: 0n });
  },
  // self-consistent acc, but a record dated in the future
  futureTimestamp: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], t: NOW + BigInt(r.int(1, 1000)) };
    return buildInput(recs, { ...opts(b), acc: await accumulatorOf(recs), threshold: 0n });
  },
  // self-consistent acc, weight outside {1,2,4}
  weightOutsideSet: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], weight: r.pick([0n, 3n, 5n, 8n, 100n]) };
    return buildInput(recs, { ...opts(b), acc: await accumulatorOf(recs), threshold: 0n });
  },
  // self-consistent acc, outcome not boolean (e.g. 2 to double-count a positive)
  outcomeNotBoolean: async (b, r) => {
    const recs = [...b.recs];
    const i = r.int(0, recs.length - 1);
    recs[i] = { ...recs[i], outcome: r.pick([2n, 3n, 10n]) };
    return buildInput(recs, { ...opts(b), acc: await accumulatorOf(recs), threshold: 0n });
  },
  countAboveN: async (b, r) => {
    const input = await buildInput(b.recs, opts(b, { threshold: 0n }));
    input.count = String(r.int(33, 63));
    return input;
  },
  thresholdTooHigh: async (b) => buildInput(b.recs, opts(b, { threshold: b.threshold + 1n })),
  thresholdOutOfRange: async (b, r) =>
    buildInput(b.recs, opts(b, { threshold: (1n << 32n) + BigInt(r.int(0, 1000)) })),
};

describe("G3 soundness negative tests", () => {
  it(`rejects every tampered input (${PER_CATEGORY} per category)`, async () => {
    const r = rng(424242);
    const results: Record<string, { cases: number; rejected: number; baselineAccepted: number }> = {};
    for (const [name, tamper] of Object.entries(categories)) {
      let rejected = 0;
      let baselineAccepted = 0;
      for (let k = 0; k < PER_CATEGORY; k++) {
        const b = await baseline(r);
        // sanity: the untampered baseline must be accepted
        if (await witnessOk(await buildInput(b.recs, opts(b)))) baselineAccepted++;
        if (!(await witnessOk(await tamper(b, r)))) rejected++;
      }
      results[name] = { cases: PER_CATEGORY, rejected, baselineAccepted };
    }
    mkdirSync(resolve(paths.root, "reports"), { recursive: true });
    writeFileSync(resolve(paths.root, "reports/g3.json"), JSON.stringify(results, null, 2));
    console.table(results);
    for (const [name, v] of Object.entries(results)) {
      expect(v.baselineAccepted, `${name} baseline`).toBe(v.cases);
      expect(v.rejected, name).toBe(v.cases);
    }
  }, 3_600_000);
});
