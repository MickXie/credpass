// End-to-end flow with REAL Groth16 proofs (PLAN 9.3 / Phase 5 G1).
//   --local   : spawns anvil, uses anvil's public dev keys, writes docs/E2E-LOCAL.md
//   --testnet : uses ME_RPC_URL + keys from .env, writes docs/EVIDENCE.md
// Flow: deploy -> bind (via Registrar) -> issuers apply/approve -> attest -> prove >=80 ->
//       borrow at 50% -> repay (pool writes + record) -> re-prove -> Bob borrows at 100% ->
//       default (pool writes - record) -> Bob's new wallet resolves to same ME ID ->
//       stale "clean" proof rejected on chain; fresh proof impossible (circuit rejects).
import { config as loadEnv } from "dotenv";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatEther,
  http,
  parseEther,
  parseEventLogs,
  type Abi,
  type Address,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import * as snarkjs from "snarkjs";
import { buildApp, bindRequestMessage } from "@credpass/backend/app";
import { MockMeIdProvider } from "@credpass/backend/meid";
import { buildInput } from "@credpass/circuits/input";
import { computeScore, contentCommitment, randomSalt, KIND, accumulatorOf, type AttestationPlain } from "@credpass/score-spec";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// pnpm --filter runs with cwd=<repo>/packages/scripts, so load the repo-root .env explicitly.
loadEnv({ path: resolve(root, ".env") });
const contractsDir = resolve(root, "packages/contracts");
const WASM = resolve(root, "packages/circuits/artifacts/credit.wasm");
const ZKEY = resolve(root, "packages/circuits/artifacts/credit_final.zkey");
const LOCAL = !process.argv.includes("--testnet");

// anvil's well-known public dev keys (never hold real funds)
const ANVIL_KEYS = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba",
  "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e",
  "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356",
] as Hex[];

function key(envName: string, localIndex: number): Hex {
  if (LOCAL) return ANVIL_KEYS[localIndex];
  const v = process.env[envName];
  if (!v) throw new Error(`missing ${envName} in .env`);
  return v as Hex;
}

const RPC = LOCAL ? "http://127.0.0.1:8645" : (process.env.ME_RPC_URL ?? "http://118.175.0.249:8545");
const UNIT = LOCAL ? parseEther("1") : BigInt(process.env.E2E_UNIT_WEI ?? parseEther("0.01").toString());
const LOAN_DURATION = Number(process.env.LOAN_DURATION_SEC ?? 300);

const acct = {
  deployer: privateKeyToAccount(key("DEPLOYER_PRIVATE_KEY", 0)),
  registrarPk: key("REGISTRAR_PRIVATE_KEY", 1),
  landlord: privateKeyToAccount(key("ISSUER1_PRIVATE_KEY", 2)),
  club: privateKeyToAccount(key("ISSUER2_PRIVATE_KEY", 3)),
  platform: privateKeyToAccount(key("ISSUER3_PRIVATE_KEY", 4)),
  alice: privateKeyToAccount(key("HOLDER1_PRIVATE_KEY", 5)),
  bob: privateKeyToAccount(key("HOLDER2_PRIVATE_KEY", 6)),
  bobNew: privateKeyToAccount(key("HOLDER2_ALT_PRIVATE_KEY", 7)),
};

interface Step {
  label: string;
  hash?: Hex;
  gasUsed?: bigint;
  ok: boolean;
  note?: string;
  ms?: number;
}
const steps: Step[] = [];
const log = (s: Step) => {
  steps.push(s);
  console.log(`${s.ok ? "✔" : "✘"} ${s.label}${s.hash ? ` ${s.hash}` : ""}${s.gasUsed ? ` gas=${s.gasUsed}` : ""}${s.note ? ` — ${s.note}` : ""}`);
};

function abiOf(name: string): Abi {
  return JSON.parse(readFileSync(resolve(contractsDir, `out/${name}.sol/${name}.json`), "utf8")).abi;
}
const ABI = {
  identity: abiOf("IdentityRegistry"),
  issuers: abiOf("IssuerRegistry"),
  attestations: abiOf("AttestationRegistry"),
  pool: abiOf("CredLendPool"),
};
const ALL_ABI = [...ABI.identity, ...ABI.issuers, ...ABI.attestations, ...ABI.pool] as Abi;

