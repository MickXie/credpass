import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const paths = {
  root,
  circuit: resolve(root, "circuits/credit.circom"),
  build: resolve(root, "build"),
  r1cs: resolve(root, "build/credit.r1cs"),
  sym: resolve(root, "build/credit.sym"),
  wasm: resolve(root, "build/credit_js/credit.wasm"),
  ptauDir: resolve(root, "ptau"),
  zkey0: resolve(root, "build/credit_0000.zkey"),
  zkeyFinal: resolve(root, "build/credit_final.zkey"),
  // Committed artifacts (small enough, needed by frontend / contracts / judges)
  artifacts: resolve(root, "artifacts"),
  vkey: resolve(root, "artifacts/verification_key.json"),
  verifierSol: resolve(root, "../contracts/src/generated/Groth16Verifier.sol"),
  contractsFixture: resolve(root, "../contracts/test/fixtures/groth16_proof.json"),
  zkDoc: resolve(root, "../../docs/ZK.md"),
};
