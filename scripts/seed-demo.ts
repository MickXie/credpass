// Prepare a running stack for a 3-minute live demo (docs/DEMO.md).
// Does the slow, boring parts ahead of time so the live demo only shows the interesting ones:
//   - landlord / club / platform: bind ME ID, apply as issuer, admin approves (tiers 3 / 2 / 2)
//   - 阿華: bind, borrow without proof, repay (+ pool record), borrow again, loan overdue, marked default (- record)
// Left for the live demo: 小明 binds, issuers attest to 小明, 小明 proves and borrows at 50%,
// 阿華's new wallet binds to the same ME ID and inherits the default.
//
// Usage (after `pnpm --filter @credpass/scripts dev:stack`):
//   pnpm --filter @credpass/scripts seed:demo
// Env overrides: RPC_URL, BACKEND_URL, DEPLOYMENTS (path). On a non-anvil chain the keys come from .env
// (same names as e2e.ts) and the overdue step waits for the real loan duration.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseEventLogs,
  parseEther,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const BACKEND = process.env.BACKEND_URL ?? "http://127.0.0.1:8787";
const dep = JSON.parse(readFileSync(process.env.DEPLOYMENTS ?? resolve(root, "deployments/local.json"), "utf8"));

const abiOf = (name: string): Abi =>
  JSON.parse(readFileSync(resolve(root, `packages/contracts/out/${name}.sol/${name}.json`), "utf8")).abi;
const ABI = { id: abiOf("IdentityRegistry"), iss: abiOf("IssuerRegistry"), pool: abiOf("CredLendPool") };

// anvil's well-known public dev keys (never hold real funds); same accounts as the frontend demo selector
const ANVIL: Record<string, Hex> = {
  deployer: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  landlord: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  club: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  platform: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  bob: "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e",
};
const ENV_NAME: Record<string, string> = {
  deployer: "DEPLOYER_PRIVATE_KEY",
  landlord: "ISSUER1_PRIVATE_KEY",
  club: "ISSUER2_PRIVATE_KEY",
  platform: "ISSUER3_PRIVATE_KEY",
  bob: "HOLDER2_PRIVATE_KEY",
};

const pc = createPublicClient({ transport: http(RPC) });
const chainId = await pc.getChainId();
const LOCAL = chainId === 31337;
const chain = defineChain({ id: chainId, name: `chain-${chainId}`, nativeCurrency: { name: "MEC", symbol: "MEC", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const UNIT = LOCAL ? parseEther("1") : BigInt(process.env.E2E_UNIT_WEI ?? parseEther("0.01").toString());

function account(name: string): PrivateKeyAccount {
  const k = LOCAL ? ANVIL[name] : (process.env[ENV_NAME[name]] as Hex | undefined);
  if (!k) throw new Error(`missing ${ENV_NAME[name]} in .env`);
  return privateKeyToAccount(k);
}
const acct = Object.fromEntries(Object.keys(ANVIL).map((n) => [n, account(n)])) as Record<keyof typeof ANVIL, PrivateKeyAccount>;

async function send(who: PrivateKeyAccount, label: string, address: Address, abi: Abi, functionName: string, args: unknown[] = [], value?: bigint) {
  const wc = createWalletClient({ account: who, chain, transport: http(RPC) });
  const { request } = await pc.simulateContract({ account: who, address, abi, functionName, args, value } as never);
  const hash = await wc.writeContract(request as never);
  const receipt = await pc.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${label} reverted (${hash})`);
  console.log(`✔ ${label}  ${hash}`);
  return receipt;
}
const read = <T>(address: Address, abi: Abi, functionName: string, args: unknown[] = []) =>
  pc.readContract({ address, abi, functionName, args }) as Promise<T>;

async function bind(who: PrivateKeyAccount, name: string) {
  if ((await read<bigint>(dep.IdentityRegistry, ABI.id, "meIdKeyOf", [who.address])) !== 0n) {
    console.log(`· ${name} already bound`);
    return;
  }
  const issuedAt = Math.floor(Date.now() / 1000);
  // must match bindRequestMessage() in packages/backend/src/app.ts
  const message = `CredPass: request ME ID binding\naddress: ${who.address}\nissuedAt: ${issuedAt}`;
  const signature = await who.signMessage({ message });
  const res = await fetch(`${BACKEND}/registrar/bind-auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ evmAddress: who.address, issuedAt, signature }),
  });
  const auth = await res.json();
  if (!res.ok) throw new Error(`registrar refused ${name}: ${auth.error}`);
  await send(who, `bind ${name}`, dep.IdentityRegistry, ABI.id, "bind", [BigInt(auth.meIdKey), BigInt(auth.deadline), auth.signature]);
}

async function borrowNoProof(who: PrivateKeyAccount, label: string): Promise<bigint> {
  const collateral = await read<bigint>(dep.CredLendPool, ABI.pool, "requiredCollateral", [UNIT, 0n]);
  const r = await send(who, label, dep.CredLendPool, ABI.pool, "borrow", [UNIT, 0n, 0n, 0n, Array(8).fill(0n)], collateral);
  const ev = parseEventLogs({ abi: ABI.pool, logs: r.logs, eventName: "Borrowed" })[0] as unknown as { args: { loanId: bigint } };
  return ev.args.loanId;
}

console.log(`seeding demo on chain ${chainId} (${RPC}), backend ${BACKEND}`);

// ---- issuers: bind, apply, approve
const issuers = [
  { key: "landlord", name: "海大租屋房東", tier: 3 },
  { key: "club", name: "資工系學會", tier: 2 },
  { key: "platform", name: "接案平台 Demo", tier: 2 },
] as const;
for (const i of issuers) {
  const who = acct[i.key];
  await bind(who, i.name);
  const info = await read<{ exists: boolean; active: boolean }>(dep.IssuerRegistry, ABI.iss, "getIssuer", [who.address]);
  if (!info.exists) await send(who, `${i.name} applies as issuer`, dep.IssuerRegistry, ABI.iss, "applyAsIssuer", [i.name], BigInt(dep.minStake));
  if (!info.active) await send(acct.deployer, `admin approves ${i.name} (tier ${i.tier})`, dep.IssuerRegistry, ABI.iss, "approve", [who.address, i.tier]);
}

// ---- 阿華: one repaid loan (+), then one defaulted loan (-)
await bind(acct.bob, "阿華");
const first = await borrowNoProof(acct.bob, "阿華 borrows 1 unit at 150% (no proof)");
await send(acct.bob, "阿華 repays -> pool writes a positive record", dep.CredLendPool, ABI.pool, "repay", [first], UNIT);
const second = await borrowNoProof(acct.bob, "阿華 borrows again at 150%");
const duration = Number(dep.loanDuration);
if (LOCAL) {
  await pc.request({ method: "evm_increaseTime" as never, params: [duration + 1] as never });
  await pc.request({ method: "evm_mine" as never, params: [] as never });
  console.log(`· anvil time advanced ${duration + 1}s`);
} else {
  console.log(`· waiting ${duration + 20}s for the loan to become overdue…`);
  await new Promise((r) => setTimeout(r, (duration + 20) * 1000));
}
await send(acct.deployer, "loan marked defaulted -> negative record on 阿華's ME ID", dep.CredLendPool, ABI.pool, "markDefault", [second]);

console.log("\ndemo seeded. Live part: see docs/DEMO.md");
