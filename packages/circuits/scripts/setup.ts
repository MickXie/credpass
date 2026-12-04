// Groth16 trusted setup (PLAN 5.2):
//   1. fetch phase-1 ptau (PSE Perpetual Powers of Tau, 2^16) if missing — see DECISIONS D-010
//   2. groth16 setup -> credit_0000.zkey
//   3. one team contribution (random entropy) -> credit_final.zkey
//   4. export verification_key.json and Groth16Verifier.sol (into packages/contracts/src/generated)
//   5. print sha256 of every artifact (recorded in docs/ZK.md)
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { paths } from "./paths.js";

const PTAU_NAME = "ppot_0080_16.ptau";
const PTAU_URL = `https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/${PTAU_NAME}`;
const PTAU_BYTES = 75590802;
const ptau = resolve(paths.ptauDir, PTAU_NAME);

const snarkjsBin = resolve(paths.root, "node_modules/snarkjs/build/cli.cjs");
function snarkjs(...args: string[]) {
  console.log(`$ snarkjs ${args.join(" ")}`);
  execFileSync(process.execPath, [snarkjsBin, ...args], { stdio: "inherit" });
}

async function sha256(file: string): Promise<string> {
  const h = createHash("sha256");
  await pipeline(createReadStream(file), h);
  return h.digest("hex");
}

async function main() {
  if (!existsSync(paths.r1cs)) throw new Error("run `pnpm compile` first");
  mkdirSync(paths.ptauDir, { recursive: true });
  mkdirSync(paths.artifacts, { recursive: true });
  mkdirSync(dirname(paths.verifierSol), { recursive: true });

  // Slow links: prefer `curl.exe -L -C - -o ptau/<name> <url>` (resumable) before running this.
  if (existsSync(ptau) && statSync(ptau).size !== PTAU_BYTES) {
    throw new Error(`${ptau} is incomplete (${statSync(ptau).size}/${PTAU_BYTES} bytes); resume the download`);
  }
  if (!existsSync(ptau)) {
    console.log(`downloading ${PTAU_URL}`);
    const res = await fetch(PTAU_URL);
    if (!res.ok || !res.body) throw new Error(`download failed: ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(ptau));
  }

  snarkjs("groth16", "setup", paths.r1cs, ptau, paths.zkey0);
  // Contribute through the JS API so the entropy ("toxic waste") never appears in logs / argv.
  const { zKey } = (await import("snarkjs")) as unknown as {
    zKey: { contribute(a: string, b: string, name: string, entropy: string): Promise<Uint8Array> };
  };
  console.log("$ snarkjs zkey contribute (JS API, entropy not logged)");
  const hash = await zKey.contribute(paths.zkey0, paths.zkeyFinal, "CredPass team contribution #1", randomBytes(64).toString("hex"));
  console.log("contribution hash:", Buffer.from(hash).toString("hex"));
  snarkjs("zkey", "verify", paths.r1cs, ptau, paths.zkeyFinal);
  snarkjs("zkey", "export", "verificationkey", paths.zkeyFinal, paths.vkey);
  snarkjs("zkey", "export", "solidityverifier", paths.zkeyFinal, paths.verifierSol);

  // Pin the generated verifier to the project compiler version.
  const sol = readFileSync(paths.verifierSol, "utf8").replace(/pragma solidity [^;]+;/, "pragma solidity 0.8.24;");
  writeFileSync(paths.verifierSol, sol);

  const files = { ptau, r1cs: paths.r1cs, wasm: paths.wasm, zkey: paths.zkeyFinal, vkey: paths.vkey, verifier: paths.verifierSol };
  const out: Record<string, { sha256: string; bytes: number }> = {};
  for (const [k, f] of Object.entries(files)) out[k] = { sha256: await sha256(f), bytes: statSync(f).size };
  writeFileSync(resolve(paths.artifacts, "hashes.json"), JSON.stringify({ ptauSource: PTAU_URL, ...out }, null, 2));
  console.table(out);
}

// snarkjs worker threads keep the event loop alive, so exit explicitly.
main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
