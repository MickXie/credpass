# 零知識電路與 Trusted Setup（ZK）

> 所有數字來自實際執行的指令輸出（2026-12-04 / 05，本機：AMD Ryzen 9 9950X3D、31.1 GB RAM、Windows 11、Node 24）。

## 1. 電路 `packages/circuits/circuits/credit.circom`

| 項目 | 值 |
| --- | --- |
| circom | 2.2.3，`--O2` |
| N（每個 ME ID 最多紀錄數） | 32 |
| 約束數（non-linear） | **35,435**（linear 0） |
| wires | 35,308 |
| 公開輸入 | 6：`[meIdKey, acc, count, now, threshold, context]`（D-009） |
| 私密輸入 | 160：每筆 `kind, outcome, salt, weight, t` × 32 |

約束重點（對應 PLAN 5.2）：
1. `active[i] = i < count`，`count ≤ 32`（Num2Bits(6) + LessThan）。
2. `cc = Poseidon3(kind, outcome, salt)`、`leaf = Poseidon3(cc, weight, t)`。
3. `a[i+1] = a[i] + active[i]·(Poseidon2(a[i], leaf) − a[i])`，`a[32] === acc` → **必須提供全部紀錄、順序正確**。
4. `outcome ∈ {0,1}`、`weight ∈ {1,2,4}`、`t` 為 64-bit、active 時 `t ≤ now`、`threshold < 2^32`、`now < 2^64`。
5. 衰減 `decay = 2·[age<90d] + [age<180d] + [age<365d]`（= 4/2/1/0），inactive 槽位 age 設 0 且貢獻乘以 active。
6. `GreaterEqThan(64)(50 + pos, neg + threshold) === 1`。
7. `meIdKey²`、`context²` 進約束，避免被最佳化掉。

## 2. Trusted setup

| 項目 | 值 |
| --- | --- |
| Phase 1 | PSE Perpetual Powers of Tau `ppot_0080_16.ptau`（D-010，Hermez 原始連結 403） |
| ptau 來源 | `https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/ppot_0080_16.ptau` |
| Phase 2 | `snarkjs groth16 setup` + 1 次隊內 contribution（JS API，64 bytes 隨機 entropy，**未寫入任何 log**）+ `snarkjs zkey verify` 通過 |
| 指令 | `pnpm --filter @credpass/circuits run trusted-setup` |

產物雜湊（`packages/circuits/artifacts/hashes.json`）：

| 檔案 | bytes | sha256 |
| --- | --- | --- |
| ppot_0080_16.ptau | 75,590,802 | `ed3622a7c79b0b49aadd134ebbc5b77df8c8c59bccebdfd0d9bf2c1a51561cf9` |
| credit.r1cs | 14,019,300 | `86700ef170a2ad45e1916dbff121fcd1a485913206cc83f8497b91b65619ab69` |
| credit.wasm | 2,378,964 | `731d519fcd996c08c201e7def4819fb2f6231e9be0a02df2c591d3b84964b3a5` |
| credit_final.zkey | 22,869,919 | `6a8acc7af7ebe19ae8bd0f493437ab4a8b5b18dd8391cdcfc1f6c35deeedb2ab` |
| verification_key.json | 3,841 | `33e8e22439f8dabec31e0fb68ba5d660c37952d0ad8d741eb26717b740a45c99` |
| Groth16Verifier.sol | 8,997 | `3aeeeb092938342a95dc29e834f162cfc55ffc62e1aa8cdae344359062865041` |

- `credit_final.zkey` 與 `credit.wasm` **已 commit 在 `packages/circuits/artifacts/`**：部署的 `Groth16Verifier.sol` 只對應這把 zkey；重跑 setup 會產生不同的 zkey 與 verifier，必須一起重新部署。
- 註：第一次 setup 用 CLI `-e=` 傳 entropy 時有被印到本機 log，該 zkey 已作廢並以 JS API 重做（目前的 zkey 即重做後的版本）。
- 信任假設（PLAN 10.2）：只有 1 位隊內貢獻者；正式上線需公開多方儀式。

## 3. 測試結果

| 測試 | 結果 | 來源 |
| --- | --- | --- |
| G4 電路 vs JS 參考實作（隨機 1,000 組，筆數 0–32，含 90/180/365 天邊界） | **1000 / 1000** 一致（其中 191 組分數為負） | `packages/circuits/reports/g4.json` |
| G3 健全性負面測試（16 類 × 20 組） | **320 / 320** 被拒；每組未竄改的基準 320 / 320 被接受 | `packages/circuits/reports/g3.json` |
| 真證明鏈上驗證（`Groth16.t.sol`） | 4 / 4 通過：接受真證明、竄改任一公開輸入被拒、竄改 proof 被拒、鏈上狀態重放後 `verifyCredit` 通過且新增紀錄後失效 | `forge test --match-contract Groth16Test` |

G3 類別：omitOneRecordKeepCount、omitOneRecordLowerCount、omitNegativeRecord、swapTwoRecords、flipOutcome、changeWeight、changeTimestamp、changeSalt、changeKind、staleAccumulator、futureTimestamp、weightOutsideSet、outcomeNotBoolean、countAboveN、thresholdTooHigh、thresholdOutOfRange。

> G3 以 witness 產生器（wasm）判定拒絕；這檢查的是電路約束是否被滿足，不是只看前端檢查。

## 4. 效能（G6，部分）

| 項目 | 值 | 備註 |
| --- | --- | --- |
| 證明產生（Node，非瀏覽器） | 1,483 ms | `make-fixture.ts` 單次 |
| 證明產生（Node，e2e 腳本） | 中位數 733 ms（4 次） | `docs/E2E-LOCAL.md` |
| **證明產生（瀏覽器 Web Worker）** | **中位數 717.5 ms（10 次）** | 2026-12-05，Claude 桌面版內建 Chromium 156、32 邏輯核心的桌機；原始值 842, 750, 739, 735, 718, 713, 717, 713, 710, 709 ms（`localStorage["credpass:proofTimes"]`）；每次都經 `/lend` 真實流程並在鏈上驗證通過。**筆電數據尚未量測**（PLAN G6 門檻：筆電 < 10 秒） |
| `Groth16Verifier.verifyProof` gas | 222,177 | forge gas report，本機 EVM |
| `CreditProofVerifier.verifyCredit` gas | 241,404 | 含讀取 acc/count 與時間檢查 |
| 無效 proof（點不在曲線上） | 消耗轉發的全部 gas（本機測到約 10.2 億） | BN254 預編譯失敗時的 EVM 行為；只有送出無效證明的人付費，ME 區塊 gasLimit 為 2^32−1 |

測試網實際 gas 待 Phase 5（`docs/EVIDENCE.md`）。
