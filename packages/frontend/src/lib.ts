// Chain config, clients, wallets and contract helpers.
import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  http,
  parseEventLogs,
  type Abi,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import abisJson from "./generated/abis.json";

export const ABI = abisJson as unknown as Record<"IdentityRegistry" | "IssuerRegistry" | "AttestationRegistry" | "CredLendPool", Abi>;
export const ALL_ABI = Object.values(ABI).flat() as Abi;
export const API = "/api";

export interface Deployments {
  chainId: number;
  deployer: Address;
  IdentityRegistry: Address;
  IssuerRegistry: Address;
  AttestationRegistry: Address;
  CreditProofVerifier: Address;
  CredLendPool: Address;
  loanDuration: number;
  minStake: number | string;
}

export interface Env {
  dep: Deployments;
  chain: Chain;
  pc: PublicClient;
  explorer?: string;
}

export async function loadEnv(): Promise<Env> {
  const dep = (await (await fetch("/deployments.json")).json()) as Deployments;
  const rpc = `${location.origin}${API}/rpc`;
  const chain = defineChain({
    id: Number(dep.chainId),
    name: Number(dep.chainId) === 400 ? "ME Network 測試網" : "本機鏈 (anvil)",
    nativeCurrency: { name: "MEC", symbol: "MEC", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const pc = createPublicClient({ chain, transport: http(rpc) }) as PublicClient;
  return { dep, chain, pc };
}

// ------------------------------------------------------------------ wallets

export interface Wallet {
  label: string;
  address: Address;
  client: WalletClient;
  signMessage(message: string): Promise<Hex>;
}

export { DEMO_ACCOUNTS } from "./demoAccounts";

export function demoWallet(env: Env, label: string, key: Hex): Wallet {
  const account = privateKeyToAccount(key);
  const client = createWalletClient({ account, chain: env.chain, transport: http(env.chain.rpcUrls.default.http[0]) });
  return { label, address: account.address, client, signMessage: (message) => account.signMessage({ message }) };
}

export async function injectedWallet(env: Env): Promise<Wallet> {
  const eth = (window as unknown as { ethereum?: { request(a: unknown): Promise<unknown> } }).ethereum;
  if (!eth) throw new Error("找不到瀏覽器錢包（MetaMask）");
  const [address] = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
  const hexId = `0x${env.chain.id.toString(16)}`;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
  } catch {
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hexId, chainName: env.chain.name, nativeCurrency: env.chain.nativeCurrency, rpcUrls: ["http://118.175.0.249:8545"] }],
    });
  }
  const client = createWalletClient({ account: address, chain: env.chain, transport: custom(eth) });
  return { label: "MetaMask", address, client, signMessage: (message) => client.signMessage({ account: address, message }) };
}

// ------------------------------------------------------------------ tx helpers

export interface TxResult {
  hash: Hex;
  receipt: TransactionReceipt;
}

export async function sendTx(
  env: Env,
  w: Wallet,
  address: Address,
  abi: Abi,
  functionName: string,
  args: unknown[] = [],
  value?: bigint,
): Promise<TxResult> {
  // simulate first so reverts surface with a readable error name
  await env.pc.simulateContract({ account: w.address, address, abi, functionName, args, value } as never);
  const hash = await w.client.writeContract({ account: w.client.account ?? w.address, chain: env.chain, address, abi, functionName, args, value } as never);
  const receipt = await env.pc.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`交易失敗：${hash}`);
  return { hash, receipt };
}

export function read<T>(env: Env, address: Address, abi: Abi, functionName: string, args: unknown[] = []): Promise<T> {
  return env.pc.readContract({ address, abi, functionName, args }) as Promise<T>;
}

export function eventsOf<T>(receipt: TransactionReceipt, eventName: string): T[] {
  return parseEventLogs({ abi: ALL_ABI, logs: receipt.logs, eventName }).map((l) => (l as unknown as { args: T }).args);
}

const ERROR_ZH: Record<string, string> = {
  AlreadyBound: "這個錢包已經綁定過 ME ID",
  BadSignature: "Registrar 簽章無效",
  NotIssuer: "你不是已核准的簽發方",
  SubjectNotBound: "對方還沒有綁定 ME ID",
  SelfAttestation: "不能幫自己簽發紀錄",
  TooManyAttestations: "此 ME ID 紀錄已達 32 筆上限",
  NotBound: "請先綁定 ME ID",
  AlreadyApplied: "已經申請過",
  InsufficientStake: "質押金額不足",
  BadContext: "這個證明請求已被使用或不屬於你",
  InvalidProof: "證明無效：可能紀錄已更新（累加器改變）或時間偏移",
  InsufficientCollateral: "抵押不足",
  InsufficientLiquidity: "借貸池資金不足",
  ActiveLoanExists: "這個 ME ID 已有一筆未結清的借款",
  AttestationsFull: "紀錄已滿 32 筆，無法借款",
  NotDue: "借款尚未到期",
  NotActive: "借款不在進行中",
  WrongAmount: "還款金額必須等於本金",
};

export function errorText(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e);
  const name = Object.keys(ERROR_ZH).find((k) => msg.includes(k));
  return name ? `${ERROR_ZH[name]}（${name}）` : msg.split("\n")[0];
}

export const short = (a?: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
