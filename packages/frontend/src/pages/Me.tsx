import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { computeScore, decayOf, DAY } from "@credpass/score-spec";
import { RequireWallet, useApp } from "../App";
import { BindCard, useBinding } from "../bind";
import { ABI, API, errorText, read, short } from "../lib";
import { KIND_LABEL, syncRecords, type HolderRecord } from "../records";

export default function Me() {
  return (
    <RequireWallet>
      <Passport />
    </RequireWallet>
  );
}

function Passport() {
  const { env, meIdKey, refresh, tick, log } = useApp();
  const { enableInbox } = useBinding();
  const [records, setRecords] = useState<HolderRecord[]>([]);
  const [complete, setComplete] = useState(true);
  const [issuerNames, setIssuerNames] = useState<Record<string, string>>({});
  const [inboxReady, setInboxReady] = useState<boolean | null>(null);
  const [now, setNow] = useState(0n);

  useEffect(() => {
    if (!meIdKey) return;
    (async () => {
      const r = await syncRecords(env, meIdKey);
      // Read chain time after the records so every record's t <= now (score-spec rejects future records).
      setNow((await env.pc.getBlock()).timestamp);
      setRecords(r.records);
      setComplete(r.complete);
      const names: Record<string, string> = {};
      for (const rec of r.records) {
        if (names[rec.issuer]) continue;
        const i = await read<{ name: string }>(env, env.dep.IssuerRegistry, ABI.IssuerRegistry, "getIssuer", [rec.issuer]);
        names[rec.issuer] = i.name || short(rec.issuer);
      }
      setIssuerNames(names);
      const res = await fetch(`${API}/vault/pubkey?meIdKey=${meIdKey}`);
      setInboxReady(res.ok);
    })().catch((e) => log({ label: "同步紀錄失敗", ok: false, detail: errorText(e) }));
  }, [env, meIdKey, tick, log]);

  if (!meIdKey) {
    return (
      <BindCard>
        <p>
          CredPass 的紀錄綁在你的 ME ID 上，不是錢包地址。Registrar 會確認這個錢包屬於某個 ME ID，
          並簽發綁定授權；之後換錢包只要綁到同一個 ME ID，紀錄就會延續。
        </p>
      </BindCard>
    );
  }

  const known = records.filter((r) => r.plaintextKnown && r.t <= now);
  const score = now ? computeScore(known, now).score : 50n;
  const tier = score >= 80n ? "良好信用（抵押 50%）" : score >= 60n ? "一般信用（抵押 100%）" : "未達門檻（抵押 150%）";

  return (
    <>
      <section className="card passport">
        <div>
          <h2>我的信用護照</h2>
          <p className="muted">ME ID 鍵：<code>{meIdKey.toString().slice(0, 18)}…</code></p>
        </div>
        <div className="score">
          <div className="big">{score.toString()}</div>
          <div>{tier}</div>
          <small className="muted">分數只在你的瀏覽器計算，借貸方看不到</small>
        </div>
      </section>

      {!complete && <div className="card error">紀錄不完整：有鏈上紀錄找不到明文。請簽發方重新投遞，或按「重新同步」。</div>}
      {inboxReady === false && (
        <div className="card hint">
          尚未啟用加密收件匣，簽發方無法把紀錄內容交給你。<button onClick={() => enableInbox().then(setInboxReady)}>啟用</button>
        </div>
      )}

      <section className="card">
        <div className="row">
          <h3>紀錄（{records.length} / 32）</h3>
          <button className="ghost" onClick={refresh}>重新同步</button>
          <Link to="/lend" className="button">用這本護照去借款 →</Link>
        </div>
        {records.length === 0 ? (
          <p className="muted">還沒有紀錄。請房東、社團或接案平台為你簽發。</p>
        ) : (
          <table>
            <thead>
              <tr><th>#</th><th>類型</th><th>結果</th><th>簽發方</th><th>權重</th><th>日期</th><th>目前效力</th></tr>
            </thead>
            <tbody>
              {records.map((r) => {
                const age = now > r.t ? now - r.t : 0n;
                const d = decayOf(age);
                const nextDays = d === 4n ? 90n - age / DAY : d === 2n ? 180n - age / DAY : d === 1n ? 365n - age / DAY : 0n;
                return (
                  <tr key={r.index}>
                    <td>{r.index + 1}</td>
                    <td>{r.plaintextKnown ? KIND_LABEL[r.kind.toString()] ?? `類型 ${r.kind}` : "（未取得明文）"}</td>
                    <td>{r.plaintextKnown ? (r.outcome === 1n ? <span className="pos">正面</span> : <span className="neg">負面</span>) : "?"}</td>
                    <td>{issuerNames[r.issuer] ?? short(r.issuer)}</td>
                    <td>×{r.weight.toString()}</td>
                    <td>{new Date(Number(r.t) * 1000).toLocaleDateString("zh-TW")}</td>
                    <td>×{d.toString()}{d > 0n && <small className="muted"> · {nextDays.toString()} 天後衰減</small>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="muted small">鏈上公開的只有：簽發方、權重、時間、筆數。類型與正負面只存在你的瀏覽器。</p>
      </section>
    </>
  );
}
