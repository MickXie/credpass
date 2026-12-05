import { useEffect, useState } from "react";
import { isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { contentCommitment, randomSalt } from "@credpass/score-spec";
import { RequireWallet, useApp } from "../App";
import { BindCard } from "../bind";
import { ABI, API, DEMO_ACCOUNTS, errorText, read, sendTx, short } from "../lib";
import { encryptFor } from "../records";
import { Icon, Steps } from "../ui";

interface IssuerInfo {
  meIdKey: bigint;
  tier: number;
  stake: bigint;
  active: boolean;
  exists: boolean;
  name: string;
}

const KINDS = [
  { v: 1, label: "準時繳租" },
  { v: 2, label: "活動出席" },
  { v: 3, label: "準時交件" },
  { v: 6, label: "Demo Day 出席" },
];

export default function Issuer() {
  return (
    <RequireWallet>
      <IssuerPortal />
    </RequireWallet>
  );
}

function IssuerPortal() {
  const { env, wallet, meIdKey, tick, refresh, log } = useApp();
  const [me, setMe] = useState<IssuerInfo | null>(null);
  const [name, setName] = useState(wallet?.label ?? "");
  const [busy, setBusy] = useState("");
  const isAdmin = wallet?.address.toLowerCase() === env.dep.deployer.toLowerCase();

  useEffect(() => {
    if (!wallet) return;
    read<IssuerInfo>(env, env.dep.IssuerRegistry, ABI.IssuerRegistry, "getIssuer", [wallet.address]).then(setMe);
    setName(wallet.label === "MetaMask" ? "" : wallet.label);
  }, [env, wallet, tick]);

  async function apply() {
    if (!wallet) return;
    setBusy("送出申請…");
    try {
      const tx = await sendTx(env, wallet, env.dep.IssuerRegistry, ABI.IssuerRegistry, "applyAsIssuer", [name], BigInt(env.dep.minStake));
      log({ label: `申請成為簽發方「${name}」`, hash: tx.hash, ok: true });
      refresh();
    } catch (e) {
      log({ label: "申請成為簽發方", ok: false, detail: errorText(e) });
    } finally {
      setBusy("");
    }
  }

  if (!meIdKey && !isAdmin) {
    return (
      <BindCard>
        <p>簽發方本身也必須有 ME ID（避免同一人開多個假簽發方灌水）。先綁定，才能申請成為簽發方。</p>
      </BindCard>
    );
  }

  const stepNow = !meIdKey ? 0 : !me?.exists ? 1 : !me.active ? 2 : 3;
  return (
    <>
      {isAdmin && <AdminPanel />}
      {!isAdmin && (
        <section className="panel issuer-steps">
          <h1>成為簽發方</h1>
          <Steps items={["綁定 ME ID", "申請並質押", "等管理員核准", "開始簽發"]} current={stepNow} />
        </section>
      )}
      <section className="panel">
        <h2>簽發方狀態</h2>
        {!meIdKey ? (
          <p className="muted">管理員帳號不需要是簽發方。</p>
        ) : !me?.exists ? (
          <>
            <p>申請需質押 {Number(env.dep.minStake) / 1e18} MEC，由管理員審核並指定等級（權重 1 / 2 / 4）。違規可被停權、沒收質押。</p>
            <div className="row">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="簽發方名稱（例如：海大租屋房東）" />
              <button className="btn-primary" disabled={!name || !!busy} onClick={apply}>{busy || "申請成為簽發方"}</button>
            </div>
          </>
        ) : (
          <p className="issuer-status">
            <Icon name="stamp" size={18} />
            <b>{me.name}</b> · 等級 {me.tier || "—"}（權重 {[0, 1, 2, 4][me.tier] ?? 0}）· 質押 {Number(me.stake) / 1e18} MEC ·{" "}
            {me.active ? <span className="pos">已啟用</span> : <span className="warn">等待管理員核准 / 已停權</span>}
          </p>
        )}
      </section>
      {me?.active && <AttestForm />}
    </>
  );
}

function AttestForm() {
  const { env, wallet, log, refresh } = useApp();
  const [holder, setHolder] = useState("");
  const [holderKey, setHolderKey] = useState<bigint | null>(null);
  const [kind, setKind] = useState(1);
  const [outcome, setOutcome] = useState<0 | 1>(1);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    setHolderKey(null);
    if (!isAddress(holder)) return;
    read<bigint>(env, env.dep.IdentityRegistry, ABI.IdentityRegistry, "meIdKeyOf", [holder as Address]).then(setHolderKey);
  }, [env, holder]);

  async function attest() {
    if (!wallet || !holderKey) return;
    try {
      setBusy("計算承諾值…");
      const salt = randomSalt();
      const cc = await contentCommitment(BigInt(kind), BigInt(outcome), salt);
      setBusy("送出簽發交易…");
      const tx = await sendTx(env, wallet, env.dep.AttestationRegistry, ABI.AttestationRegistry, "attest", [holderKey, cc]);
      const label = KINDS.find((k) => k.v === kind)?.label;
      log({ label: `簽發「${label}」${outcome ? "正面" : "負面"}紀錄給 ${short(holder)}（鏈上只存承諾值）`, hash: tx.hash, ok: true });

      setBusy("加密投遞明文…");
      const pk = await fetch(`${API}/vault/pubkey?meIdKey=${holderKey}`);
      if (!pk.ok) {
        log({ label: "投遞明文", ok: false, detail: "持有者尚未啟用加密收件匣；請對方到「持有者」頁啟用後重新簽發" });
      } else {
        const { pubkey } = await pk.json();
        const ciphertext = await encryptFor(pubkey, JSON.stringify({ kind: String(kind), outcome: String(outcome), salt: salt.toString() }));
        const res = await fetch(`${API}/vault/deposit`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ meIdKey: holderKey.toString(), from: wallet.address, ciphertext }),
        });
        log({ label: "加密投遞紀錄明文給持有者", ok: res.ok });
      }
      refresh();
    } catch (e) {
      log({ label: "簽發紀錄", ok: false, detail: errorText(e) });
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel stamp-pad">
      <h2>簽發履約紀錄</h2>
      <p className="muted">輸入持有者的錢包地址，選擇紀錄類型與結果。紀錄會綁在對方的 ME ID 上。</p>
      <label>
        持有者錢包地址
        <input list="demo-holders" value={holder} onChange={(e) => setHolder(e.target.value.trim())} placeholder="0x…" />
      </label>
      {env.chain.id === 31337 && (
        <datalist id="demo-holders">
          {DEMO_ACCOUNTS.map((a) => (
            <option key={a.label} value={privateKeyToAccount(a.key as Hex).address}>{a.label}</option>
          ))}
        </datalist>
      )}
      {isAddress(holder) && (
        <p className={`holder-check ${holderKey ? "is-ok" : ""}`}>
          {holderKey === null ? "查詢中…" : holderKey === 0n ? "⚠ 這個地址尚未綁定 ME ID" : `ME ID 鍵 ${holderKey.toString().slice(0, 14)}…（紀錄會綁在這個 ME ID 上）`}
        </p>
      )}
      <div className="row">
        <select value={kind} onChange={(e) => setKind(Number(e.target.value))}>
          {KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}
        </select>
        <div className="outcome" role="radiogroup" aria-label="結果">
          <label className="radio radio-pos"><input type="radio" name="outcome" checked={outcome === 1} onChange={() => setOutcome(1)} /> 正面（履約）</label>
          <label className="radio radio-neg"><input type="radio" name="outcome" checked={outcome === 0} onChange={() => setOutcome(0)} /> 負面（違約）</label>
        </div>
        <button className="btn-primary btn-lg" disabled={!holderKey || !!busy} onClick={attest}>{busy || "簽發"}</button>
      </div>
      <p className="fine">鏈上只會看到「誰簽發、權重、時間」；類型與正負面以承諾值隱藏，明文加密後只交給持有者。</p>
    </section>
  );
}

