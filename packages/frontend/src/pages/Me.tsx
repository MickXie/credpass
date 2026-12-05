import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { computeScore, decayOf, DAY } from "@credpass/score-spec";
import { RequireWallet, useApp } from "../App";
import { BindCard, useBinding } from "../bind";
import { ABI, API, errorText, read, short } from "../lib";
import { KIND_LABEL, syncRecords, type HolderRecord } from "../records";
import { CopyButton, Icon, Mascot, ScoreDial, Stamp } from "../ui";

export default function Me() {
  return (
    <RequireWallet>
      <Passport />
    </RequireWallet>
  );
}

/** Passport machine-readable zone: two fixed-width lines built from the ME ID key and wallet. */
function mrz(meIdKey: bigint, address: string): [string, string] {
  const key = meIdKey.toString().slice(0, 30).padEnd(30, "<");
  const addr = address.slice(2).toUpperCase().slice(0, 28);
  return [`P<CRP<<MEID<<${key}`.slice(0, 44).padEnd(44, "<"), `${addr}<<400<<CREDPASS`.slice(0, 44).padEnd(44, "<")];
}

const fmtDate = (t: bigint) => new Date(Number(t) * 1000).toLocaleDateString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" });

function Passport() {
  const { env, wallet, meIdKey, refresh, tick, log } = useApp();
  const { enableInbox } = useBinding();
  const [records, setRecords] = useState<HolderRecord[]>([]);
  const [complete, setComplete] = useState(true);
  const [issuerNames, setIssuerNames] = useState<Record<string, string>>({});
  const [inboxReady, setInboxReady] = useState<boolean | null>(null);
  const [now, setNow] = useState(0n);
  const [syncing, setSyncing] = useState(false);
  // Stamps beyond this index are new since the last sync and get the landing animation.
  const [freshFrom, setFreshFrom] = useState(Number.POSITIVE_INFINITY);
  // Record count from the previous sync of this holder; null = first load, where nothing counts as new.
  // A ref (not the `records` closure) so StrictMode's double-run and overlapping syncs see the latest value.
  const lastCount = useRef<number | null>(null);

  useEffect(() => {
    lastCount.current = null;
  }, [meIdKey]);

  useEffect(() => {
    if (!meIdKey) return;
    // A sync still in flight for a previous holder (or tick) must not write into this one.
    let stale = false;
    setSyncing(true);
    (async () => {
      const r = await syncRecords(env, meIdKey);
      // Read chain time after the records so every record's t <= now (score-spec rejects future records).
      const ts = (await env.pc.getBlock()).timestamp;
      if (stale) return;
      setNow(ts);
      setFreshFrom(lastCount.current ?? r.records.length);
      lastCount.current = r.records.length;
      setRecords(r.records);
      setComplete(r.complete);
      const names: Record<string, string> = {};
      for (const rec of r.records) {
        if (names[rec.issuer]) continue;
        const i = await read<{ name: string }>(env, env.dep.IssuerRegistry, ABI.IssuerRegistry, "getIssuer", [rec.issuer]);
        names[rec.issuer] = i.name || short(rec.issuer);
      }
      const res = await fetch(`${API}/vault/pubkey?meIdKey=${meIdKey}`);
      if (stale) return;
      setIssuerNames(names);
      setInboxReady(res.ok);
    })()
      .catch((e) => !stale && log({ label: "同步紀錄失敗", ok: false, detail: errorText(e) }))
      .finally(() => !stale && setSyncing(false));
    return () => {
      stale = true;
    };
  }, [env, meIdKey, tick, log]);

  if (!meIdKey) {
    return (
      <BindCard>
        <p>
          CredPass 的紀錄綁在你的 ME ID 上，不是錢包地址。綁定時，Registrar 會確認這個錢包屬於哪個 ME ID。
          以後換錢包，只要綁回同一個 ME ID，紀錄就會延續。
        </p>
      </BindCard>
    );
  }

  const known = records.filter((r) => r.plaintextKnown && r.t <= now);
  // null until the first sync lands, so no provisional number (or tier) flashes before the real one.
  const score = now ? computeScore(known, now).score : null;
  const tier =
    score === null ? "計算中…" : score >= 80n ? "良好信用（抵押 50%）" : score >= 60n ? "一般信用（抵押 100%）" : "未達門檻（抵押 150%）";
  const [l1, l2] = mrz(meIdKey, wallet?.address ?? "0x");

  return (
    <>
      <section className="spread" aria-label="我的信用護照">
        <div className="leaf leaf-id passport">
          <div className="leaf-head">
            <h1>我的信用護照</h1>
            <span className="tag tag-gold"><Icon name="shield" size={14} />ME ID 已綁定</span>
          </div>
          <div className="id-grid">
            <div className="score">
              <div className="dial-wrap dial-lg">
                <ScoreDial score={score === null ? 0 : Number(score)} />
                <div className="big">{score === null ? "…" : score.toString()}</div>
              </div>
              <div className="tier-text">{tier}</div>
            </div>
            <dl className="id-facts">
              <div><dt>持有者</dt><dd>{wallet?.label}</dd></div>
              <div><dt>錢包</dt><dd><code>{short(wallet?.address)}</code></dd></div>
              <div><dt>ME ID 鍵</dt><dd><code>{meIdKey.toString().slice(0, 18)}…</code></dd></div>
              <div><dt>蓋章數</dt><dd>{records.length} / 32</dd></div>
            </dl>
          </div>
          <span className="sticky sticky-on-paper">分數只在你的瀏覽器計算，借貸方看不到</span>
          <div className="mrz" aria-hidden="true">
            <span>{l1}</span>
            <span>{l2}</span>
          </div>
        </div>

        <div className="leaf leaf-visa">
          <div className="leaf-head">
            <h2>簽證頁</h2>
            <span className="fine">{syncing ? "同步中…" : "顏色代表類型，紅色是違約"}</span>
          </div>
          {records.length === 0 ? (
            <div className="empty">
              <Mascot mood="wink" size={96} />
              <strong>還沒有章</strong>
              <p>把錢包地址給房東、社團或接案平台，請他們在「簽發方」頁幫你蓋章。</p>
              {wallet && <CopyButton text={wallet.address} label="複製我的錢包地址" />}
            </div>
          ) : (
            <div className="visa-grid">
              {records.map((r) => (
                <Stamp
                  key={r.index}
                  kind={r.plaintextKnown ? r.kind.toString() : undefined}
                  positive={r.outcome === 1n}
                  issuer={issuerNames[r.issuer] ?? short(r.issuer)}
                  date={fmtDate(r.t)}
                  weight={r.weight.toString()}
                  index={r.index}
                  fresh={r.index >= freshFrom}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {!complete && (
        <div className="notice notice-error">
          <Mascot mood="worried" size={56} />
          <div>
            <strong>有章看不到內容</strong>
            <p>鏈上有紀錄，但還沒收到它的明文，所以分數可能不準、也還不能產生證明。請按「重新同步」，或請簽發方重新投遞。</p>
          </div>
        </div>
      )}
      {inboxReady === false && (
        <div className="notice">
          <Icon name="lock" size={22} />
          <div>
            <strong>還沒啟用加密收件匣</strong>
            <p>啟用後，簽發方才能把章的內容加密交給你。</p>
          </div>
          <button className="btn-primary" onClick={() => enableInbox().then(setInboxReady)}>啟用</button>
        </div>
      )}

      <section className="panel">
        <div className="row">
          <h3>紀錄（{records.length} / 32）</h3>
          <button className="btn-quiet" onClick={refresh}>重新同步</button>
          <Link to="/lend" className="btn-primary">用這本護照去借款</Link>
        </div>
        {records.length === 0 ? (
          <p className="muted">蓋了章之後，明細會列在這裡。</p>
        ) : (
          <div className="table-wrap">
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
                      <td>{fmtDate(r.t)}</td>
                      <td>×{d.toString()}{d > 0n && <small className="muted">，{nextDays.toString()} 天後減半</small>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine">鏈上公開的只有：簽發方、權重、時間、筆數。類型與正負面只存在你的瀏覽器。</p>
      </section>
    </>
  );
}
