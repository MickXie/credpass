import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import { privateKeyToAccount } from "viem/accounts";
import { getAddress, isAddress, verifyMessage, type Hex } from "viem";
import { contentCommitment, randomSalt } from "@credpass/score-spec";
import { meIdKeyOf, type MeIdProvider } from "./meid.js";

export interface AppConfig {
  registrarPrivateKey: Hex;
  chainId: number;
  identityRegistry: `0x${string}`;
  meId: MeIdProvider;
  /** Reads IdentityRegistry.nonces(account) from chain. */
  readNonce: (account: `0x${string}`) => Promise<bigint>;
  /** Reads IdentityRegistry.meIdKeyOf(account); used to authorise pubkey registration. */
  readMeIdKey?: (account: `0x${string}`) => Promise<bigint>;
  rpcUrl: string;
  /** Optional JSON file to persist vault items and holder public keys across restarts. */
  dataFile?: string;
  /** Bind authorisation lifetime in seconds. */
  bindTtl?: number;
  /** Max age of the signed bind request (replay window). */
  requestMaxAge?: number;
  now?: () => number;
}

export const RPC_ALLOWED_METHODS = new Set([
  "eth_chainId",
  "net_version",
  "eth_blockNumber",
  "eth_getBlockByNumber",
  "eth_getBalance",
  "eth_getCode",
  "eth_getTransactionCount",
  "eth_call",
  "eth_estimateGas",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
  "eth_sendRawTransaction",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getLogs",
]);

/** Message the holder signs with their wallet to request a bind authorisation. */
export function bindRequestMessage(evmAddress: string, issuedAt: number): string {
  return `CredPass: request ME ID binding\naddress: ${getAddress(evmAddress)}\nissuedAt: ${issuedAt}`;
}

export function pubkeyMessage(meIdKey: string, pubkey: string): string {
  return `CredPass: register record encryption key\nmeIdKey: ${meIdKey}\npubkey: ${pubkey}`;
}

export interface VaultItem {
  id: number;
  meIdKey: string;
  from: string;
  ciphertext: string;
  createdAt: number;
}

