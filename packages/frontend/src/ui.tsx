// Shared visual pieces: visa stamps, the passport mascot, the opening passport, icons, score dial.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { KIND_LABEL } from "./records";

// ------------------------------------------------------------------ icons (1.6px stroke, 20px box)

const paths: Record<string, ReactNode> = {
  arrow: <path d="M5 10h10M11 6l4 4-4 4" />,
  up: <path d="M10 15V5M6 9l4-4 4 4" />,
  check: <path d="M5 10.5l3.2 3L15 6.5" />,
  x: <path d="M6 6l8 8M14 6l-8 8" />,
  sun: (
    <>
      <circle cx="10" cy="10" r="3.2" />
      <path d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M4.7 15.3L6 14M14 6l1.3-1.3" />
    </>
  ),
  moon: <path d="M15.5 12.4A6 6 0 017.6 4.5a6 6 0 107.9 7.9z" />,
  copy: (
    <>
      <rect x="7" y="7" width="9" height="9" rx="2" />
      <path d="M13 7V5.5A1.5 1.5 0 0011.5 4h-6A1.5 1.5 0 004 5.5v6A1.5 1.5 0 005.5 13H7" />
    </>
  ),
  passport: (
    <>
      <rect x="4.5" y="2.5" width="11" height="15" rx="1.8" />
      <circle cx="10" cy="9" r="2.6" />
      <path d="M7.5 14h5" />
    </>
  ),
  stamp: (
    <>
      <path d="M8 3.5h4l-.6 5.5h-2.8z" />
      <path d="M4 12a2 2 0 012-2h8a2 2 0 012 2v1.5H4z" />
      <path d="M4.5 16.5h11" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="8" cy="6" rx="4.5" ry="2" />
      <path d="M3.5 6v3c0 1.1 2 2 4.5 2s4.5-.9 4.5-2V6" />
      <path d="M7.5 13.6c.2 1 2.2 1.9 4.5 1.9 2.5 0 4.5-.9 4.5-2v-3c0-1-1.7-1.8-4-2" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="9" width="11" height="8" rx="2" />
      <path d="M7 9V6.5a3 3 0 016 0V9" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 10s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5z" />
      <circle cx="10" cy="10" r="2.2" />
    </>
  ),
  shield: <path d="M10 2.8l6 2.4v4.4c0 3.7-2.6 6.4-6 7.6-3.4-1.2-6-3.9-6-7.6V5.2z" />,
};

