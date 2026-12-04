# 交接文件（HANDOFF）— 給下一個接手的 AI agent

> 最後更新：2026-12-05。Phase 0–2 完成；Phase 3 後端核心完成；Phase 4 前端三頁完成並在瀏覽器走完整流程（證明中位數 717.5 ms）。下一步：Playwright、Phase 3 收尾、Phase 6/7。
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
| contracts | `cd packages/contracts; forge test` | 75 pass（含真 Groth16 證明 4 個） |
| circuits | `pnpm --filter @credpass/circuits test` | G4 1000/1000、G3 320/320（約 3.5 分鐘） |
| backend | `pnpm --filter @credpass/backend test` | 12 pass（含 anvil 上的 bind 整合測試） |

## 3. Phase 2 已完成（2026-12-05）
- zkey / wasm / vkey 已 commit 在 `packages/circuits/artifacts/`，verifier 在 `packages/contracts/src/generated/Groth16Verifier.sol`，細節見 `docs/ZK.md`。
- **不要隨便重跑 `trusted-setup`**：會產生新的 zkey 與 verifier，已部署的合約就對不上。若真的要重跑，ptau 需先放到 `packages/circuits/ptau/`（gitignored，75,590,802 bytes，下載很慢，用 `curl.exe -L -C -` 續傳）。
- 新的 fixture：`pnpm --filter @credpass/circuits fixture`（用 artifacts 之前的 build/ 路徑；若 build/ 不存在先 `pnpm --filter @credpass/circuits compile` 並把 `paths.ts` 的 `zkeyFinal` 改指 `artifacts/credit_final.zkey`）。

## 3.0 端對端腳本（已完成）
- `scripts/e2e.ts`：`pnpm --filter @credpass/scripts e2e:local`（自動起 anvil、部署、跑完整 9.3 流程，寫 `docs/E2E-LOCAL.md`）。
- **Phase 5 直接用同一支**：`.env` 填好金鑰（見 `.env.example`，含 `HOLDER2_ALT_PRIVATE_KEY`）後 `pnpm --filter @credpass/scripts e2e:testnet` → 寫 `deployments/me-testnet.json` 與 `docs/EVIDENCE.md`。測試網會由 deployer 自動轉 MEC 給示範帳號；違約那步會真的等 5 分鐘。尚未在測試網跑過，可能需要調整 gas（forge 已加 `--legacy --slow`；viem 端若 `eth_maxPriorityFeePerGas` 不支援，要在 `writeContract` 加 `type: "legacy"`）。

## 3.0.1 前端（已完成，2026-12-05）
- 啟動：在 Claude 桌面版用 `preview_start` 的 `credpass-stack` 再 `credpass-frontend`（設定在 `C:\Users\mickx\Desktop\.claude\launch.json`，那份才是 session 實際讀的；repo 內 `.claude/launch.json` 是給以 repo 為工作目錄時用）。
  手動：`pnpm --filter @credpass/scripts dev:stack`，另開 `pnpm --filter @credpass/frontend dev` → http://localhost:5174
- `dev-stack` 每次重啟都是全新 anvil 鏈；瀏覽器 localStorage 裡的持有者私鑰（ECDH）會留著，但後端 `vault` 的 pubkey 是記憶體/JSON，重啟後需重新綁定。
- 右上角選 demo 帳號（anvil 金鑰，存在 sessionStorage）；選單順序：管理員、房東、學會、接案平台、小明、阿華、阿華的新錢包（後端 mock 把新錢包對應到阿華的 DID）。
- 快轉時間測違約：`cast rpc --rpc-url http://127.0.0.1:8545 evm_increaseTime 301; cast rpc --rpc-url http://127.0.0.1:8545 evm_mine`
- 已知：Windows 上 Vite 檔案監看偶爾漏掉變更 → 重啟 `credpass-frontend`。

## 3.1 立即要做的（依序）
1. Phase 4 收尾：Playwright E2E（可參考瀏覽器內的自動點擊流程：選帳號 → 綁定 → 申請 → 核准 → 簽發 → 證明借款 → 還款 → 違約 → 新錢包）。
2. Phase 3 剩餘：Indexer、Vault 取件簽章、Dockerfile（見下）。
3. Phase 6：Sybil 模擬（§9.4）、`EVALUATION.md`、更正流程與停權/沒收 UI、Demo Day QR 頁。
4. Phase 7：作品說明書、`DEMO.md`、README。
5. Phase 5（有測試 MEC 私鑰才能做）：`e2e:testnet`。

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
