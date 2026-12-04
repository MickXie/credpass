# 進度（PROGRESS）

> 每階段結束時更新。數字都來自實際執行的指令輸出。

## Phase 0：可行性驗證 — 大部分完成（2026-12-04）
- [x] monorepo 骨架（pnpm workspace）、`CLAUDE.md`、`.env.example`、`.github/workflows/ci.yml`
- [x] 測試網連線：chainId 400、區塊持續增長（D-001）
- [x] BN254 預編譯 0x06/0x07/0x08 可用 → Groth16 鏈上驗證（D-002）
- [x] EVM 版本：不支援 PUSH0/Cancun → `paris`（D-003）
- [x] Poseidon（poseidon-solidity vs circomlibjs）一致（D-004）
- [ ] 部署 Hello 合約到 chain 400、確認 MEC 小數位數 —— **需要有測試 MEC 的部署者私鑰**
- [ ] `meta-earth-js-sdk` 讀餘額 / `getNetworkStatus` / `getMeIdByAddress` —— 需要隊員真實 ME ID 帳號
- [ ] MetaMask chain 400 簽交易測試 —— 需要瀏覽器 + 有餘額帳號

## Phase 1：分數規格與合約 — 完成（2026-12-04）
- [x] `packages/score-spec`：SPEC.md + `score.ts` + `poseidon.ts`，11 個 vitest 測試通過
- [x] 合約：IdentityRegistry、IssuerRegistry、AttestationRegistry、CreditProofVerifier（+ MockBackend / AttestedBackend / Groth16Backend 介面）、CredLendPool
- [x] `forge test`：71 個測試全過（含 fuzz 256 runs、4 個 invariant）
- [x] `forge coverage`：5 個核心合約行覆蓋率皆 **100%**（`Groth16Backend` 0%，Phase 2 接上電路後補測）
- [x] PLAN 4.7 安全檢查清單逐項有測試（`docs/SECURITY.md`）
- [x] 本機 anvil 部署腳本 `script/Deploy.s.sol` 可跑（`PROOF_BACKEND=mock`）

## Phase 2：零知識電路 — 未開始
## Phase 3：後端 — 未開始
## Phase 4：前端 — 未開始
## Phase 5：ME 測試網部署（M1）— 未開始
## Phase 6：評測與加分（M2）— 未開始
## Phase 7：文件與展示 — 未開始
