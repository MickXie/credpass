// G4: circuit threshold decision == JS reference (packages/score-spec), random cases.
// For each case with JS score S:
//   S >= 0 : threshold = S must PASS and threshold = S + 1 must FAIL  (pins the exact score)
//   S <  0 : threshold = 0 must FAIL
// Number of cases: env G4_CASES (default 1000). Results -> reports/g4.json
import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeScore } from "@credpass/score-spec";
import { buildInput } from "../src/input.js";
import { NOW, randomRecords, rng, witnessOk } from "./helpers.js";
import { paths } from "../scripts/paths.js";

const CASES = Number(process.env.G4_CASES ?? 1000);

describe("G4 circuit vs JS reference", () => {
  it(`agrees on ${CASES} random cases`, async () => {
    const r = rng(20261204);
    let agree = 0;
    const mismatches: unknown[] = [];
    const countHistogram = new Array(33).fill(0);
    let negativeScores = 0;
    const started = Date.now();

    for (let k = 0; k < CASES; k++) {
      // bias toward edge counts 0 and 32
      const count = k % 50 === 0 ? 32 : k % 50 === 1 ? 0 : r.int(0, 32);
      countHistogram[count]++;
      const recs = randomRecords(r, count);
      const { score } = computeScore(recs, NOW);
      const base = { meIdKey: 111n, now: NOW, context: BigInt(k + 1) };

      let ok: boolean;
      if (score >= 0n) {
        const atS = await witnessOk(await buildInput(recs, { ...base, threshold: score }));
        const aboveS = await witnessOk(await buildInput(recs, { ...base, threshold: score + 1n }));
        ok = atS && !aboveS;
      } else {
        negativeScores++;
        ok = !(await witnessOk(await buildInput(recs, { ...base, threshold: 0n })));
      }
      if (ok) agree++;
      else mismatches.push({ k, count, score: score.toString() });
    }

    const report = {
      cases: CASES,
      agree,
      rate: agree / CASES,
      negativeScores,
      countHistogram,
      seconds: (Date.now() - started) / 1000,
      mismatches: mismatches.slice(0, 20),
    };
    mkdirSync(resolve(paths.root, "reports"), { recursive: true });
    writeFileSync(resolve(paths.root, "reports/g4.json"), JSON.stringify(report, null, 2));
    console.log(`G4: ${agree}/${CASES} agree (${report.seconds}s)`);
    expect(agree).toBe(CASES);
  }, 3_600_000);
});
