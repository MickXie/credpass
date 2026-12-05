import { useState, type ReactNode } from "react";
import { useApp } from "./App";
import { ABI, API, errorText, sendTx } from "./lib";
import { holderKeyPair } from "./records";
import { Icon } from "./ui";

/** Registrar-authorised ME ID binding + encrypted-inbox registration, shared by /me and /issuer. */
export function useBinding() {
  const { env, wallet, meIdKey, refresh, log } = useApp();
  const [busy, setBusy] = useState("");

  async function enableInbox(key = meIdKey): Promise<boolean> {
    if (!wallet) return false;
    const { pub } = await holderKeyPair(key);
    const message = `CredPass: register record encryption key\nmeIdKey: ${key}\npubkey: ${pub}`;
    const signature = await wallet.signMessage(message);
    const res = await fetch(`${API}/vault/pubkey`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ meIdKey: key.toString(), pubkey: pub, address: wallet.address, signature }),
    });
    log({ label: "啟用加密收件匣", ok: res.ok, detail: res.ok ? "簽發方會把紀錄明文加密給你" : (await res.json()).error });
    return res.ok;
  }

  async function bind() {
    if (!wallet) return;
    setBusy("向 Registrar 查詢 ME ID…");
    try {
      const issuedAt = Math.floor(Date.now() / 1000);
      const message = `CredPass: request ME ID binding\naddress: ${wallet.address}\nissuedAt: ${issuedAt}`;
      const signature = await wallet.signMessage(message);
      const res = await fetch(`${API}/registrar/bind-auth`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ evmAddress: wallet.address, issuedAt, signature }),
      });
      const auth = await res.json();
      if (!res.ok) throw new Error(auth.error);
      setBusy("送出綁定交易…");
      const tx = await sendTx(env, wallet, env.dep.IdentityRegistry, ABI.IdentityRegistry, "bind", [BigInt(auth.meIdKey), BigInt(auth.deadline), auth.signature]);
      log({ label: "綁定 ME ID", hash: tx.hash, ok: true });
      await enableInbox(BigInt(auth.meIdKey));
      refresh();
    } catch (e) {
      log({ label: "綁定 ME ID", ok: false, detail: errorText(e) });
    } finally {
      setBusy("");
    }
  }

  return { bind, enableInbox, busy };
}

export function BindCard({ children }: { children: ReactNode }) {
  const { bind, busy } = useBinding();
  const { wallet } = useApp();
  return (
    <section className="bind">
      <div className="bind-art" aria-hidden="true">
        <span className="bind-node bind-wallet"><Icon name="coins" size={22} /><small>錢包</small></span>
        <span className="bind-link" />
        <span className="bind-node bind-meid"><Icon name="shield" size={22} /><small>ME ID</small></span>
      </div>
      <div className="bind-body">
        <h2>綁定 ME ID</h2>
        {children}
        <p className="bind-who">要綁定的錢包：<code>{wallet?.address}</code></p>
        <button className="btn-primary btn-lg" disabled={!!busy} onClick={bind}>{busy || "綁定 ME ID"}</button>
        <p className="fine">按下後會請錢包簽一段文字（不花手續費），再送出一筆綁定交易。</p>
      </div>
    </section>
  );
}
