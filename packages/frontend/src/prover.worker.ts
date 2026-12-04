// Runs snarkjs Groth16 proving off the UI thread (PLAN 5.3 step 4).
import * as snarkjs from "snarkjs";

self.onmessage = async (e: MessageEvent<{ input: unknown }>) => {
  const started = performance.now();
  try {
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(e.data.input, "/zk/credit.wasm", "/zk/credit_final.zkey");
    const cd = JSON.parse("[" + (await snarkjs.groth16.exportSolidityCallData(proof, publicSignals)) + "]");
    const flat = [cd[0][0], cd[0][1], cd[1][0][0], cd[1][0][1], cd[1][1][0], cd[1][1][1], cd[2][0], cd[2][1]];
    self.postMessage({ ok: true, proof: flat, publicSignals, ms: performance.now() - started });
  } catch (err) {
    self.postMessage({ ok: false, error: String((err as Error)?.message ?? err), ms: performance.now() - started });
  }
};