async function main() {
  let anvil: ChildProcess | undefined;
  if (LOCAL) {
    anvil = spawn("anvil", ["--port", "8645", "--silent"], { stdio: "ignore" });
    await new Promise((r) => setTimeout(r, 1500));
  }
  try {
    await run();
  } finally {
    anvil?.kill();
  }
}

async function run() {
  const pc0 = createPublicClient({ transport: http(RPC) });
  const chainId = await pc0.getChainId();
  const chain = defineChain({
    id: chainId,
    name: LOCAL ? "anvil" : "ME testnet",
    nativeCurrency: { name: "MEC", symbol: "MEC", decimals: 18 },
    rpcUrls: { default: { http: [RPC] } },
  });
  const pc = createPublicClient({ chain, transport: http(RPC) });
  const wallet = (a: PrivateKeyAccount) => createWalletClient({ account: a, chain, transport: http(RPC) });
  // ME testnet (Go EVM, chain 400) rejects EIP-1559 fee discovery; send legacy
  // transactions priced at the node's eth_gasPrice instead. viem's automatic gas
  // estimation against this node produces an intrinsic-only limit (e.g. 23,196 for
  // `bind`, which needs 98,705) and the tx dies with OutOfGas, so set gas explicitly
  // (7 wei/gas makes the unused headroom free).
  const fee = LOCAL ? {} : { type: "legacy" as const, gasPrice: await pc.getGasPrice(), gas: 1_500_000n };
  console.log(`chain ${chainId} via ${RPC}${LOCAL ? "" : ` (legacy gasPrice ${fee.gasPrice} wei)`}`);

  // ---------------------------------------------------------------- deploy
  const outFile = LOCAL ? "local.json" : "me-testnet.json";
  const outPathRel = `../../deployments/${outFile}`; // relative to packages/contracts (forge cwd)
  const outPath = resolve(root, "deployments", outFile);
  const registrar = privateKeyToAccount(acct.registrarPk);
  const t0 = Date.now();
  execFileSync(
    "forge",
    ["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--broadcast", ...(LOCAL ? [] : ["--legacy", "--slow"])],
    {
      cwd: contractsDir,
      stdio: "inherit",
      env: {
        ...process.env,
        DEPLOYER_PRIVATE_KEY: key("DEPLOYER_PRIVATE_KEY", 0),
        REGISTRAR_ADDRESS: registrar.address,
        PROOF_BACKEND: "groth16",
        POOL_SEED_WEI: (30n * UNIT).toString(),
        LOAN_DURATION_SEC: String(LOAN_DURATION),
        MIN_STAKE_WEI: (UNIT / 100n).toString(),
        DEPLOYMENTS_OUT: outPathRel,
      },
    },
  );
  const dep = JSON.parse(readFileSync(outPath, "utf8"));
  log({ label: "deploy 6 contracts (Groth16 backend)", ok: true, ms: Date.now() - t0, note: `pool ${dep.CredLendPool}` });

  // ---------------------------------------------------------------- helpers
  async function send(
    who: PrivateKeyAccount,
    label: string,
    address: Address,
    abi: Abi,
    functionName: string,
    args: unknown[] = [],
    value?: bigint,
  ): Promise<TransactionReceipt> {
    const started = Date.now();
    const hash = await wallet(who).writeContract({ address, abi, functionName, args, value, chain, ...fee } as never);
    const receipt = await pc.waitForTransactionReceipt({ hash });
    log({ label, hash, gasUsed: receipt.gasUsed, ok: receipt.status === "success", ms: Date.now() - started });
    if (receipt.status !== "success") throw new Error(`${label} reverted`);
    return receipt;
  }
  async function expectRevert(who: PrivateKeyAccount, label: string, address: Address, abi: Abi, fn: string, args: unknown[], value?: bigint) {
    try {
      await pc.simulateContract({ account: who, address, abi, functionName: fn, args, value } as never);
      log({ label, ok: false, note: "UNEXPECTED: call would succeed" });
      throw new Error(`${label}: expected revert`);
    } catch (e) {
      const name = (e as { cause?: { data?: { errorName?: string } } }).cause?.data?.errorName ?? (e as Error).message.split("\n")[0];
      if ((e as Error).message.includes("expected revert")) throw e;
      log({ label, ok: true, note: `reverted: ${name}` });
      return name;
    }
  }
  const read = <T>(address: Address, abi: Abi, functionName: string, args: unknown[] = []) =>
    pc.readContract({ address, abi, functionName, args }) as Promise<T>;

  // fund demo accounts on testnet (anvil accounts are pre-funded)
  if (!LOCAL) {
    for (const [n, a] of Object.entries(acct)) {
      if (typeof a === "string" || n === "deployer") continue;
      const bal = await pc.getBalance({ address: a.address });
      const want = n === "alice" || n === "bob" || n === "bobNew" ? 20n * UNIT : UNIT;
      if (bal < want) {
        const hash = await wallet(acct.deployer).sendTransaction({ to: a.address, value: want - bal, chain, ...fee } as never);
        await pc.waitForTransactionReceipt({ hash });
        log({ label: `fund ${n}`, hash, ok: true });
      }
    }
  }

  // ---------------------------------------------------------------- bind via Registrar
  const bobDid = `did:me:mock:${acct.bob.address.toLowerCase()}`;
  const app = buildApp({
    registrarPrivateKey: acct.registrarPk,
    chainId,
    identityRegistry: dep.IdentityRegistry,
    meId: new MockMeIdProvider({ [acct.bobNew.address.toLowerCase()]: bobDid }),
    rpcUrl: RPC,
    readNonce: (a) => read<bigint>(dep.IdentityRegistry, ABI.identity, "nonces", [a]),
  });
  async function bind(who: PrivateKeyAccount, name: string) {
    const issuedAt = Math.floor(Date.now() / 1000);
    const signature = await who.signMessage({ message: bindRequestMessage(who.address, issuedAt) });
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: { evmAddress: who.address, issuedAt, signature } });
    if (res.statusCode !== 200) throw new Error(`registrar refused ${name}: ${res.body}`);
    const auth = res.json();
    await send(who, `bind ${name} -> meIdKey ${String(auth.meIdKey).slice(0, 10)}…`, dep.IdentityRegistry, ABI.identity, "bind", [
      BigInt(auth.meIdKey),
      BigInt(auth.deadline),
      auth.signature,
    ]);
    return BigInt(auth.meIdKey);
  }
  const keys: Record<string, bigint> = {};
  for (const n of ["landlord", "club", "platform", "alice", "bob"] as const) keys[n] = await bind(acct[n], n);

  // ---------------------------------------------------------------- issuers
  const minStake = BigInt(dep.minStake);
  const tiers = { landlord: 2, club: 1, platform: 3 } as const;
  for (const n of ["landlord", "club", "platform"] as const) {
    await send(acct[n], `issuer apply: ${n}`, dep.IssuerRegistry, ABI.issuers, "applyAsIssuer", [n], minStake);
    await send(acct.deployer, `admin approve ${n} tier ${tiers[n]}`, dep.IssuerRegistry, ABI.issuers, "approve", [acct[n].address, tiers[n]]);
  }

  // ---------------------------------------------------------------- records (holder keeps plaintext)
  const wallets: Record<string, AttestationPlain[]> = { alice: [], bob: [] };
  function attestedFrom(receipt: TransactionReceipt) {
    const ev = parseEventLogs({ abi: ALL_ABI, logs: receipt.logs, eventName: "Attested" })[0] as unknown as {
      args: { index: bigint; weight: bigint; timestamp: bigint };
    };
    return ev.args;
  }
  async function attest(issuer: "landlord" | "club" | "platform", holder: "alice" | "bob", kind: number, outcome: 0 | 1) {
    const salt = randomSalt();
    const cc = await contentCommitment(BigInt(kind), BigInt(outcome), salt);
    const r = await send(acct[issuer], `attest ${issuer} -> ${holder} kind=${kind} ${outcome ? "+" : "-"}`, dep.AttestationRegistry, ABI.attestations, "attest", [keys[holder], cc]);
    const a = attestedFrom(r);
    if (a.index !== BigInt(wallets[holder].length)) throw new Error("record index out of sync");
    wallets[holder].push({ kind: BigInt(kind), outcome: BigInt(outcome), salt, weight: a.weight, t: a.timestamp });
  }
  function syncPoolRecord(receipt: TransactionReceipt, holder: "alice" | "bob") {
    const p = parseEventLogs({ abi: ALL_ABI, logs: receipt.logs, eventName: "PoolAttested" })[0] as unknown as {
      args: { kind: bigint; outcome: bigint; salt: bigint; attestationIndex: bigint };
    };
    const a = attestedFrom(receipt);
    wallets[holder].push({ kind: p.args.kind, outcome: p.args.outcome, salt: p.args.salt, weight: a.weight, t: a.timestamp });
  }

  await attest("landlord", "alice", KIND.RENT_ON_TIME, 1);
  await attest("landlord", "alice", KIND.RENT_ON_TIME, 1);
  await attest("platform", "alice", KIND.DELIVERY_ON_TIME, 1);
  await attest("club", "alice", KIND.EVENT_ATTENDANCE, 1);
  await attest("landlord", "bob", KIND.RENT_ON_TIME, 1);
  await attest("landlord", "bob", KIND.RENT_ON_TIME, 1);
  await attest("club", "bob", KIND.EVENT_ATTENDANCE, 1);

  // ---------------------------------------------------------------- proving
  const proofTimes: number[] = [];
  async function latestNow() {
    return (await pc.getBlock()).timestamp;
  }
  async function requestContext(who: PrivateKeyAccount, label: string) {
    const r = await send(who, `requestContext (${label})`, dep.CredLendPool, ABI.pool, "requestContext");
    const ev = parseEventLogs({ abi: ALL_ABI, logs: r.logs, eventName: "ContextIssued" })[0] as unknown as { args: { context: bigint } };
    return ev.args.context;
  }
  async function prove(records: AttestationPlain[], meIdKey: bigint, threshold: bigint, context: bigint, now: bigint, acc?: bigint) {
    const input = await buildInput(records, { meIdKey, now, threshold, context, acc });
    const started = Date.now();
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, WASM, ZKEY);
    proofTimes.push(Date.now() - started);
    const cd = JSON.parse("[" + (await snarkjs.groth16.exportSolidityCallData(proof, publicSignals)) + "]");
    return [cd[0][0], cd[0][1], cd[1][0][0], cd[1][0][1], cd[1][1][0], cd[1][1][1], cd[2][0], cd[2][1]].map((x: string) => BigInt(x));
  }
  async function checkSync(holder: "alice" | "bob") {
    const onchain = await read<bigint>(dep.AttestationRegistry, ABI.attestations, "accOf", [keys[holder]]);
    const local = await accumulatorOf(wallets[holder]);
    if (onchain !== local) throw new Error(`${holder}: local records out of sync with chain`);
  }
  const scoreOf = async (holder: "alice" | "bob") => computeScore(wallets[holder], await latestNow()).score;

  // ---------------------------------------------------------------- Alice: good credit -> 50%
  const amount = 10n * UNIT;
  await checkSync("alice");
  const aliceScore1 = await scoreOf("alice");
  const ctxA1 = await requestContext(acct.alice, "alice");
  let now = await latestNow();
  let proof = await prove(wallets.alice, keys.alice, 80n, ctxA1, now);
  log({ label: `alice proves score >= 80 in browser-equivalent prover (holder-side score ${aliceScore1})`, ok: true, ms: proofTimes.at(-1) });
  const noProofCollateral = await read<bigint>(dep.CredLendPool, ABI.pool, "requiredCollateral", [amount, 0n]);
  const goodCollateral = await read<bigint>(dep.CredLendPool, ABI.pool, "requiredCollateral", [amount, 80n]);
  let r = await send(acct.alice, `alice borrow ${formatEther(amount)} with ${formatEther(goodCollateral)} collateral (no proof would need ${formatEther(noProofCollateral)})`, dep.CredLendPool, ABI.pool, "borrow", [amount, 80n, ctxA1, now, proof], goodCollateral);
  const aliceLoan = (parseEventLogs({ abi: ALL_ABI, logs: r.logs, eventName: "Borrowed" })[0] as unknown as { args: { loanId: bigint } }).args.loanId;
  r = await send(acct.alice, "alice repays -> pool writes positive record", dep.CredLendPool, ABI.pool, "repay", [aliceLoan], amount);
  syncPoolRecord(r, "alice");
  // no active loan now, so the only thing stopping a replay is the single-use context
  await expectRevert(acct.alice, "replaying the used proof/context is rejected", dep.CredLendPool, ABI.pool, "borrow", [amount, 80n, ctxA1, now, proof], goodCollateral);
  await checkSync("alice");
  const aliceScore2 = await scoreOf("alice");
  const ctxA2 = await requestContext(acct.alice, "alice again");
  now = await latestNow();
  proof = await prove(wallets.alice, keys.alice, 80n, ctxA2, now);
  log({ label: `alice re-proves >= 80 after repayment (holder-side score ${aliceScore1} -> ${aliceScore2})`, ok: true, ms: proofTimes.at(-1) });
  r = await send(acct.alice, "alice borrows again at 50%", dep.CredLendPool, ABI.pool, "borrow", [amount, 80n, ctxA2, now, proof], goodCollateral);
  const aliceLoan2 = (parseEventLogs({ abi: ALL_ABI, logs: r.logs, eventName: "Borrowed" })[0] as unknown as { args: { loanId: bigint } }).args.loanId;
  r = await send(acct.alice, "alice repays loan 2", dep.CredLendPool, ABI.pool, "repay", [aliceLoan2], amount);
  syncPoolRecord(r, "alice");

  // ---------------------------------------------------------------- Bob: fair credit -> default
  await checkSync("bob");
  const bobCleanRecords = [...wallets.bob];
  const bobCleanAcc = await accumulatorOf(bobCleanRecords);
  const bobScore1 = await scoreOf("bob");
  const ctxB1 = await requestContext(acct.bob, "bob");
  now = await latestNow();
  proof = await prove(wallets.bob, keys.bob, 60n, ctxB1, now);
  log({ label: `bob proves score >= 60 (holder-side score ${bobScore1})`, ok: true, ms: proofTimes.at(-1) });
  const fairCollateral = await read<bigint>(dep.CredLendPool, ABI.pool, "requiredCollateral", [amount, 60n]);
  r = await send(acct.bob, `bob borrow ${formatEther(amount)} at 100% collateral`, dep.CredLendPool, ABI.pool, "borrow", [amount, 60n, ctxB1, now, proof], fairCollateral);
  const bobLoan = (parseEventLogs({ abi: ALL_ABI, logs: r.logs, eventName: "Borrowed" })[0] as unknown as { args: { loanId: bigint } }).args.loanId;

  if (LOCAL) {
    await pc.request({ method: "evm_increaseTime" as never, params: [LOAN_DURATION + 1] as never });
    await pc.request({ method: "evm_mine" as never, params: [] as never });
  } else {
    console.log(`waiting ${LOAN_DURATION + 20}s for the loan to become overdue…`);
    await new Promise((res) => setTimeout(res, (LOAN_DURATION + 20) * 1000));
  }
  r = await send(acct.deployer, "anyone marks bob's overdue loan as defaulted -> negative record", dep.CredLendPool, ABI.pool, "markDefault", [bobLoan]);
  syncPoolRecord(r, "bob");
  await checkSync("bob");
  const bobScore2 = await scoreOf("bob");

  // fresh proof is impossible: the circuit must include the default record
  const ctxB2 = await requestContext(acct.bob, "bob after default");
  now = await latestNow();
  try {
    await prove(wallets.bob, keys.bob, 60n, ctxB2, now);
    log({ label: "bob proves >= 60 after default", ok: false, note: "UNEXPECTED: proof generated" });
    throw new Error("circuit accepted a defaulter");
  } catch (e) {
    if ((e as Error).message.includes("defaulter")) throw e;
    log({ label: `bob cannot produce a >= 60 proof after default (holder-side score ${bobScore1} -> ${bobScore2})`, ok: true, note: "circuit constraint fails" });
  }

  // ---------------------------------------------------------------- Sybil: new wallet, same ME ID
  const newKey = await bind(acct.bobNew, "bob's NEW wallet (same ME ID)");
  const sameKey = newKey === keys.bob;
  const count = await read<bigint>(dep.AttestationRegistry, ABI.attestations, "countOf", [newKey]);
  log({ label: `new wallet resolves to bob's meIdKey: ${sameKey}; inherited records: ${count}`, ok: sameKey && count === BigInt(wallets.bob.length) });
  // try to launder with a proof over the pre-default ("clean") history
  const ctxN = await requestContext(acct.bobNew, "bob new wallet");
  now = await latestNow();
  const staleProof = await prove(bobCleanRecords, keys.bob, 60n, ctxN, now, bobCleanAcc);
  log({ label: "bob builds a valid-looking proof over his clean pre-default history", ok: true, ms: proofTimes.at(-1) });
  await expectRevert(acct.bobNew, "new wallet + stale clean proof is rejected on chain", dep.CredLendPool, ABI.pool, "borrow", [amount, 60n, ctxN, now, staleProof], fairCollateral);

  // ---------------------------------------------------------------- report
  const sorted = [...proofTimes].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const ok = steps.every((s) => s.ok);
  const lines = [
    LOCAL ? "# 本機端對端測試結果（E2E-LOCAL）" : "# ME 測試網交易證據（EVIDENCE）",
    "",
    `> 由 \`pnpm --filter @credpass/scripts ${LOCAL ? "e2e:local" : "e2e:testnet"}\` 自動產生，${new Date().toISOString()}。`,
    `> chainId ${chainId}，RPC \`${RPC}\`，證明後端 Groth16（真證明）。ME ID 查詢：mock（D-011）。`,
    "",
    ...(LOCAL
      ? []
      : [
          "> **gas 欄位不是實際消耗量**：ME 測試網節點（Go EVM）回報 `gasUsed = gasLimit / 2`，且 `effectiveGasPrice = 0`（本次交易一律用 `gasLimit 1,500,000`，`cast receipt` 因此顯示 750,000 與 0 手續費）。交易都成功、雜湊可查，但成本分析請看本機 anvil 的數字（`docs/E2E-LOCAL.md`、`docs/ZK.md`）。",
          "",
        ]),
    "## 合約地址",
    "",
    "| 合約 | 地址 |",
    "| --- | --- |",
    ...["IdentityRegistry", "IssuerRegistry", "AttestationRegistry", "Groth16Verifier", "ProofBackend", "CreditProofVerifier", "CredLendPool"].map((k) => `| ${k} | \`${dep[k]}\` |`),
    "",
    `## 步驟（${steps.filter((s) => s.ok).length}/${steps.length} 符合預期）`,
    "",
    "| # | 步驟 | 結果 | 交易雜湊 | gas 欄位 |",
    "| --- | --- | --- | --- | --- |",
    ...steps.map((s, i) => `| ${i + 1} | ${s.label} | ${s.ok ? "✅" : "❌"}${s.note ? ` ${s.note}` : ""} | ${s.hash ? `\`${s.hash}\`` : ""} | ${s.gasUsed ?? ""} |`),
    "",
    "## 證明產生時間（Node，snarkjs fullProve，N=32）",
    "",
    `- 次數 ${proofTimes.length}，中位數 **${median} ms**，全部：${proofTimes.join(", ")} ms`,
    "- 瀏覽器內時間另行量測（Phase 4）。",
    "",
  ];
  const out = resolve(root, LOCAL ? "docs/E2E-LOCAL.md" : "docs/EVIDENCE.md");
  writeFileSync(out, lines.join("\n"));
  console.log(`\n${ok ? "ALL STEPS AS EXPECTED" : "SOME STEPS FAILED"} -> ${out}`);
  if (!ok) process.exitCode = 1;
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
