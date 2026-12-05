// ME ID lookup behind an interface, so the Registrar does not depend on one SDK.
// D-011: `meta-earth-js-sdk` was unpublished from npm. D-012: the SDK only wrapped GETs on the
// node's Cosmos REST API, so `RestMeIdProvider` queries that API directly; "mock" stays for local dev.
import { bech32 } from "@scure/base";
import { meIdKeyFromDid } from "@credpass/score-spec";

export interface MeIdRecord {
  hasMeId: boolean;
  did?: string;
  /** Raw chain fields, when the lookup was real (REST provider). */
  status?: string;
  kycLevel?: string;
}

export interface MeIdProvider {
  readonly name: string;
  lookupByEvmAddress(evmAddress: `0x${string}`): Promise<MeIdRecord>;
}

/** Deterministic mock: every address has an ME ID unless listed in `deny`; aliases map several
 *  addresses to one DID (to demo "new wallet, same ME ID"). */
export class MockMeIdProvider implements MeIdProvider {
  readonly name = "mock";
  constructor(
    private readonly aliases: Record<string, string> = {},
    private readonly deny: Set<string> = new Set(),
  ) {}

  async lookupByEvmAddress(evmAddress: `0x${string}`): Promise<MeIdRecord> {
    const a = evmAddress.toLowerCase();
    if (this.deny.has(a)) return { hasMeId: false };
    return { hasMeId: true, did: this.aliases[a] ?? `did:me:mock:${a}` };
  }
}

/** ME (Ethermint) accounts: the same 20 bytes as the EVM address, bech32-encoded with prefix "me". */
export function evmToMeAddress(evmAddress: string): string {
  const hex = evmAddress.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(hex)) throw new Error(`not an EVM address: ${evmAddress}`);
  const bytes = Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16));
  return bech32.encode("me", bech32.toWords(bytes));
}

interface RawDidInfo {
  did?: string;
  status?: string;
  kycLevel?: string;
}

/** Node answers that mean "no such identity" (as opposed to the node being unreachable or broken). */
const NOT_FOUND = ["DID not found", "failed to get DID by sub-account"];
const ACTIVE = "DID_STATUS_ACTIVE";

/** Looks an EVM wallet up on the ME hub's REST API (D-012):
 *  1. as an ETH sub-account bound to an ME ID (the normal way an EVM wallet joins an ME ID);
 *  2. otherwise as an ME main account (an eth-key main account has the same address bytes).
 *  Only ACTIVE DIDs count. Network / server errors throw, so an outage never reads as "no ME ID". */
export class RestMeIdProvider implements MeIdProvider {
  readonly name = "rest";
  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = 8_000,
  ) {}

  async lookupByEvmAddress(evmAddress: `0x${string}`): Promise<MeIdRecord> {
    const meAddress = evmToMeAddress(evmAddress);
    const info =
      (await this.query("/metaearth/kyc/QuerySubAccountDidResponse", { sub_account: meAddress })) ??
      (await this.query("/metaearth/did/did", { address: meAddress }));
    if (!info?.did) return { hasMeId: false };
    const { status, kycLevel } = info;
    if (status !== ACTIVE) return { hasMeId: false, status, kycLevel };
    return { hasMeId: true, did: `did:me:${info.did}`, status, kycLevel };
  }

  private async query(path: string, params: Record<string, string>): Promise<RawDidInfo | null> {
    const url = new URL(path, this.baseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    let res: Response;
    let body: { info?: RawDidInfo | null; message?: string } | null;
    try {
      res = await this.fetchFn(url, { signal: AbortSignal.timeout(this.timeoutMs) });
      body = await res.json().catch(() => null);
    } catch (e) {
      throw new Error(`ME ID lookup failed: ${(e as Error).message} (${url.origin}${path})`);
    }
    if (res.ok) return body?.info?.did ? body.info : null;
    const message = body?.message ?? "";
    if (NOT_FOUND.some((m) => message.includes(m))) return null;
    throw new Error(`ME ID lookup failed: HTTP ${res.status} ${message} (${url.origin}${path})`.trim());
  }
}

export function meIdKeyOf(record: MeIdRecord): bigint {
  if (!record.hasMeId || !record.did) throw new Error("address has no ME ID");
  return meIdKeyFromDid(record.did);
}

/** Parse MEID_ALIASES="0xabc=did:me:alice,0xdef=did:me:alice" */
export function parseAliases(s: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of (s ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const [addr, did] = pair.split("=");
    if (addr && did) out[addr.toLowerCase()] = did;
  }
  return out;
}
