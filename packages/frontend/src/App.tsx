import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import type { Hex } from "viem";
import { ABI, DEMO_ACCOUNTS, demoWallet, injectedWallet, loadEnv, read, short, type Env, type Wallet } from "./lib";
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

export default function App() {
  const [env, setEnv] = useState<Env | null>(null);
  const [err, setErr] = useState("");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [meIdKey, setMeIdKey] = useState(0n);
  const [tick, setTick] = useState(0);
  const [logs, setLogs] = useState<TxLog[]>([]);
  const [sel, setSel] = useState("");

  useEffect(() => {
    loadEnv().then(setEnv, (e) => setErr(`無法載入部署資訊：${e.message}`));
  }, []);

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
  const log = useCallback((l: TxLog) => setLogs((xs) => [l, ...xs].slice(0, 30)), []);

  // Clear the previous account's key on switch so nothing acts on a stale meIdKey while the lookup is in flight.
  useEffect(() => setMeIdKey(0n), [wallet]);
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

  if (err) return <div className="page"><div className="card error">{err}</div></div>;
  if (!env) return <div className="page"><div className="card">載入中…</div></div>;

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
        <NavLink to="/" className="brand">CredPass <span>信用護照</span></NavLink>
        <nav>
          <NavLink to="/me">持有者</NavLink>
          <NavLink to="/issuer">簽發方</NavLink>
          <NavLink to="/lend">借貸</NavLink>
        </nav>
        <div className="acct">
          <span className="chain">{env.chain.name}</span>
          <select aria-label="選擇帳號" onChange={(e) => choose(e.target.value)} value={sel}>
            <option value="">選擇帳號…</option>
            {isLocal && DEMO_ACCOUNTS.map((a, i) => <option key={a.label} value={i}>{a.label}</option>)}
            <option value="metamask">MetaMask</option>
          </select>
          {wallet && (
            <span className="addr" title={wallet.address}>
              {short(wallet.address)} · {meIdKey ? <b className="ok">已綁定 ME ID</b> : <b className="warn">未綁定</b>}
            </span>
          )}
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
    </Ctx.Provider>
  );
}

function TxPanel({ logs }: { logs: TxLog[] }) {
  if (!logs.length) return null;
  return (
    <section className="card txlog">
      <h3>鏈上動作紀錄</h3>
      <ul>
        {logs.map((l, i) => (
          <li key={i} className={l.ok ? "ok" : "bad"}>
            <span>{l.ok ? "✔" : "✘"} {l.label}</span>
            {l.hash && <code title={l.hash}>{short(l.hash)}</code>}
            {l.detail && <small>{l.detail}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RequireWallet({ children }: { children: ReactNode }) {
  const { wallet } = useApp();
  if (!wallet) return <div className="card hint">請先在右上角選擇帳號。</div>;
  return <>{children}</>;
}