function AdminPanel() {
  const { env, wallet, tick, refresh, log } = useApp();
  const [pending, setPending] = useState<{ issuer: Address; name: string; info: IssuerInfo }[]>([]);
  const [tiers, setTiers] = useState<Record<string, number>>({});

  useEffect(() => {
    (async () => {
      const logs = await env.pc.getContractEvents({ address: env.dep.IssuerRegistry, abi: ABI.IssuerRegistry, eventName: "Applied", fromBlock: 0n });
      const out = [];
      for (const l of logs) {
        const a = (l as unknown as { args: { issuer: Address; name: string } }).args;
        const info = await read<IssuerInfo>(env, env.dep.IssuerRegistry, ABI.IssuerRegistry, "getIssuer", [a.issuer]);
        out.push({ issuer: a.issuer, name: a.name, info });
      }
      setPending(out);
    })();
  }, [env, tick]);

  async function act(fn: "approve" | "suspend", issuer: Address) {
    if (!wallet) return;
    try {
      const args = fn === "approve" ? [issuer, tiers[issuer] ?? 2] : [issuer];
      const tx = await sendTx(env, wallet, env.dep.IssuerRegistry, ABI.IssuerRegistry, fn, args);
      log({ label: `${fn === "approve" ? "核准" : "停權"}簽發方 ${short(issuer)}`, hash: tx.hash, ok: true });
      refresh();
    } catch (e) {
      log({ label: "管理員操作", ok: false, detail: errorText(e) });
    }
  }

  return (
    <section className="panel admin">
      <h2>管理員：簽發方審核</h2>
      {pending.length === 0 ? (
        <p className="muted">目前沒有待審核的申請。簽發方送出申請後會出現在這裡。</p>
      ) : (
        <div className="table-wrap"><table>
          <thead><tr><th>名稱</th><th>地址</th><th>狀態</th><th>等級</th><th></th></tr></thead>
          <tbody>
            {pending.map((p) => (
              <tr key={p.issuer}>
                <td>{p.name}</td>
                <td><code>{short(p.issuer)}</code></td>
                <td>{p.info.active ? <span className="status status-2">已啟用（等級 {p.info.tier}）</span> : <span className="status status-wait">待審核 / 停權</span>}</td>
                <td>
                  <select value={tiers[p.issuer] ?? 2} onChange={(e) => setTiers({ ...tiers, [p.issuer]: Number(e.target.value) })}>
                    <option value={1}>1（權重 1）</option>
                    <option value={2}>2（權重 2）</option>
                    <option value={3}>3（權重 4）</option>
                  </select>
                </td>
                <td>
                  <button className="btn-primary btn-sm" onClick={() => act("approve", p.issuer)}>核准</button>{" "}
                  {p.info.active && <button className="btn-danger-soft btn-sm" onClick={() => act("suspend", p.issuer)}>停權</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </section>
  );
}
