// Holder-side record wallet: rebuilds the full ordered plaintext list for a meIdKey from
//   (1) on-chain Attested events (index, issuer, weight, t, contentCommitment),
//   (2) Vault items encrypted to the holder (kind, outcome, salt) from regular issuers,
//   (3) PoolAttested events (pool records publish their salt, D-007).
// Plaintext stays in this browser (localStorage); only ciphertext ever leaves the issuer.
import type { Address } from "viem";
import { contentCommitment, type AttestationPlain } from "@credpass/score-spec";
import { ABI, API, read, type Env } from "./lib";

export interface HolderRecord extends AttestationPlain {
  index: number;
  issuer: Address;
  plaintextKnown: boolean;
}

// ------------------------------------------------------------------ ECDH P-256 + AES-GCM

const b64 = (u: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const keyStore = (meIdKey: bigint) => `credpass:enc:${meIdKey}`;

export async function holderKeyPair(meIdKey: bigint): Promise<{ pub: string; priv: CryptoKey }> {
  const saved = localStorage.getItem(keyStore(meIdKey));
  if (saved) {
    const { pub, jwk } = JSON.parse(saved);
    const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
    return { pub, priv };
  }
  const kp = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
  const pub = b64(await crypto.subtle.exportKey("raw", kp.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  localStorage.setItem(keyStore(meIdKey), JSON.stringify({ pub, jwk }));
  return { pub, priv: kp.privateKey };
}

async function aesKey(priv: CryptoKey, pubRaw: Uint8Array<ArrayBuffer>) {
  const pub = await crypto.subtle.importKey("raw", pubRaw, { name: "ECDH", namedCurve: "P-256" }, false, []);
  return crypto.subtle.deriveKey({ name: "ECDH", public: pub }, priv, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function encryptFor(holderPub: string, plaintext: string): Promise<string> {
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
  const key = await aesKey(eph.privateKey, unb64(holderPub));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext));
  return JSON.stringify({ epk: b64(await crypto.subtle.exportKey("raw", eph.publicKey)), iv: b64(iv), ct: b64(ct) });
}

async function decrypt(priv: CryptoKey, payload: string): Promise<string | null> {
  try {
    const { epk, iv, ct } = JSON.parse(payload);
    const key = await aesKey(priv, unb64(epk));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, key, unb64(ct)));
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ sync

interface Plain {
  kind: string;
  outcome: string;
  salt: string;
}

export async function syncRecords(env: Env, meIdKey: bigint): Promise<{ records: HolderRecord[]; complete: boolean }> {
  const { dep, pc } = env;
  const attested = await pc.getContractEvents({
    address: dep.AttestationRegistry,
    abi: ABI.AttestationRegistry,
    eventName: "Attested",
    args: { subjectMeIdKey: meIdKey },
    fromBlock: 0n,
  });
  const poolEvents = await pc.getContractEvents({
    address: dep.CredLendPool,
    abi: ABI.CredLendPool,
    eventName: "PoolAttested",
    args: { meIdKey },
    fromBlock: 0n,
  });

  // candidate plaintexts keyed by contentCommitment
  const byCc = new Map<string, Plain>();
  const cacheKey = `credpass:plain:${meIdKey}`;
  for (const p of JSON.parse(localStorage.getItem(cacheKey) ?? "[]") as Plain[]) byCc.set(await ccOf(p), p);
  for (const e of poolEvents) {
    const a = (e as unknown as { args: { kind: bigint; outcome: bigint; salt: bigint } }).args;
    const p = { kind: a.kind.toString(), outcome: a.outcome.toString(), salt: a.salt.toString() };
    byCc.set(await ccOf(p), p);
  }
  try {
    const { priv } = await holderKeyPair(meIdKey);
    const inbox = await (await fetch(`${API}/vault/inbox?meIdKey=${meIdKey}`)).json();
    for (const item of inbox.items ?? []) {
      const text = await decrypt(priv, item.ciphertext);
      if (!text) continue;
      const p = JSON.parse(text) as Plain;
      byCc.set(await ccOf(p), p);
    }
  } catch {
    /* backend offline: use cache */
  }
  localStorage.setItem(cacheKey, JSON.stringify([...byCc.values()]));

  const records: HolderRecord[] = attested
    .map((e) => (e as unknown as { args: { index: bigint; issuer: Address; contentCommitment: bigint; weight: bigint; timestamp: bigint } }).args)
    .sort((a, b) => Number(a.index - b.index))
    .map((a) => {
      const p = byCc.get(a.contentCommitment.toString());
      return {
        index: Number(a.index),
        issuer: a.issuer,
        kind: BigInt(p?.kind ?? 0),
        outcome: BigInt(p?.outcome ?? 0),
        salt: BigInt(p?.salt ?? 0),
        weight: a.weight,
        t: a.timestamp,
        plaintextKnown: !!p,
      };
    });
  const count = await read<bigint>(env, dep.AttestationRegistry, ABI.AttestationRegistry, "countOf", [meIdKey]);
  const complete = records.length === Number(count) && records.every((r) => r.plaintextKnown);
  return { records, complete };
}

async function ccOf(p: Plain) {
  return (await contentCommitment(BigInt(p.kind), BigInt(p.outcome), BigInt(p.salt))).toString();
}

export const KIND_LABEL: Record<string, string> = {
  "1": "準時繳租",
  "2": "活動出席",
  "3": "準時交件",
  "4": "借款準時還款",
  "5": "借款違約",
  "6": "Demo Day 出席",
  "100": "更正",
};
