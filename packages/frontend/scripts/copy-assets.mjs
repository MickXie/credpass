// Copies circuit artifacts, contract ABIs and the deployment file into the frontend.
// DEPLOYMENTS_FILE selects the network (default deployments/local.json).
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fe = resolve(here, "..");
const root = resolve(fe, "../..");

mkdirSync(resolve(fe, "public/zk"), { recursive: true });
for (const f of ["credit.wasm", "credit_final.zkey"]) {
  copyFileSync(resolve(root, "packages/circuits/artifacts", f), resolve(fe, "public/zk", f));
}

const dep = resolve(root, process.env.DEPLOYMENTS_FILE ?? "deployments/local.json");
if (existsSync(dep)) copyFileSync(dep, resolve(fe, "public/deployments.json"));
else console.warn(`[copy-assets] ${dep} not found: deploy contracts first`);

const abis = {};
for (const n of ["IdentityRegistry", "IssuerRegistry", "AttestationRegistry", "CredLendPool"]) {
  abis[n] = JSON.parse(readFileSync(resolve(root, `packages/contracts/out/${n}.sol/${n}.json`), "utf8")).abi;
}
mkdirSync(resolve(fe, "src/generated"), { recursive: true });
writeFileSync(resolve(fe, "src/generated/abis.json"), JSON.stringify(abis));
console.log("[copy-assets] zk artifacts, deployments.json and ABIs ready");
