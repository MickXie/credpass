import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../App";
import { ABI, read } from "../lib";
import { CircleArrow, CopyButton, Icon, Mascot, OpeningPassport, ScoreDial, Stamp, useSeen } from "../ui";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1><span>你的信用，</span><span>跟著你走。</span></h1>
          <p className="lede">
            房東、社團、接案平台在你的護照上蓋章，章綁在你的 ME ID 上。需要借錢時，只要證明「分數過門檻」，
            分數多少、蓋過哪些章，對方都看不到。
          </p>
          <div className="hero-actions">
            <Link to="/me" className="btn-primary btn-lg">打開我的護照</Link>
            <a href="#why" className="btn-quiet">為什麼洗不掉壞紀錄</a>
          </div>
          <p className="hero-note">
            <Icon name="lock" size={16} />
            換了錢包也一樣：新錢包綁回同一個 ME ID，舊的章都還在。
          </p>
        </div>
        <OpeningPassport />
      </section>

      <NextSteps />

      <section className="worlds" aria-label="三種角色">
        <HolderWorld />
        <IssuerWorld />
        <LenderWorld />
        <PrivacyPanel />
      </section>

      <WhyPanel />
    </>
  );
}

// ------------------------------------------------------------------ personalised path

function NextSteps() {
  const { env, wallet, meIdKey, tick } = useApp();
  const [count, setCount] = useState(0n);
  const [loan, setLoan] = useState(0n);

  useEffect(() => {
    if (!meIdKey) {
      setCount(0n);
      setLoan(0n);
      return;
    }
    read<bigint>(env, env.dep.AttestationRegistry, ABI.AttestationRegistry, "countOf", [meIdKey]).then(setCount, () => setCount(0n));
    read<bigint>(env, env.dep.CredLendPool, ABI.CredLendPool, "activeLoanOf", [meIdKey]).then(setLoan, () => setLoan(0n));
  }, [env, meIdKey, tick]);

  const done = [!!wallet, meIdKey > 0n, count > 0n, loan > 0n];
  const now = done.indexOf(false);
  const steps = [
    { t: "選一個身分", d: "右上角的「選擇身分」。示範時每個角色都是現成的帳號。" },
    { t: "綁定 ME ID", d: "把錢包連到你的 ME ID，紀錄從此綁在人身上。", to: "/me", cta: "去綁定" },
    { t: "收集蓋章", d: "把錢包地址給房東、社團或接案平台，請他們幫你簽發紀錄。" },
    { t: "出示證明借款", d: "分數 ≥ 80，抵押從 150% 降到 50%。", to: "/lend", cta: "去借款" },
  ];

  return (
    <section className="path" aria-labelledby="path-title">
      <div className="path-head">
        <h2 id="path-title">{now === -1 ? "四步都完成了" : "你的下一步"}</h2>
        <p>{wallet ? `目前身分：${wallet.label}` : "還沒選身分。"}</p>
      </div>
      <ol className="path-list">
        {steps.map((s, i) => (
          <li key={s.t} className={done[i] ? "done" : i === now ? "now" : ""}>
            <span className="step-dot">{done[i] ? <Icon name="check" size={14} /> : i + 1}</span>
            <div>
              <strong>{s.t}</strong>
              <p>{s.d}</p>
              {i === now && s.to && <Link to={s.to} className="btn-primary btn-sm">{s.cta}</Link>}
              {i === now && i === 2 && wallet && <CopyButton text={wallet.address} label="複製我的錢包地址" />}
              {i === 3 && done[3] && <Link to="/lend" className="btn-quiet btn-sm">查看借款</Link>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------------ colour worlds

function HolderWorld() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [score, setScore] = useState(50);
  useEffect(() => {
    if (!seen) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setScore(86);
      return;
    }
    let v = 50;
    const id = setInterval(() => {
      v += 2;
      setScore(Math.min(v, 86));
      if (v >= 86) clearInterval(id);
    }, 28);
    return () => clearInterval(id);
  }, [seen]);
  return (
    <Link to="/me" className="world world-holder">
      <div className="world-top">
        <span className="world-role"><Icon name="passport" size={16} />持有者</span>
        <span className="tag">只在你的瀏覽器計算</span>
      </div>
      <h3>一本跟著你的護照</h3>
      <p>每枚章都有效期：90 天內全額，之後逐步減半。好習慣要持續，舊的壞紀錄也會慢慢淡去。</p>
      <div className="world-demo holder-demo" ref={ref}>
        <div className="dial-wrap">
          <ScoreDial score={score} />
          <span className="dial-num">{score}</span>
        </div>
        <span className="sticky">借貸方只會知道「過了 80」</span>
      </div>
      <div className="world-foot">
        <span>打開我的護照</span>
        <CircleArrow label="前往我的護照" />
      </div>
    </Link>
  );
}

const DEMO_STAMPS = [
  { kind: "1", issuer: "海大租屋房東", weight: "2" },
  { kind: "2", issuer: "資工系學會", weight: "1" },
  { kind: "3", issuer: "接案平台", weight: "4" },
  { kind: "6", issuer: "Demo Day", weight: "1" },
];

function IssuerWorld() {
  const [n, setN] = useState(1);
  return (
    <div className="world world-issuer">
      <div className="world-top">
        <span className="world-role"><Icon name="stamp" size={16} />簽發方</span>
        <span className="tag">需質押、需核准</span>
      </div>
      <h3>你蓋的章，別人帶得走</h3>
      <p>簽發方也要有 ME ID 並質押 MEC。亂蓋章會被停權、沒收質押，所以章才有份量。</p>
      <div className="world-demo issuer-demo">
        <div className="mini-stamps">
          {DEMO_STAMPS.slice(0, n).map((s, i) => (
            <Stamp key={i} {...s} date="2026/12" index={i * 3 + 2} fresh={i === n - 1 && n > 1} />
          ))}
        </div>
        <button type="button" className="btn-on-dark" onClick={() => setN((x) => (x >= DEMO_STAMPS.length ? 1 : x + 1))}>
          <Icon name="stamp" size={16} />
          {n >= DEMO_STAMPS.length ? "清空重來" : "試蓋一枚章"}
        </button>
      </div>
      <Link to="/issuer" className="world-foot">
        <span>成為簽發方</span>
        <CircleArrow label="前往簽發方頁面" />
      </Link>
    </div>
  );
}

const TIERS = [
  { key: "none", label: "不出示證明", pct: 150 },
  { key: "60", label: "分數 ≥ 60", pct: 100 },
  { key: "80", label: "分數 ≥ 80", pct: 50 },
];

function LenderWorld() {
  const [t, setT] = useState(2);
  const pct = TIERS[t].pct;
  return (
    <div className="world world-lender">
      <div className="world-top">
        <span className="world-role"><Icon name="coins" size={16} />借貸方</span>
        <span className="tag">鏈上驗證</span>
      </div>
      <h3>信用越好，押得越少</h3>
      <p>借 1,000 MEC，要先押多少？</p>
      <div className="world-demo lender-demo">
        <div className="seg" role="radiogroup" aria-label="出示的證明">
          {TIERS.map((x, i) => (
            <button key={x.key} type="button" role="radio" aria-checked={t === i} className={t === i ? "on" : ""} onClick={() => setT(i)}>
              {x.label}
            </button>
          ))}
        </div>
        <div className="collateral">
          <div className="collateral-bar" style={{ ["--w" as string]: `${(pct / 150) * 100}%` }}>
            <span>{(pct * 10).toLocaleString()} MEC</span>
          </div>
          <small>抵押 {pct}%{t === 2 && "，只要原本的三分之一"}</small>
        </div>
      </div>
      <Link to="/lend" className="world-foot">
        <span>去借款</span>
        <CircleArrow label="前往借款頁面" />
      </Link>
    </div>
  );
}

function PrivacyPanel() {
  return (
    <div className="world world-privacy">
      <h3>誰看得到什麼</h3>
      <div className="privacy-cols">
        <div>
          <span className="privacy-head"><Icon name="eye" size={16} />鏈上公開</span>
          <ul>
            <li>哪個簽發方蓋了章</li>
            <li>章的權重與日期</li>
            <li>你總共有幾枚章</li>
          </ul>
        </div>
        <div>
          <span className="privacy-head"><Icon name="lock" size={16} />只有你知道</span>
          <ul>
            <li>章的內容（繳租、交件…）</li>
            <li>是好紀錄還是違約</li>
            <li>你的分數</li>
          </ul>
        </div>
      </div>
      <p className="fine">章的內容以承諾值上鏈，明文用你的公鑰加密後才交給你。</p>
    </div>
  );
}

// ------------------------------------------------------------------ why it cannot be hidden

function WhyPanel() {
  const [hide, setHide] = useState(false);
  const chain = [
    { kind: "1", issuer: "房東", ok: true },
    { kind: "3", issuer: "平台", ok: true },
    { kind: "5", issuer: "借貸池", ok: false },
  ];
  return (
    <section className="why" id="why">
      <div className="why-copy">
        <h2>壞紀錄為什麼藏不住</h2>
        <p>
          每蓋一枚章，合約就把它串進你 ME ID 的「累加器」，像一條只能往後接的鎖鏈。
          產生證明時，必須用全部的章、依原本順序，重新算出和鏈上一模一樣的值。
        </p>
        <button type="button" className={hide ? "btn-quiet" : "btn-danger-soft"} onClick={() => setHide((h) => !h)}>
          {hide ? "把違約章放回去" : "試著藏起那筆違約"}
        </button>
      </div>
      <div className={`why-demo ${hide ? "is-broken" : ""}`} aria-live="polite">
        <div className="links">
          {chain.map((c, i) => (
            <div key={i} className={`link-node ${!c.ok ? "is-bad" : ""} ${hide && !c.ok ? "is-hidden" : ""}`}>
              <Stamp kind={c.kind} positive={c.ok} issuer={c.issuer} date="2026" index={i * 4 + 1} />
            </div>
          ))}
        </div>
        <div className="acc-row">
          <div className="acc">
            <span>重算的累加器</span>
            <code>{hide ? "0x2c41…9e07" : "0x8f1d…a3b6"}</code>
          </div>
          <div className="acc">
            <span>鏈上的累加器</span>
            <code>0x8f1d…a3b6</code>
          </div>
        </div>
        <p className="why-verdict">
          {hide ? (
            <><Mascot mood="worried" size={40} />對不上，證明產生不出來。</>
          ) : (
            <><Mascot mood="happy" size={40} />兩邊一致，證明才算數。</>
          )}
        </p>
      </div>
    </section>
  );
}