export function buildApp(cfg: AppConfig): FastifyInstance {
  const app = Fastify({ logger: false });
  app.register(cors, { origin: true });
  const registrar = privateKeyToAccount(cfg.registrarPrivateKey);
  const now = cfg.now ?? (() => Math.floor(Date.now() / 1000));
  const store: { vault: VaultItem[]; pubkeys: Record<string, string> } =
    cfg.dataFile && existsSync(cfg.dataFile)
      ? JSON.parse(readFileSync(cfg.dataFile, "utf8"))
      : { vault: [], pubkeys: {} };
  const vault = store.vault;
  const persist = () => {
    if (!cfg.dataFile) return;
    mkdirSync(dirname(cfg.dataFile), { recursive: true });
    writeFileSync(cfg.dataFile, JSON.stringify(store));
  };

  app.get("/health", async () => ({ ok: true, registrar: registrar.address, meIdProvider: cfg.meId.name }));

  // ------------------------------------------------------------ Registrar
  app.post<{ Body: { evmAddress?: string; issuedAt?: number; signature?: Hex } }>(
    "/registrar/bind-auth",
    async (req, reply) => {
      const { evmAddress, issuedAt, signature } = req.body ?? {};
      if (!evmAddress || !isAddress(evmAddress) || typeof issuedAt !== "number" || !signature)
        return reply.code(400).send({ error: "evmAddress, issuedAt, signature required" });
      const maxAge = cfg.requestMaxAge ?? 300;
      if (Math.abs(now() - issuedAt) > maxAge) return reply.code(400).send({ error: "request expired" });

      const account = getAddress(evmAddress);
      const valid = await verifyMessage({ address: account, message: bindRequestMessage(account, issuedAt), signature });
      if (!valid) return reply.code(401).send({ error: "signature does not match address" });

      let rec;
      try {
        rec = await cfg.meId.lookupByEvmAddress(account);
      } catch (e) {
        req.log.error(e, "ME ID lookup failed");
        return reply.code(502).send({ error: "ME ID lookup unavailable, try again later" });
      }
      if (!rec.hasMeId) return reply.code(403).send({ error: "address has no ME ID" });
      const meIdKey = meIdKeyOf(rec);

      const nonce = await cfg.readNonce(account);
      const deadline = BigInt(now() + (cfg.bindTtl ?? 600));
      const sig = await registrar.signTypedData({
        domain: {
          name: "CredPass IdentityRegistry",
          version: "1",
          chainId: cfg.chainId,
          verifyingContract: cfg.identityRegistry,
        },
        types: {
          Bind: [
            { name: "account", type: "address" },
            { name: "meIdKey", type: "uint256" },
            { name: "nonce", type: "uint256" },
            { name: "deadline", type: "uint256" },
          ],
        },
        primaryType: "Bind",
        message: { account, meIdKey, nonce, deadline },
      });
      return { account, meIdKey: meIdKey.toString(), nonce: nonce.toString(), deadline: deadline.toString(), signature: sig };
    },
  );

  // ------------------------------------------------------------ Issuer helper
  app.post<{ Body: { kind?: number; outcome?: number } }>("/issuer/commitment", async (req, reply) => {
    const { kind, outcome } = req.body ?? {};
    if (!Number.isInteger(kind) || (kind as number) < 0 || (kind as number) >= 2 ** 32)
      return reply.code(400).send({ error: "kind must be a uint32" });
    if (outcome !== 0 && outcome !== 1) return reply.code(400).send({ error: "outcome must be 0 or 1" });
    const salt = randomSalt();
    const cc = await contentCommitment(BigInt(kind as number), BigInt(outcome), salt);
    return { kind, outcome, salt: salt.toString(), contentCommitment: cc.toString() };
  });

  // ------------------------------------------------------------ Vault
  // Stores only ciphertext (encrypted client-side to the holder). Plaintext never reaches the server.
  app.post<{ Body: { meIdKey?: string; from?: string; ciphertext?: string } }>("/vault/deposit", async (req, reply) => {
    const { meIdKey, from, ciphertext } = req.body ?? {};
    if (!meIdKey || !/^\d+$/.test(meIdKey) || !from || !isAddress(from) || !ciphertext || ciphertext.length > 16_384)
      return reply.code(400).send({ error: "meIdKey, from, ciphertext (<=16KB) required" });
    const item: VaultItem = { id: vault.length + 1, meIdKey, from: getAddress(from), ciphertext, createdAt: now() };
    vault.push(item);
    persist();
    return { id: item.id };
  });

  // Holder encryption public key (ECDH P-256, base64 raw). Issuers encrypt record plaintext to it.
  // Registration must be signed by an address bound to that meIdKey (checked on chain by caller-provided reader).
  app.post<{ Body: { meIdKey?: string; pubkey?: string; address?: string; signature?: Hex } }>(
    "/vault/pubkey",
    async (req, reply) => {
      const { meIdKey, pubkey, address, signature } = req.body ?? {};
      if (!meIdKey || !/^\d+$/.test(meIdKey) || !pubkey || pubkey.length > 200 || !address || !isAddress(address) || !signature)
        return reply.code(400).send({ error: "meIdKey, pubkey, address, signature required" });
      const ok = await verifyMessage({ address, message: pubkeyMessage(meIdKey, pubkey), signature });
      if (!ok) return reply.code(401).send({ error: "bad signature" });
      if (cfg.readMeIdKey && (await cfg.readMeIdKey(getAddress(address))) !== BigInt(meIdKey))
        return reply.code(403).send({ error: "address is not bound to this meIdKey" });
      store.pubkeys[meIdKey] = pubkey;
      persist();
      return { ok: true };
    },
  );

  app.get<{ Querystring: { meIdKey?: string } }>("/vault/pubkey", async (req, reply) => {
    const k = req.query.meIdKey;
    if (!k || !store.pubkeys[k]) return reply.code(404).send({ error: "holder has not registered a key" });
    return { pubkey: store.pubkeys[k] };
  });

  app.get<{ Querystring: { meIdKey?: string } }>("/vault/inbox", async (req, reply) => {
    const { meIdKey } = req.query;
    if (!meIdKey || !/^\d+$/.test(meIdKey)) return reply.code(400).send({ error: "meIdKey required" });
    return { items: vault.filter((v) => v.meIdKey === meIdKey) };
  });

  // ------------------------------------------------------------ RPC proxy (https frontend -> http ME RPC)
  app.post<{ Body: { method?: string } | { method?: string }[] }>("/rpc", async (req, reply) => {
    const body = req.body;
    const calls = Array.isArray(body) ? body : [body];
    for (const c of calls) {
      if (!c || typeof c.method !== "string" || !RPC_ALLOWED_METHODS.has(c.method))
        return reply.code(403).send({ jsonrpc: "2.0", error: { code: -32601, message: `method not allowed: ${c?.method}` } });
    }
    const res = await fetch(cfg.rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    reply.code(res.status).header("content-type", "application/json");
    return reply.send(await res.text());
  });

  return app;
}
