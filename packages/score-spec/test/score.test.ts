import { describe, expect, it } from "vitest";
import {
  BASE,
  DAY,
  computeScore,
  decayOf,
  passesThreshold,
  accumulatorOf,
  poseidon,
  meIdKeyFromDid,
  randomSalt,
  SNARK_SCALAR_FIELD,
} from "../src/index.js";

const NOW = 1_800_000_000n;

describe("decayOf", () => {
  it("uses strict-less-than boundaries", () => {
    expect(decayOf(0n)).toBe(4n);
    expect(decayOf(90n * DAY - 1n)).toBe(4n);
    expect(decayOf(90n * DAY)).toBe(2n);
    expect(decayOf(180n * DAY - 1n)).toBe(2n);
    expect(decayOf(180n * DAY)).toBe(1n);
    expect(decayOf(365n * DAY - 1n)).toBe(1n);
    expect(decayOf(365n * DAY)).toBe(0n);
  });
  it("rejects future timestamps", () => {
    expect(() => decayOf(-1n)).toThrow();
  });
});

describe("computeScore", () => {
  it("matches the spec example: 3 recent tier-2 positives -> 74", () => {
    const recs = [0n, 1n, 2n].map((i) => ({ outcome: 1n, weight: 2n, t: NOW - i * DAY }));
    const s = computeScore(recs, NOW);
    expect(s.pos).toBe(24n);
    expect(s.neg).toBe(0n);
    expect(s.score).toBe(74n);
    expect(passesThreshold(recs, NOW, 60n)).toBe(true);
    expect(passesThreshold(recs, NOW, 80n)).toBe(false);
  });

  it("empty history scores BASE", () => {
    expect(computeScore([], NOW).score).toBe(BASE);
  });

  it("negative records weigh 3x", () => {
    const s = computeScore([{ outcome: 0n, weight: 4n, t: NOW }], NOW);
    expect(s.neg).toBe(48n);
    expect(s.score).toBe(2n);
  });

  it("score may go negative", () => {
    const recs = Array.from({ length: 5 }, () => ({ outcome: 0n, weight: 4n, t: NOW }));
    expect(computeScore(recs, NOW).score).toBe(50n - 240n);
    expect(passesThreshold(recs, NOW, 0n)).toBe(false);
  });

  it("rejects bad weight / outcome / too many records", () => {
    expect(() => computeScore([{ outcome: 1n, weight: 3n, t: NOW }], NOW)).toThrow();
    expect(() => computeScore([{ outcome: 2n, weight: 1n, t: NOW }], NOW)).toThrow();
    const many = Array.from({ length: 33 }, () => ({ outcome: 1n, weight: 1n, t: NOW }));
    expect(() => computeScore(many, NOW)).toThrow();
  });
});

describe("poseidon / accumulator", () => {
  it("matches the circomlib reference vector Poseidon([1,2])", async () => {
    // Known vector from circomlib's poseidon test suite
    expect(await poseidon([1n, 2n])).toBe(
      7853200120776062878684798364095072458815029376092732009249414926327459813530n,
    );
  });

  it("poseidon-lite matches circomlibjs on 200 random inputs", async () => {
    const { buildPoseidon } = await import("circomlibjs");
    const ref = (await buildPoseidon()) as ((x: bigint[]) => Uint8Array) & { F: { toObject(x: Uint8Array): bigint } };
    for (let i = 0; i < 100; i++) {
      const a = randomSalt(), b = randomSalt(), c = randomSalt();
      expect(await poseidon([a, b])).toBe(ref.F.toObject(ref([a, b])));
      expect(await poseidon([a, b, c])).toBe(ref.F.toObject(ref([a, b, c])));
    }
  });

  it("empty accumulator is 0 and order matters", async () => {
    expect(await accumulatorOf([])).toBe(0n);
    const a = { kind: 1n, outcome: 1n, salt: 11n, weight: 2n, t: NOW };
    const b = { kind: 2n, outcome: 0n, salt: 22n, weight: 1n, t: NOW + 5n };
    expect(await accumulatorOf([a, b])).not.toBe(await accumulatorOf([b, a]));
  });

  it("meIdKey is inside the field and deterministic", () => {
    const k = meIdKeyFromDid("did:me:example");
    expect(k).toBe(meIdKeyFromDid("did:me:example"));
    expect(k < SNARK_SCALAR_FIELD).toBe(true);
  });

  it("random salt is at most 248 bits", () => {
    for (let i = 0; i < 50; i++) expect(randomSalt() < 1n << 248n).toBe(true);
  });
});