export function Icon({ name, size = 20 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

/** Round icon button used at the foot of feature panels. */
export function CircleArrow({ label }: { label: string }) {
  return (
    <span className="circle-arrow" aria-label={label} role="img">
      <Icon name="arrow" size={18} />
    </span>
  );
}

// ------------------------------------------------------------------ visa stamps

const KIND_INK: Record<string, string> = {
  "1": "var(--ink-violet)",
  "2": "var(--ink-teal)",
  "3": "var(--ink-navy)",
  "4": "var(--ink-green)",
  "5": "var(--ink-red)",
  "6": "var(--ink-gold)",
  "100": "var(--muted)",
};
const ROUND = new Set(["1", "2", "6"]);

export interface StampProps {
  kind?: string; // undefined = plaintext not available
  positive?: boolean;
  issuer: string;
  date: string;
  weight?: string;
  index: number;
  fresh?: boolean;
}

/** One visa stamp. Ink colour encodes the record type; red is reserved for negative records. */
export function Stamp({ kind, positive = true, issuer, date, weight, index, fresh }: StampProps) {
  const tilt = ((index * 37) % 15) - 7;
  const unknown = kind === undefined;
  const ink = unknown ? "var(--muted)" : positive ? KIND_INK[kind] ?? "var(--ink-navy)" : "var(--ink-red)";
  const shape = unknown || !ROUND.has(kind) ? "rect" : "round";
  return (
    <figure
      className={`stamp stamp-${shape}${unknown ? " stamp-unknown" : ""}${fresh ? " stamp-fresh" : ""}`}
      style={{ ["--ink" as string]: ink, ["--tilt" as string]: `${tilt}deg` }}
    >
      <span className="stamp-issuer">{issuer}</span>
      <strong className="stamp-label">{unknown ? "未取得明文" : positive || kind === "5" ? KIND_LABEL[kind] ?? `類型 ${kind}` : `${KIND_LABEL[kind] ?? "紀錄"}・違約`}</strong>
      <span className="stamp-meta">
        {date}
        {weight && <> ×{weight}</>}
      </span>
      {!unknown && !positive && <span className="stamp-void" aria-hidden="true" />}
    </figure>
  );
}

// ------------------------------------------------------------------ mascot

/** "小照": a hand-drawn passport booklet with a face. `mood` changes the expression. */
export function Mascot({ mood = "happy", size = 120 }: { mood?: "happy" | "wink" | "worried"; size?: number }) {
  return (
    <svg className="mascot" width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <g style={{ stroke: "#10203d" }} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 22c-1-3 1-6 5-6.4l48-3.5c4-.3 7 2 7.3 6l4 72c.2 4-2.4 7-6.4 7.3l-48 3.4c-4 .3-7-2.4-7.3-6.4z" style={{ fill: "#142b52" }} />
        <path d="M38 24l44-3" style={{ stroke: "#d0a849" }} strokeWidth="2" />
        <path d="M41 92l44-3" style={{ stroke: "#d0a849" }} strokeWidth="2" />
        <circle cx="61" cy="41" r="8" fill="none" style={{ stroke: "#d0a849" }} strokeWidth="2.2" />
        <path d="M57 41h8M61 37v8" style={{ stroke: "#d0a849" }} strokeWidth="1.6" />
        {mood === "wink" ? (
          <>
            <path d="M47 62c2-2 5-2 7 0" fill="none" stroke="#fff" />
            <circle cx="73" cy="61" r="3.4" fill="#fff" stroke="none" />
          </>
        ) : (
          <>
            <circle cx="50" cy="61" r="3.4" fill="#fff" stroke="none" />
            <circle cx="73" cy="60" r="3.4" fill="#fff" stroke="none" />
          </>
        )}
        {mood === "worried" ? (
          <path d="M53 77c4-3 11-3 15 0" fill="none" stroke="#fff" />
        ) : (
          <path d="M52 72c4 5 12 5 16-.5" fill="none" stroke="#fff" />
        )}
        <circle cx="44" cy="69" r="3" fill="#F49A9A" stroke="none" opacity=".75" />
        <circle cx="79" cy="68" r="3" fill="#F49A9A" stroke="none" opacity=".75" />
        <path d="M94 70c6-2 10 1 11 6" fill="none" />
        <path d="M100 74l8 10-6 5-8-10z" style={{ fill: "#d0a849" }} />
        <path d="M99 89h12" strokeWidth="4" style={{ stroke: "#5a3fa0" }} />
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------ passport that opens (home hero)

/** The one orchestrated moment: the cover swings open, three stamps land, the proof seal drops. */
export function OpeningPassport() {
  return (
    <div className="booklet" aria-label="一本信用護照：封面打開後依序蓋上三枚簽證章，最後蓋上「分數 ≥ 80 已驗證」封印">
      <div className="booklet-page">
        <div className="booklet-head">
          <span>簽證</span>
          <span className="mrz-mini">VISAS</span>
        </div>
        <div className="booklet-stamps">
          <Stamp kind="1" issuer="海大租屋房東" date="2026/10/01" weight="2" index={1} />
          <Stamp kind="2" issuer="資工系學會" date="2026/11/12" weight="1" index={5} />
          <Stamp kind="3" issuer="接案平台" date="2026/11/30" weight="4" index={9} />
        </div>
        <div className="seal">
          <Icon name="check" size={18} />
          <span>
            分數 ≥ 80
            <small>已驗證，細節保密</small>
          </span>
        </div>
      </div>
      <div className="booklet-cover">
        <div className="cover-front">
          <svg className="crest" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="32" cy="32" r="15" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path d="M32 10v44M10 32h44M17 17l30 30M47 17L17 47" stroke="currentColor" strokeWidth="1" opacity=".55" />
          </svg>
          <strong>信用護照</strong>
          <span>CREDIT PASSPORT</span>
        </div>
        <div className="cover-back">
          <Mascot mood="wink" size={110} />
          <span>持有者：小明</span>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ score dial

/** Ring gauge for the holder score, with ticks at the 60 and 80 thresholds. */
export function ScoreDial({ score }: { score: number }) {
  const max = 120;
  const r = 52;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(score, max)) / max;
  const tick = (v: number) => {
    const a = (v / max) * 2 * Math.PI - Math.PI / 2;
    return { x1: 60 + Math.cos(a) * 44, y1: 60 + Math.sin(a) * 44, x2: 60 + Math.cos(a) * 62, y2: 60 + Math.sin(a) * 62 };
  };
  const tone = score >= 80 ? "var(--ink-teal)" : score >= 60 ? "var(--gold)" : "var(--ink-red)";
  return (
    <svg className="dial" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r={r} fill="none" style={{ stroke: "var(--dial-track)" }} strokeWidth="9" />
      <circle
        className="dial-value"
        cx="60"
        cy="60"
        r={r}
        fill="none"
        style={{ stroke: tone }}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${c * frac} ${c}`}
        transform="rotate(-90 60 60)"
      />
      {[60, 80].map((v) => (
        <line key={v} {...tick(v)} style={{ stroke: "var(--muted)" }} strokeWidth="1.5" />
      ))}
    </svg>
  );
}

// ------------------------------------------------------------------ helpers

/** True once the element has been on screen (used to start a mini demo when it is seen). */
export function useSeen<T extends Element>(): [RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.35 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}

/** Numbered steps for a real sequence (binding, applying, proving). */
export function Steps({ items, current }: { items: string[]; current: number }) {
  return (
    <ol className="steps">
      {items.map((t, i) => (
        <li key={t} className={i < current ? "done" : i === current ? "now" : ""}>
          <span className="step-dot">{i < current ? <Icon name="check" size={14} /> : i + 1}</span>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );
}

export function CopyButton({ text, label = "複製" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="chip-btn"
      onClick={() => navigator.clipboard.writeText(text).then(() => {
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      })}
    >
      <Icon name={done ? "check" : "copy"} size={16} />
      {done ? "已複製" : label}
    </button>
  );
}
