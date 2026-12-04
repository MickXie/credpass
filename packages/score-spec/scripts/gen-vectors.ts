// Generates Poseidon / accumulator test vectors from the JS reference (circomlibjs)
// for the Solidity tests (PLAN 5.5 / 9.1 fuzz-vs-JS). Deterministic PRNG so output is stable.
// Usage: pnpm --filter @credpass/score-spec gen:vectors
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { poseidon, contentCommitment, leafOf, accumulate, SNARK_SCALAR_FIELD } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../../contracts/test/fixtures/poseidon_vectors.json");

// xorshift-based deterministic bigint generator
let state = 0x2545f4914f6cdd1dn;
function rand64(): bigint {
  state ^= (state << 13n) & 0xffffffffffffffffn;
  state ^= state >> 7n;
  state ^= (state << 17n) & 0xffffffffffffffffn;
  return state & 0xffffffffffffffffn;
}
function randField(): bigint {
  return ((rand64() << 192n) | (rand64() << 128n) | (rand64() << 64n) | rand64()) % SNARK_SCALAR_FIELD;
}

const hex = (x: bigint) => "0x" + x.toString(16).padStart(64, "0");

async function main() {
  const t3: { a: string; b: string; out: string }[] = [];
  const t4: { a: string; b: string; c: string; out: string }[] = [];
  const edge = [0n, 1n, SNARK_SCALAR_FIELD - 1n];
  for (const a of edge) for (const b of edge) t3.push({ a: hex(a), b: hex(b), out: hex(await poseidon([a, b])) });
  for (let i = 0; i < 16; i++) {
    const a = randField(), b = randField(), c = randField();
    t3.push({ a: hex(a), b: hex(b), out: hex(await poseidon([a, b])) });
    t4.push({ a: hex(a), b: hex(b), c: hex(c), out: hex(await poseidon([a, b, c])) });
  }

  // Accumulator sequence: 32 records, mixed weights, increasing timestamps.
  const weights = [1n, 2n, 4n];
  const seq: { cc: string; weight: number; t: number; acc: string }[] = [];
  let acc = 0n;
  let t = 1_800_000_000n;
  for (let i = 0; i < 32; i++) {
    const kind = (rand64() % 6n) + 1n;
    const outcome = rand64() % 2n;
    const salt = randField() >> 8n;
    const cc = await contentCommitment(kind, outcome, salt);
    const w = weights[Number(rand64() % 3n)];
    t += (rand64() % 86400n) + 1n;
    acc = await accumulate(acc, await leafOf(cc, w, t));
    seq.push({ cc: hex(cc), weight: Number(w), t: Number(t), acc: hex(acc) });
  }

  mkdirSync(dirname(out), { recursive: true });
  // Wrap in objects so forge's vm.parseJson can decode struct arrays deterministically.
  writeFileSync(out, JSON.stringify({ t3, t4, seq }, null, 2));
  console.log(`wrote ${out}: t3=${t3.length} t4=${t4.length} seq=${seq.length}`);
}

main();
