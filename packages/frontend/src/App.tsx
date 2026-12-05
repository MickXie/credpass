import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import type { Hex } from "viem";
import { ABI, DEMO_ACCOUNTS, demoWallet, injectedWallet, loadEnv, read, short, type Env, type Wallet } from "./lib";
import { Icon, Mascot } from "./ui";
import Home from "./pages/Home";
import Me from "./pages/Me";
import Issuer from "./pages/Issuer";
import Lend from "./pages/Lend";

interface TxLog {
  label: string;
  hash?: Hex;
  ok: boolean;
  detail?: string;
}

interface AppState {
  env: Env;
  wallet: Wallet | null;
  meIdKey: bigint; // 0n = not bound
  refresh: () => void;
  tick: number;
  log: (l: TxLog) => void;
}

const Ctx = createContext<AppState | null>(null);
export const useApp = () => useContext(Ctx)!;

/** Demo accounts grouped by role, so the picker reads like a cast list. Labels stay the same (tests use them). */
const ROLE_GROUPS: { title: string; idx: number[] }[] = [
  { title: "持有者", idx: [4, 5, 6] },
  { title: "簽發方", idx: [1, 2, 3] },
  { title: "管理員", idx: [0] },
];

function useTheme(): ["light" | "dark", () => void] {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("credpass:theme");
    if (saved === "light" || saved === "dark") return saved;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("credpass:theme", theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

export default function App() {
  const [env, setEnv] = useState<Env | null>(null);
  const [err, setErr] = useState("");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [meIdKey, setMeIdKey] = useState(0n);
  const [tick, setTick] = useState(0);
  const [logs, setLogs] = useState<TxLog[]>([]);
  const [toasts, setToasts] = useState<(TxLog & { id: number })[]>([]);
  const [sel, setSel] = useState("");
  const [theme, toggleTheme] = useTheme();
  const toastId = useRef(0);
  const { pathname } = useLocation();

  useEffect(() => {
    loadEnv().then(setEnv, (e) => setErr(`無法載入部署資訊：${e.message}`));
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0 }); // braces: newer Chromium returns a Promise here, which React would call as cleanup
  }, [pathname]);

  // Restore the demo account picked earlier in this tab (local chain only).
  useEffect(() => {
    if (!env || env.chain.id !== 31337) return;
    const v = sessionStorage.getItem("credpass.account") ?? "";
    const a = DEMO_ACCOUNTS[Number(v)];
    if (v !== "" && a) {
      setSel(v);
      setWallet(demoWallet(env, a.label, a.key as Hex));
    }
  }, [env]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const log = useCallback((l: TxLog) => {
    setLogs((xs) => [l, ...xs].slice(0, 30));
    const id = ++toastId.current;
    setToasts((xs) => [...xs.slice(-2), { ...l, id }]);
    setTimeout(() => setToasts((xs) => xs.filter((t) => t.id !== id)), l.ok ? 4000 : 7000);
  }, []);

  // Clear the previous account's key on switch so nothing acts on a stale meIdKey while the lookup is in flight.
  useEffect(() => {
    setMeIdKey(0n);
  }, [wallet]);
  useEffect(() => {
    if (!env || !wallet) return;
    let stale = false;
    read<bigint>(env, env.dep.IdentityRegistry, ABI.IdentityRegistry, "meIdKeyOf", [wallet.address]).then((k) => {
      if (!stale) setMeIdKey(k);
    });
    return () => {
      stale = true;
    };
  }, [env, wallet, tick]);

  if (err)
    return (
      <div className="page">
        <div className="notice notice-error">
          <Mascot mood="worried" size={72} />
          <div>
            <strong>連不上部署資訊</strong>
            <p>{err}。本機示範請先執行 <code>pnpm --filter @credpass/scripts dev:stack</code>，再重新整理這一頁。</p>
          </div>
        </div>
      </div>
    );
  if (!env) return <div className="page"><div className="loading">正在打開護照…</div></div>;

  const isLocal = env.chain.id === 31337;
  const choose = async (v: string) => {
    setSel(v);
    if (v !== "metamask") sessionStorage.setItem("credpass.account", v);
    if (v === "") return setWallet(null);
    if (v === "metamask") {
      try {
        setWallet(await injectedWallet(env));
      } catch (e) {
        log({ label: "連接錢包失敗", ok: false, detail: (e as Error).message });
      }
      return;
    }
    const a = DEMO_ACCOUNTS[Number(v)];
    setWallet(demoWallet(env, a.label, a.key as Hex));
  };

  return (
    <Ctx.Provider value={{ env, wallet, meIdKey, refresh, tick, log }}>
      <header className="top">
        <NavLink to="/" className="brand" aria-label="CredPass 首頁">
          <span className="brand-mark"><Icon name="passport" size={18} /></span>
          <span>CredPass</span>
          <span className="brand-sub">信用護照</span>
        </NavLink>
        <nav aria-label="主要頁面">
          <NavLink to="/me"><Icon name="passport" size={17} />我的護照</NavLink>
          <NavLink to="/issuer"><Icon name="stamp" size={17} />簽發方</NavLink>
          <NavLink to="/lend"><Icon name="coins" size={17} />借款</NavLink>
        </nav>
        <div className="acct">
          <span className={`chain ${isLocal ? "chain-local" : ""}`} title={`chain ${env.chain.id}`}>{env.chain.name}</span>
          <div className="who">
            <span className={`who-dot ${!wallet ? "" : meIdKey ? "is-bound" : "is-unbound"}`} aria-hidden="true" />
            <select aria-label="選擇帳號" onChange={(e) => choose(e.target.value)} value={sel}>
              <option value="">選擇身分…</option>
              {isLocal &&
                ROLE_GROUPS.map((g) => (
                  <optgroup key={g.title} label={g.title}>
                    {g.idx.map((i) => <option key={i} value={i}>{DEMO_ACCOUNTS[i].label}</option>)}
                  </optgroup>
                ))}
              <option value="metamask">MetaMask</option>
            </select>
          </div>
          {wallet && (
            <span className="addr" title={wallet.address}>
              <code>{short(wallet.address)}</code>
              {meIdKey ? <b className="ok">已綁定 ME ID</b> : <b className="warn">未綁定</b>}
            </span>
          )}
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={theme === "dark" ? "切換成淺色" : "切換成深色"}>
            <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
          </button>
        </div>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/me" element={<Me />} />
          <Route path="/issuer" element={<Issuer />} />
          <Route path="/lend" element={<Lend />} />
        </Routes>
        <TxPanel logs={logs} />
      </main>
      <footer className="foot">
        <span>CredPass 是 ME Network 黑客松作品。紀錄綁在 ME ID 上，分數只在你的瀏覽器裡計算。</span>
      </footer>
      <Toasts items={toasts} />
      <BackToTop />
    </Ctx.Provider>
  );
}

function TxPanel({ logs }: { logs: TxLog[] }) {
  if (!logs.length) return null;
  return (
    <section className="panel txlog">
      <h3>鏈上動作紀錄</h3>
      <ul>
        {logs.map((l, i) => (
          <li key={i} className={l.ok ? "ok" : "bad"}>
            <span className="tx-mark" aria-hidden="true"><Icon name={l.ok ? "check" : "x"} size={14} /></span>
            <span className="tx-text">{l.label}</span>
            {l.hash && <code title={l.hash}>{short(l.hash)}</code>}
            {l.detail && <small>{l.detail}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Toasts({ items }: { items: (TxLog & { id: number })[] }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.ok ? "toast-ok" : "toast-bad"}`}>
          <span className="toast-icon"><Icon name={t.ok ? "check" : "x"} size={16} /></span>
          <div>
            <strong>{t.label}</strong>
            {t.detail && <p>{t.detail}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 600);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <button
      type="button"
      className={`to-top ${show ? "is-shown" : ""}`}
      onClick={() => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
      aria-label="回到頂端"
      tabIndex={show ? 0 : -1}
    >
      <Icon name="up" size={18} />
    </button>
  );
}

export function RequireWallet({ children }: { children: ReactNode }) {
  const { wallet } = useApp();
  if (!wallet)
    return (
      <div className="notice">
        <Mascot mood="wink" size={84} />
        <div>
          <strong>先選一個身分</strong>
          <p>在右上角選一個示範帳號。持有者看自己的護照，簽發方幫人蓋章，管理員審核簽發方。</p>
        </div>
      </div>
    );
  return <>{children}</>;
}
