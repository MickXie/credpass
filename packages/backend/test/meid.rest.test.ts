import { describe, expect, it } from "vitest";
import { meIdKeyFromDid } from "@credpass/score-spec";
import { RestMeIdProvider, evmToMeAddress, meIdKeyOf } from "../src/meid.js";

// Real pair observed on ME testnet (D-012): DID 1788228745701 has this ETH sub-account.
const SUB_HEX = "0x277c6db71ed51c59bba07452cd8d4b9fa26ba9b4";
const SUB_ME = "me1ya7xmdc765w9nwaqw3fvmr2tn73xh2d5f3vyrc";
const INFO = {
  did: "1788228745701",
  address: "me1q6r9892hl6dn88zhed8rt5d2rrysa84fltnx5p",
  status: "DID_STATUS_ACTIVE",
  kycLevel: "KYC_LEVEL_TWO",
  sub_account: SUB_ME,
};
const BASE = "http://node.test:1317";
const SUB_PATH = "/metaearth/kyc/QuerySubAccountDidResponse";
const MAIN_PATH = "/metaearth/did/did";

type Reply = { status: number; body: unknown } | Error;
/** Fake fetch: answers by path, records every URL it was called with. */
function fakeFetch(byPath: Record<string, Reply>) {
  const calls: URL[] = [];
  const fn = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url);
    const r = byPath[url.pathname] ?? { status: 501, body: { code: 12, message: "Not Implemented" } };
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  };
  return { fn: fn as typeof fetch, calls };
}
const found = { status: 200, body: { info: INFO } };
const subMissing = { status: 500, body: { code: 13, message: "failed to get DID by sub-account", details: [] } };
const didMissing = { status: 500, body: { code: 2, message: "codespace did code 111: DID not found", details: [] } };

describe("evmToMeAddress", () => {
  it("encodes the same 20 bytes as bech32 with the me prefix (testnet pair)", () => {
    expect(evmToMeAddress(SUB_HEX)).toBe(SUB_ME);
    expect(evmToMeAddress("0x277C6DB71ED51C59BBA07452CD8D4B9FA26BA9B4")).toBe(SUB_ME);
  });
});

describe("RestMeIdProvider", () => {
  it("finds the ME ID through the ETH sub-account, querying with the me1 address", async () => {
    const f = fakeFetch({ [SUB_PATH]: found });
    const rec = await new RestMeIdProvider(BASE, f.fn).lookupByEvmAddress(SUB_HEX);
    expect(rec).toMatchObject({ hasMeId: true, did: "did:me:1788228745701", status: "DID_STATUS_ACTIVE", kycLevel: "KYC_LEVEL_TWO" });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].origin + f.calls[0].pathname).toBe(BASE + SUB_PATH);
    expect(f.calls[0].searchParams.get("sub_account")).toBe(SUB_ME);
    expect(meIdKeyOf(rec)).toBe(meIdKeyFromDid("did:me:1788228745701"));
  });

  it("falls back to the main-account lookup when the address is not a sub-account", async () => {
    const f = fakeFetch({ [SUB_PATH]: subMissing, [MAIN_PATH]: found });
    const rec = await new RestMeIdProvider(BASE, f.fn).lookupByEvmAddress(SUB_HEX);
    expect(rec.did).toBe("did:me:1788228745701");
    expect(f.calls.map((u) => u.pathname)).toEqual([SUB_PATH, MAIN_PATH]);
    expect(f.calls[1].searchParams.get("address")).toBe(SUB_ME);
  });

  it("reports no ME ID when both lookups say not found", async () => {
    const f = fakeFetch({ [SUB_PATH]: subMissing, [MAIN_PATH]: didMissing });
    expect(await new RestMeIdProvider(BASE, f.fn).lookupByEvmAddress(SUB_HEX)).toEqual({ hasMeId: false });
  });

  it("rejects a DID that is not active, without falling back", async () => {
    const f = fakeFetch({ [SUB_PATH]: { status: 200, body: { info: { ...INFO, status: "DID_STATUS_DEACTIVATED" } } }, [MAIN_PATH]: found });
    const rec = await new RestMeIdProvider(BASE, f.fn).lookupByEvmAddress(SUB_HEX);
    expect(rec).toMatchObject({ hasMeId: false, status: "DID_STATUS_DEACTIVATED" });
    expect(f.calls).toHaveLength(1);
  });

  it("treats a 200 without info.did as no ME ID", async () => {
    const f = fakeFetch({ [SUB_PATH]: { status: 200, body: { info: null } }, [MAIN_PATH]: { status: 200, body: {} } });
    expect(await new RestMeIdProvider(BASE, f.fn).lookupByEvmAddress(SUB_HEX)).toEqual({ hasMeId: false });
  });

  it("throws on node errors instead of reporting 'no ME ID' (an outage must not look like a missing identity)", async () => {
    const down = fakeFetch({ [SUB_PATH]: new TypeError("fetch failed") });
    await expect(new RestMeIdProvider(BASE, down.fn).lookupByEvmAddress(SUB_HEX)).rejects.toThrow(/ME ID lookup failed/);
    const broken = fakeFetch({ [SUB_PATH]: { status: 502, body: { message: "bad gateway" } } });
    await expect(new RestMeIdProvider(BASE, broken.fn).lookupByEvmAddress(SUB_HEX)).rejects.toThrow(/HTTP 502/);
    const routeGone = fakeFetch({}); // 501 Not Implemented: wrong node / module missing
    await expect(new RestMeIdProvider(BASE, routeGone.fn).lookupByEvmAddress(SUB_HEX)).rejects.toThrow(/HTTP 501/);
  });
});

// Hits the real ME testnet node. Opt-in: ME_LIVE=1 pnpm --filter @credpass/backend test
describe.runIf(process.env.ME_LIVE === "1")("RestMeIdProvider against ME testnet (live)", () => {
  const p = new RestMeIdProvider(process.env.ME_REST_URL ?? "http://118.175.0.249:1317");
  it("resolves the known sub-account to DID 1788228745701", async () => {
    expect(await p.lookupByEvmAddress(SUB_HEX)).toMatchObject({ hasMeId: true, did: "did:me:1788228745701" });
  });
  it("reports no ME ID for an unused address", async () => {
    expect(await p.lookupByEvmAddress("0x000000000000000000000000000000000000dEaD")).toEqual({ hasMeId: false });
  });
});
