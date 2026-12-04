import { buildInput } from "@credpass/circuits/input";
import type { AttestationPlain } from "@credpass/score-spec";

export interface ProofResult {
  proof: bigint[];
  ms: number;
}

/** Generate a credit proof in a Web Worker. Rejects with a Chinese reason if constraints fail. */
export async function proveInWorker(
  records: AttestationPlain[],
  o: { meIdKey: bigint; now: bigint; threshold: bigint; context: bigint },
): Promise<ProofResult> {
  const input = await buildInput(records, o);
  const worker = new Worker(new URL("./prover.worker.ts", import.meta.url), { type: "module" });
  try {
    const res = await new Promise<{ ok: boolean; proof?: string[]; error?: string; ms: number }>((resolve) => {
      worker.onmessage = (e) => resolve(e.data);
      worker.onerror = (e) => resolve({ ok: false, error: e.message, ms: 0 });
      worker.postMessage({ input });
    });
    if (!res.ok) {
      const why = res.error?.includes("Assert Failed") || res.error?.includes("Error in template")
        ? "分數未達門檻，或紀錄與鏈上累加器不一致"
        : res.error;
      throw new Error(`無法產生證明：${why}`);
    }
    return { proof: res.proof!.map((x) => BigInt(x)), ms: res.ms };
  } finally {
    worker.terminate();
  }
}
