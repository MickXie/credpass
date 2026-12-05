// Local dev stack for the frontend: anvil (8545) + full deploy (Groth16) + backend (8787).
// Usage: pnpm --filter @credpass/scripts dev:stack   (Ctrl+C to stop)
// ANVIL_PORT / BACKEND_PORT / DEPLOYMENTS_OUT override the defaults (the Playwright E2E runs its own stack on 8546 / 8788).
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { buildApp } from "@credpass/backend/app";
import { MockMeIdProvider } from "@credpass/backend/meid";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ANVIL_PORT = process.env.ANVIL_PORT ?? "8545";
const BACKEND_PORT = Number(process.env.BACKEND_PORT ?? 8787);
const RPC = `http://127.0.0.1:${ANVIL_PORT}`;
const DEPLOYER = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex; // anvil #0
const REGISTRAR = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as Hex; // anvil #1
// anvil #6 (阿華) and #7 (阿華的新錢包, mapped to the same ME ID) — derived from the public dev keys
const BOB = privateKeyToAccount("0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e").address;
const BOB_NEW = privateKeyToAccount("0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356").address;

const anvil = spawn("anvil", ["--port", ANVIL_PORT, "--silent"], { stdio: "ignore" });
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    anvil.kill();
    process.exit(0);
  });
}
await new Promise((r) => setTimeout(r, 1500));

// DEPLOYMENTS_OUT (relative to the repo root) lets the Playwright E2E write deployments/e2e.json.
// forge runs in packages/contracts and, on Windows, refuses absolute write paths (D-013), so it gets
// the same file as a path relative to its cwd; both come from `out`, so they cannot disagree.
const contractsDir = resolve(root, "packages/contracts");
const out = resolve(root, process.env.DEPLOYMENTS_OUT ?? "deployments/local.json");
const outForForge = relative(contractsDir, out);
execFileSync("forge", ["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--broadcast"], {
  cwd: contractsDir,
  stdio: "inherit",
  env: {
    ...process.env,
    DEPLOYER_PRIVATE_KEY: DEPLOYER,
    REGISTRAR_ADDRESS: privateKeyToAccount(REGISTRAR).address,
    PROOF_BACKEND: "groth16",
    POOL_SEED_WEI: (100n * 10n ** 18n).toString(),
    LOAN_DURATION_SEC: process.env.LOAN_DURATION_SEC ?? "300",
    MIN_STAKE_WEI: (10n ** 16n).toString(),
    DEPLOYMENTS_OUT: outForForge,
  },
});
const dep = JSON.parse(readFileSync(out, "utf8"));
const pc = createPublicClient({ transport: http(RPC) });
const abi = parseAbi(["function nonces(address) view returns (uint256)", "function meIdKeyOf(address) view returns (uint256)"]);

const app = buildApp({
  registrarPrivateKey: REGISTRAR,
  chainId: await pc.getChainId(),
  identityRegistry: dep.IdentityRegistry,
  meId: new MockMeIdProvider({ [BOB_NEW.toLowerCase()]: `did:me:mock:${BOB.toLowerCase()}` }),
  rpcUrl: RPC,
  readNonce: (a) => pc.readContract({ address: dep.IdentityRegistry, abi, functionName: "nonces", args: [a] }),
  readMeIdKey: (a) => pc.readContract({ address: dep.IdentityRegistry, abi, functionName: "meIdKeyOf", args: [a] }),
});
await app.listen({ port: BACKEND_PORT, host: "127.0.0.1" });
console.log(`dev stack ready: anvil :${ANVIL_PORT}, backend :${BACKEND_PORT} — now run the frontend (pnpm --filter @credpass/frontend dev)`);
