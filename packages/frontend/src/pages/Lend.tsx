import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { formatEther, parseEther, type Address } from "viem";
import { accumulatorOf, computeScore } from "@credpass/score-spec";
import { RequireWallet, useApp } from "../App";
import { ABI, errorText, eventsOf, read, sendTx, short } from "../lib";
import { syncRecords } from "../records";
import { proveInWorker } from "../prove";
import { Icon, Mascot, Steps } from "../ui";

interface Loan {
  borrower: Address;
  meIdKey: bigint;
  principal: bigint;
  collateral: bigint;
  due: bigint;
  collateralRatioPct: number;
  status: number; // 1 active, 2 repaid, 3 defaulted
}
const STATUS = ["—", "進行中", "已還款", "已違約"];

export default function Lend() {
  return (
    <RequireWallet>
      <LendPage />
    </RequireWallet>
  );
}

function LendPage() {
  const { env, wallet, meIdKey, tick, refresh, log } = useApp();
  const [amountText, setAmountText] = useState("1");
  const [busy, setBusy] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [liquidity, setLiquidity] = useState(0n);
  const [loans, setLoans] = useState<(Loan & { id: bigint })[]>([]);
  const [score, setScore] = useState<bigint | null>(null);
  const [now, setNow] = useState(0n);
  const [times, setTimes] = useState<number[]>(() => JSON.parse(localStorage.getItem("credpass:proofTimes") ?? "[]"));

  let amount = 0n;
  try {
    amount = parseEther(amountText || "0");
  } catch {
    amount = 0n;
  }
  const need = (pct: bigint) => (amount * pct + 99n) / 100n;

  useEffect(() => {
    (async () => {
      setLiquidity(await read<bigint>(env, env.dep.CredLendPool, ABI.CredLendPool, "availableLiquidity"));
      setNow((await env.pc.getBlock()).timestamp);
      const n = await read<bigint>(env, env.dep.CredLendPool, ABI.CredLendPool, "loanCount");
      const out = [];
      for (let i = 0n; i < n; i++) out.push({ id: i, ...(await read<Loan>(env, env.dep.CredLendPool, ABI.CredLendPool, "getLoan", [i])) });
      setLoans(out.reverse());
      if (meIdKey) {
        const r = await syncRecords(env, meIdKey);
        setScore(r.complete ? computeScore(r.records, (await env.pc.getBlock()).timestamp).score : null);
      }
    })().catch((e) => log({ label: "讀取借貸池", ok: false, detail: errorText(e) }));
  }, [env, meIdKey, tick, log]);

  const provable = score === null ? 0n : score >= 80n ? 80n : score >= 60n ? 60n : 0n;

  async function borrow(withProof: boolean) {
    if (!wallet || !meIdKey) return;
    const threshold = withProof ? provable : 0n;
    try {
      let context = 0n;
      let nowTs = 0n;
      let proof: bigint[] = Array(8).fill(0n);
      if (withProof) {
        setBusy("同步紀錄…");
        const { records, complete } = await syncRecords(env, meIdKey);
        const onchainAcc = await read<bigint>(env, env.dep.AttestationRegistry, ABI.AttestationRegistry, "accOf", [meIdKey]);
        if (!complete || (await accumulatorOf(records)) !== onchainAcc) throw new Error("紀錄不完整或累加器已更新，請到持有者頁重新同步");
        setBusy("向借貸池取得一次性 context…");
        const ctxTx = await sendTx(env, wallet, env.dep.CredLendPool, ABI.CredLendPool, "requestContext");
        context = eventsOf<{ context: bigint }>(ctxTx.receipt, "ContextIssued")[0].context;
        log({ label: "取得證明請求 context", hash: ctxTx.hash, ok: true });
        nowTs = (await env.pc.getBlock()).timestamp;
        setBusy("在瀏覽器內產生零知識證明…");
        setElapsed(0);
        const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
        try {
          const res = await proveInWorker(records, { meIdKey, now: nowTs, threshold, context });
          proof = res.proof;
          const next = [...times, Math.round(res.ms)];
          setTimes(next);
          localStorage.setItem("credpass:proofTimes", JSON.stringify(next));
          log({ label: `產生證明「分數 ≥ ${threshold}」`, ok: true, detail: `${(res.ms / 1000).toFixed(2)} 秒（未公開分數與紀錄）` });
        } finally {
          clearInterval(timer);
        }
      }
      setBusy("送出借款交易…");
      const collateral = await read<bigint>(env, env.dep.CredLendPool, ABI.CredLendPool, "requiredCollateral", [amount, threshold]);
      const tx = await sendTx(env, wallet, env.dep.CredLendPool, ABI.CredLendPool, "borrow", [amount, threshold, context, nowTs, proof], collateral);
      log({ label: `借款 ${formatEther(amount)} MEC，抵押 ${formatEther(collateral)} MEC`, hash: tx.hash, ok: true });
      refresh();
    } catch (e) {
      log({ label: "借款", ok: false, detail: errorText(e) });
    } finally {
      setBusy("");
    }
  }

  async function act(fn: "repay" | "markDefault", loan: Loan & { id: bigint }) {
    if (!wallet) return;
    try {
      const tx = await sendTx(env, wallet, env.dep.CredLendPool, ABI.CredLendPool, fn, [loan.id], fn === "repay" ? loan.principal : undefined);
      log({ label: fn === "repay" ? `還款 #${loan.id}（借貸池寫入正面紀錄）` : `標記 #${loan.id} 違約（寫入負面紀錄，綁在對方 ME ID）`, hash: tx.hash, ok: true });
      refresh();
    } catch (e) {
      log({ label: fn === "repay" ? "還款" : "標記違約", ok: false, detail: errorText(e) });
    }
  }

  const sorted = [...times].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null;

  // Which stage of the proof flow `busy` is in (labels come from borrow()).
  const STAGES = ["同步紀錄", "取得一次性 context", "在瀏覽器產生證明", "送出借款交易"];
  const stage = busy.startsWith("同步") ? 0 : busy.startsWith("向借貸池") ? 1 : busy.includes("零知識") ? 2 : busy.startsWith("送出") ? 3 : -1;
  const tiers = [
    { th: 0n, title: "不出示證明", note: "任何人都可以", pct: 150n },
    { th: 60n, title: "分數 ≥ 60", note: "一般信用", pct: 100n },
    { th: 80n, title: "分數 ≥ 80", note: "良好信用", pct: 50n },
  ];

  return (
    <>
      <section className="panel lend">
        <div className="lend-head">
          <div>
            <h1>CredLend 借貸池（Demo）</h1>
            <p className="muted">可借資金 {formatEther(liquidity)} MEC，借款期限 {Math.round(Number(env.dep.loanDuration) / 60)} 分鐘。</p>
          </div>
          <label className="amount">
            借款金額（MEC）
            <input value={amountText} onChange={(e) => setAmountText(e.target.value)} inputMode="decimal" />
          </label>
        </div>

        <div className="tiers">
          {tiers.map((t) => {
            const mine = provable === t.th;
            return (
              <div key={t.title} className={`tier ${mine ? "mine" : ""}`}>
                {mine && <span className="tag tag-gold tier-badge">{t.th === 0n ? "你目前的條件" : "你的分數夠"}</span>}
                <h3>{t.title}</h3>
                <span className="tier-note">{t.note}</span>
                <div className="tier-bar" style={{ ["--h" as string]: `${Number(t.pct) / 1.5}%` }} aria-hidden="true" />
                <div className="pct">{t.pct.toString()}%</div>
                <div>抵押 {formatEther(need(t.pct))} MEC</div>
                {t.th === 0n && (
                  <button className="btn-quiet" disabled={!meIdKey || !!busy || amount === 0n} onClick={() => borrow(false)}>直接借款</button>
                )}
              </div>
            );
          })}
        </div>

        {!meIdKey ? (
          <div className="notice">
            <Mascot mood="wink" size={56} />
            <div>
              <strong>還沒綁定 ME ID</strong>
              <p>綁定之後，紀錄才會算到你身上。</p>
            </div>
            <Link to="/me" className="btn-primary">去綁定</Link>
          </div>
        ) : provable > 0n ? (
          <div className="prove-row">
            <button className="btn-primary btn-lg" disabled={!!busy || amount === 0n} onClick={() => borrow(true)}>
              {busy ? `${busy}${busy.includes("零知識") ? `（${elapsed} 秒）` : ""}` : `出示證明（分數 ≥ ${provable}）借款，少抵押 ${formatEther(need(150n) - need(provable >= 80n ? 50n : 100n))} MEC`}
            </button>
            <p className="fine"><Icon name="lock" size={14} /> 借貸方只會知道「是否過門檻」，分數、紀錄內容、正負面都不會公開。</p>
          </div>
        ) : (
          <p className="muted">{score === null ? "紀錄未同步完整，無法產生證明。" : "目前分數未達 60，只能用 150% 抵押借款。"}</p>
        )}
        {stage >= 0 && (
          <div className="prove-progress" aria-live="polite">
            <Steps items={STAGES} current={stage} />
          </div>
        )}
        {busy && stage < 0 && <p className="muted">{busy}</p>}
        {median !== null && <p className="fine">這台瀏覽器產生證明的時間中位數 {(median / 1000).toFixed(2)} 秒（{times.length} 次）。</p>}
      </section>

      <section className="panel">
        <h3>借款列表</h3>
        {loans.length === 0 ? (
          <p className="muted">還沒有人借款。</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>借款人</th><th>本金</th><th>抵押</th><th>抵押率</th><th>到期</th><th>狀態</th><th></th></tr></thead>
              <tbody>
                {loans.map((l) => {
                  const mine = l.meIdKey === meIdKey;
                  const overdue = l.status === 1 && now > l.due;
                  return (
                    <tr key={l.id.toString()} className={mine ? "mine" : ""}>
                      <td>{l.id.toString()}</td>
                      <td><code>{short(l.borrower)}</code>{mine && <span className="tag tag-small">我的 ME ID</span>}</td>
                      <td>{formatEther(l.principal)}</td>
                      <td>{formatEther(l.collateral)}</td>
                      <td>{l.collateralRatioPct}%</td>
                      <td>{new Date(Number(l.due) * 1000).toLocaleTimeString("zh-TW")}</td>
                      <td>{overdue ? <span className="status status-bad neg">已逾期</span> : <span className={`status status-${l.status}`}>{STATUS[l.status]}</span>}</td>
                      <td className="actions">
                        {l.status === 1 && l.borrower.toLowerCase() === wallet?.address.toLowerCase() && <button className="btn-primary btn-sm" onClick={() => act("repay", l)}>還款</button>}
                        {overdue && <button className="btn-danger-soft btn-sm" onClick={() => act("markDefault", l)}>標記違約</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="fine">逾期未還的借款，任何人都可以標記違約。違約紀錄會寫進借款人的 ME ID，換錢包也帶著走。</p>
      </section>
    </>
  );
}
