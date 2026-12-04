# 交接文件（HANDOFF）— 給下一個接手的 AI agent

> 最後更新：2026-12-04 深夜。Phase 0–1 完成，Phase 2 電路與 G3/G4 測試完成、**trusted setup 等 ptau 下載**，Phase 3 後端核心完成。
> **每個 agent 在 token / context 快用完前都要更新這份文件並 commit。**

## 0. 先讀這些
1. `CLAUDE.md`（工作規則、環境）
2. `docs/PLAN.md`（完整規格，章節編號以此為準）
3. `docs/PROGRESS.md`、`docs/DECISIONS.md`（已做的事與理由，D-001 ~ D-011）

## 1. 環境（Windows 11，PowerShell 5.1）
```powershell
$env:Path += ";$env:USERPROFILE\.local\bin;C:\Program Files\Git\cmd"
```
- 已安裝：Node 24、pnpm 9.15.9、git 2.56、forge/anvil/cast 1.10.1、circom 2.2.3、snarkjs 0.7.5、Python 3.12。沒有 Docker（要先問使用者）。
- Foundry 函式庫在 repo 根目錄 `lib/`（submodule）；poseidon-solidity 由 pnpm 裝在 `packages/contracts/node_modules`。
- PowerShell 陷阱：單字母函式名（`H`）會撞內建 alias；forge/snarkjs 寫 stderr 會被標成 NativeCommandError，看實際輸出判斷。
- `pnpm setup` 是 pnpm 內建指令，所以電路的 setup 腳本叫 `pnpm --filter @credpass/circuits run trusted-setup`。

## 2. 目前狀態（全部可重跑）
| 套件 | 指令 | 結果 |
| --- | --- | --- |
| score-spec | `pnpm --filter @credpass/score-spec test` | 11 pass |
| contracts | `cd packages/contracts; forge test` | 71 pass（**`Groth16.t.sol` 4 個測試在 fixture 產生前會失敗**，見下） |
| circuits | `pnpm --filter @credpass/circuits test` | G4 1000/1000、G3 320/320（約 3.5 分鐘） |
| backend | `pnpm --filter @credpass/backend test` | 11 pass |

## 3. 立即要做的（依序）
1. **完成 ptau 下載**：`packages/circuits/ptau/ppot_0080_16.ptau` 應為 75,590,802 bytes。若不足，續傳：
   ```powershell
   curl.exe -L -C - --retry 5 -o packages/circuits/ptau/ppot_0080_16.ptau https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/ppot_0080_16.ptau
   ```
2. `pnpm --filter @credpass/circuits run trusted-setup` → 產生 `build/credit_final.zkey`、`artifacts/verification_key.json`、`artifacts/hashes.json`、`packages/contracts/src/generated/Groth16Verifier.sol`。
3. `pnpm --filter @credpass/circuits fixture` → `packages/contracts/test/fixtures/groth16_proof.json`（真證明）。
4. `cd packages/contracts; forge test` → `Groth16.t.sol` 應全過；`forge coverage` 補上 Groth16Backend。
5. 寫 `docs/ZK.md`：約束數 35,435（`--O2`，wires 35,308）、ptau 來源（D-010）、`artifacts/hashes.json` 的 sha256、G3/G4 結果（`packages/circuits/reports/*.json`）、證明時間（fixture 的 `proveMs`，Node，非瀏覽器）。
6. **決定 zkey 怎麼散佈**：部署的 verifier 必須對應前端用的 zkey。建議 commit `credit_final.zkey`（看大小，若 > 50MB 改用 Git LFS 或 release asset），否則評審重跑 setup 會得到不同 verifier。
7. 更新 PROGRESS（Phase 2 完成），commit。

## 4. 之後的 Phase
- **Phase 3 剩下**：Indexer（事件索引；目前未做，可用 viem `getLogs` + JSON 檔，避免 SQLite native build）、Vault 取件改成錢包簽章驗證（目前 inbox 只回密文、無驗證）、Dockerfile / docker-compose。合約 ↔ 後端 EIP-712 整合測試已完成（`packages/backend/test/bind.integration.test.ts`，自動起 anvil）。
- 部署到測試網前：forge 警告 metadata 含本機絕對路徑；考慮在 `foundry.toml` 設 `cbor_metadata = false` 或 `bytecode_hash = "none"` 後再部署 / 驗證合約。
- **Phase 4 前端**：Vite + React + viem；`/me` `/issuer` `/lend`；Web Worker 跑 `snarkjs.groth16.fullProve`（可重用 `packages/circuits/src/input.ts` 的 `buildInput`）；持有者紀錄存 IndexedDB；借貸池紀錄的明文可從 `PoolAttested` 事件重建（D-007）。
- **Phase 5**：需要有測試 MEC 的私鑰；`forge script script/Deploy.s.sol --rpc-url $ME_RPC_URL --broadcast --legacy`（gasPrice 7 wei，可能要 `--legacy`；先試）；`PROOF_BACKEND=groth16`。

## 5. 需要使用者 / 隊員提供（沒有就跳過，不要捏造）
- **ME ID SDK 來源**（npm 版已下架，D-011）— 最大阻塞。
- 有測試 MEC 的部署者私鑰（放 `.env`，絕不 commit）。
- 隊員真實 ME ID 帳號。
- 是否安裝 Docker Desktop；GitHub repo（推上去才有 CI）。

## 6. 已知注意事項
- `deployments/local.json` 是本機產物，不 commit。
- 借貸池 salt 公開（D-007）是刻意取捨。
- 期限：BEACON 2026-12-06、HARBOR 2026-12-21。使用者表示會由多個 agent 持續接手直到完成。
