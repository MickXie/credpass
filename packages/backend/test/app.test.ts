import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { recoverTypedDataAddress, type Hex } from "viem";
import { contentCommitment, meIdKeyFromDid } from "@credpass/score-spec";
import { buildApp, bindRequestMessage, pubkeyMessage } from "../src/app.js";
import { MockMeIdProvider, parseAliases } from "../src/meid.js";

// Well-known anvil test keys (public, never used on a real network).
const REGISTRAR_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as Hex;
const USER_PK = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as Hex;
const OTHER_PK = "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6" as Hex;
const IDENTITY = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
const NOW = 1_800_000_000;

const user = privateKeyToAccount(USER_PK);
const other = privateKeyToAccount(OTHER_PK);

function makeApp(overrides: Partial<Parameters<typeof buildApp>[0]> = {}) {
  return buildApp({
    registrarPrivateKey: REGISTRAR_PK,
    chainId: 400,
    identityRegistry: IDENTITY,
    meId: new MockMeIdProvider({}, new Set([other.address.toLowerCase()])),
    readNonce: async () => 3n,
    rpcUrl: "http://127.0.0.1:1",
    now: () => NOW,
    ...overrides,
  });
}

async function bindBody(signer = user, issuedAt = NOW) {
  const signature = await signer.signMessage({ message: bindRequestMessage(signer.address, issuedAt) });
  return { evmAddress: signer.address, issuedAt, signature };
}

describe("registrar", () => {
  it("returns an EIP-712 Bind signature from the registrar", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: await bindBody() });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.meIdKey).toBe(meIdKeyFromDid(`did:me:mock:${user.address.toLowerCase()}`).toString());
    expect(j.nonce).toBe("3");
    expect(j.deadline).toBe(String(NOW + 600));
    const signer = await recoverTypedDataAddress({
      domain: { name: "CredPass IdentityRegistry", version: "1", chainId: 400, verifyingContract: IDENTITY },
      types: {
        Bind: [
          { name: "account", type: "address" },
          { name: "meIdKey", type: "uint256" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "Bind",
      message: { account: user.address, meIdKey: BigInt(j.meIdKey), nonce: 3n, deadline: BigInt(j.deadline) },
      signature: j.signature,
    });
    expect(signer).toBe(privateKeyToAccount(REGISTRAR_PK).address);
  });

  it("aliases map two wallets to the same meIdKey", async () => {
    const aliases = parseAliases(`${user.address}=did:me:alice,${other.address}=did:me:alice`);
    const app = makeApp({ meId: new MockMeIdProvider(aliases) });
    const a = (await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: await bindBody(user) })).json();
    const b = (await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: await bindBody(other) })).json();
    expect(a.meIdKey).toBe(b.meIdKey);
  });

  it("rejects a signature made by another wallet", async () => {
    const app = makeApp();
    const body = await bindBody(other);
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: { ...body, evmAddress: user.address } });
    expect(res.statusCode).toBe(401);
  });

  it("rejects stale requests", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: await bindBody(user, NOW - 301) });
    expect(res.statusCode).toBe(400);
  });

  it("refuses addresses without ME ID", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: await bindBody(other) });
    expect(res.statusCode).toBe(403);
  });

  it("answers 502 (not 403) when the ME ID lookup itself fails", async () => {
    const app = makeApp({
      meId: { name: "down", lookupByEvmAddress: async () => Promise.reject(new Error("ME ID lookup failed: fetch failed")) },
    });
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: await bindBody(user) });
    expect(res.statusCode).toBe(502);
    expect(res.json().error).toMatch(/ME ID lookup unavailable/);
  });

  it("validates input", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/registrar/bind-auth", payload: { evmAddress: "0x12" } });
    expect(res.statusCode).toBe(400);
  });
});

describe("issuer helper", () => {
  it("returns a commitment that matches the reference implementation", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/issuer/commitment", payload: { kind: 1, outcome: 1 } });
    const j = res.json();
    expect(BigInt(j.salt) < 1n << 248n).toBe(true);
    expect(j.contentCommitment).toBe((await contentCommitment(1n, 1n, BigInt(j.salt))).toString());
  });
  it("validates kind and outcome", async () => {
    const app = makeApp();
    expect((await app.inject({ method: "POST", url: "/issuer/commitment", payload: { kind: 1, outcome: 2 } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/issuer/commitment", payload: { kind: -1, outcome: 1 } })).statusCode).toBe(400);
  });
});

describe("vault", () => {
  it("stores and returns ciphertext per meIdKey", async () => {
    const app = makeApp();
    await app.inject({ method: "POST", url: "/vault/deposit", payload: { meIdKey: "111", from: user.address, ciphertext: "abc" } });
    await app.inject({ method: "POST", url: "/vault/deposit", payload: { meIdKey: "222", from: user.address, ciphertext: "def" } });
    const j = (await app.inject({ method: "GET", url: "/vault/inbox?meIdKey=111" })).json();
    expect(j.items).toHaveLength(1);
    expect(j.items[0].ciphertext).toBe("abc");
  });
  it("validates deposits", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/vault/deposit", payload: { meIdKey: "x", from: user.address, ciphertext: "a" } });
    expect(res.statusCode).toBe(400);
  });
});

describe("holder pubkey", () => {
  const sign = (meIdKey: string, pubkey: string, signer = user) => signer.signMessage({ message: pubkeyMessage(meIdKey, pubkey) });

  it("registers a key only for an address bound to that meIdKey", async () => {
    const app = makeApp({ readMeIdKey: async (a) => (a === user.address ? 111n : 0n) });
    const ok = await app.inject({
      method: "POST",
      url: "/vault/pubkey",
      payload: { meIdKey: "111", pubkey: "AAA", address: user.address, signature: await sign("111", "AAA") },
    });
    expect(ok.statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/vault/pubkey?meIdKey=111" })).json().pubkey).toBe("AAA");

    const wrongKey = await app.inject({
      method: "POST",
      url: "/vault/pubkey",
      payload: { meIdKey: "222", pubkey: "BBB", address: user.address, signature: await sign("222", "BBB") },
    });
    expect(wrongKey.statusCode).toBe(403);
    const badSig = await app.inject({
      method: "POST",
      url: "/vault/pubkey",
      payload: { meIdKey: "111", pubkey: "CCC", address: user.address, signature: await sign("111", "CCC", other) },
    });
    expect(badSig.statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/vault/pubkey?meIdKey=999" })).statusCode).toBe(404);
  });
});

describe("rpc proxy", () => {
  it("blocks non-whitelisted methods", async () => {
    const app = makeApp();
    const res = await app.inject({ method: "POST", url: "/rpc", payload: { jsonrpc: "2.0", id: 1, method: "eth_sign", params: [] } });
    expect(res.statusCode).toBe(403);
    const batch = await app.inject({
      method: "POST",
      url: "/rpc",
      payload: [{ jsonrpc: "2.0", id: 1, method: "eth_chainId" }, { jsonrpc: "2.0", id: 2, method: "personal_sign" }],
    });
    expect(batch.statusCode).toBe(403);
  });
});
