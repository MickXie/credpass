// Kept free of other imports so the Playwright E2E (plain Node ESM) can import it.
import type { Hex } from "viem";

/** anvil's public dev keys — ONLY offered when connected to the local chain (31337). */
export const DEMO_ACCOUNTS: { label: string; key: Hex }[] = [
  { label: "管理員（部署者）", key: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" },
  { label: "海大租屋房東", key: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" },
  { label: "資工系學會", key: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6" },
  { label: "接案平台 Demo", key: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a" },
  { label: "小明（學生）", key: "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba" },
  { label: "阿華（接案者）", key: "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e" },
  { label: "阿華的新錢包", key: "0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356" },
];
