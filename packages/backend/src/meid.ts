// ME ID lookup behind an interface, so the Registrar does not depend on one SDK.
// D-011: `meta-earth-js-sdk` was unpublished from npm (2026-02-12). Until the team obtains the
// official SDK from the organisers, "mock" is used locally and "sdk" throws a clear error.
import { meIdKeyFromDid } from "@credpass/score-spec";

export interface MeIdRecord {
  hasMeId: boolean;
  did?: string;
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

export class SdkMeIdProvider implements MeIdProvider {
  readonly name = "sdk";
  async lookupByEvmAddress(): Promise<MeIdRecord> {
    throw new Error(
      "ME SDK provider not wired: obtain the official ME ID SDK (meta-earth-js-sdk was unpublished " +
        "from npm) and implement getMeIdByAddress here. See docs/DECISIONS.md D-011.",
    );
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
