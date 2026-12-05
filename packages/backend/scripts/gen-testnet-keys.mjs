// One-off helper: generate fresh testnet-only EVM keys and write them into <repo>/.env
// Usage: node scripts/gen-testnet-keys.mjs   (run from packages/backend; refuses to overwrite an existing .env)
// The file it writes is gitignored. Keys are printed nowhere: only the addresses are echoed.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../..");
const envPath = resolve(root, ".env");

if (existsSync(envPath)) {
  console.error(".env already exists, refusing to overwrite:", envPath);
  process.exit(1);
}

const roles = [
  "DEPLOYER_PRIVATE_KEY",
  "REGISTRAR_PRIVATE_KEY",
  "ISSUER1_PRIVATE_KEY",
  "ISSUER2_PRIVATE_KEY",
  "ISSUER3_PRIVATE_KEY",
  "HOLDER1_PRIVATE_KEY",
  "HOLDER2_PRIVATE_KEY",
  "HOLDER2_ALT_PRIVATE_KEY",
];

const allKeys = new Set();
const lines = [];
const summary = [];
for (const role of roles) {
  let pk;
  do {
    pk = generatePrivateKey();
  } while (allKeys.has(pk));
  allKeys.add(pk);
  const acct = privateKeyToAccount(pk);
  lines.push(`${role}=${pk}`);
  summary.push(`${role.replace("_PRIVATE_KEY", "").padEnd(12)} ${acct.address}`);
}

const template = readFileSync(resolve(root, ".env.example"), "utf8");

const header = `# Generated ${new Date().toISOString()} — TESTNET ONLY keys, never commit this file.
# Addresses:
${summary.map((s) => `#   ${s}`).join("\n")}

`;

let body = template.replace(
  /^(DEPLOYER_PRIVATE_KEY|REGISTRAR_PRIVATE_KEY|ISSUER1_PRIVATE_KEY|ISSUER2_PRIVATE_KEY|ISSUER3_PRIVATE_KEY|HOLDER1_PRIVATE_KEY|HOLDER2_PRIVATE_KEY|HOLDER2_ALT_PRIVATE_KEY)=.*$/gm,
  ""
);
body = body.replace(/\n{3,}/g, "\n\n");

const keyBlock = `# ===== Keys (TESTNET ONLY, never commit real .env) =====
# Deployer: deploys contracts, acts as admin in demo
${lines[0]}
# Registrar: signs EIP-712 Bind authorisations (must differ from deployer)
${lines[1]}
# Demo issuers (landlord / student club / freelance platform)
${lines[2]}
${lines[3]}
${lines[4]}
# Demo holders
${lines[5]}
${lines[6]}
# Bob's "new wallet" for the Sybil demo (registrar mock maps it to HOLDER2's ME ID)
${lines[7]}
`;

body = body.replace(/# ===== Keys \(TESTNET ONLY, never commit real \.env\) =====[\s\S]*?(?=# e2e amount unit)/, keyBlock);

writeFileSync(envPath, header + body, "utf8");

console.log("Wrote", envPath);
console.log(summary.join("\n"));
