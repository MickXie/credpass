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

## Phase 2：零知識電路 — 完成（2026-12-05）
- [x] `credit.circom`（N=32）：35,435 條約束（`--O2`）、166 個輸入（6 公開 + 160 私密）
- [x] G4：電路 vs JS 參考實作 **1000 / 1000** 一致（`packages/circuits/reports/g4.json`，其中 191 組分數為負）
- [x] G3：16 類竄改 × 20 組 = **320 / 320** 被拒，且每組未竄改的基準皆被接受（`reports/g3.json`）
- [x] Trusted setup（PSE ppot 2^16 + 1 次隊內 contribution，`zkey verify` 通過）→ `Groth16Verifier.sol`
- [x] 真證明 fixture + `Groth16.t.sol` 鏈上驗證 4/4；`forge test` 共 75 pass；核心合約與 Groth16Backend 行覆蓋率 100%
- [x] `docs/ZK.md`（約束數、雜湊、G3/G4、gas：verifyProof 222,177）

## Phase 3：後端 — 進行中
- [x] Registrar（錢包簽訊息驗證 → ME ID 查詢 → EIP-712 Bind 簽章）、Issuer helper、Vault（只存密文）、RPC Proxy（白名單），11 個測試通過
- [x] ME ID 真實查詢：`RestMeIdProvider`（`MEID_PROVIDER=rest`）直接查節點 REST API（D-015）。後端 21 pass + 2 個即時測試對測試網通過；Registrar 查詢失敗時回 502
- [ ] 用隊員真實 ME ID（已綁 ETH 子帳號）走一次正向綁定
- [ ] Indexer、Vault 取件簽章驗證、合約↔後端 EIP-712 整合測試、Docker
## Phase 4：前端 — 進行中
- [x] **本機端對端腳本（真證明）**：`pnpm --filter @credpass/scripts e2e:local` → 39/39 步驟符合預期（`docs/E2E-LOCAL.md`）
  - Alice：4 筆正面紀錄（持有者端分數 86）→ 證明 ≥80 → 抵押 5 借 10（不證明需 15）→ 還款 → 分數 102 → 再借
  - 重放已用過的 context → `BadContext`
  - Bob：分數 70 → 證明 ≥60 → 100% 抵押借款 → 違約 → 分數 22 → 電路無法產生 ≥60 證明
  - Bob 新錢包綁到同一 ME ID，繼承 4 筆紀錄；拿違約前的「乾淨」歷史做證明 → 鏈上 `InvalidProof`
  - Node 產生證明 4 次中位數 733 ms
- [x] `packages/frontend`（Vite + React + viem）：`/me` `/issuer` `/lend` 三頁、Web Worker 證明、ECDH/AES-GCM 加密收件匣（2026-12-05）
  - 本機一鍵：`credpass-stack`（anvil + Groth16 部署 + 後端 :8787）+ `credpass-frontend`（:5174）
  - 已在瀏覽器實際點完：小明綁定 → 房東 / 學會綁定並申請 → 管理員核准（等級 3 / 2）→ 簽發 3 筆並加密投遞 → 持有者端解密、分數 90
    → 出示證明以 50% 抵押借款 → 還款（借貸池寫入正面紀錄）× 10 輪 → 阿華無證明 150% 借款 → 快轉逾期 → 標記違約
    → 阿華新錢包綁同一 ME ID，看到違約負面紀錄、分數 2
  - **瀏覽器證明時間 10 次中位數 717.5 ms**（32 核桌機；見 `docs/ZK.md` §4；筆電待量）
  - `vite build` 成功（主 bundle 1.1 MB，有 chunk 大小警告，未處理）
- [x] Playwright E2E（2026-12-05）：`pnpm --filter @credpass/frontend e2e`，1 passed（7.7 秒）。自己起 anvil :8546 + 後端 :8788 + vite :5175，從瀏覽器 UI 走完綁定 → 申請 → 核准（等級 2 / 3）→ 簽發 4 筆 → 小明分數 ≥ 80、證明借款（抵押 0.5 MEC）→ 還款 → 阿華 150% 借款 → `evm_increaseTime 301` → 標記違約 → 阿華新錢包綁同一 ME ID，看到 1 正 1 負、分數 18、`/lend` 沒有證明選項。`CAPTURE=1` 產生 7 張截圖到 `docs/figures/screens/`
  - 順手修正：切換帳號時 `meIdKey` 會短暫沿用前一個帳號的值（`App.tsx`）
- [x] 前端視覺改版「簽證頁」（2026-12-05，第 2 位 agent；參考 slapmac.com 的細節密度，但用護照 / 簽證章自己的風格）
  - 設計系統寫在 `packages/frontend/src/styles.css` 開頭的 token：紙色 #EDF1EA、海軍藍 #142B52、印泥紫 #5A3FA0、金 #B38A2E、青 #0E7A6C；紅 #C8372D 只用在負面 / 違約
  - 首頁：護照封面打開、三枚章落下、金色「分數 ≥ 80」封印（唯一自動播放的動畫）；「你的下一步」依目前帳號狀態亮起下一步；
    三個角色區塊各有可操作的小示範（分數錶、試蓋一枚章、抵押比例切換）；「誰看得到什麼」；「試著藏起那筆違約」示範累加器對不上
  - `/me` 改成護照跨頁（身分頁 + 簽證頁 + MRZ）；`/lend` 三個抵押級距並排、證明流程分步顯示；`/issuer` 申請流程分步
  - 共用：深色模式（記在 localStorage）、交易 toast、回到頂端、`prefers-reduced-motion`、帳號選單依角色分組、手繪吉祥物
  - 修正：React effect 回傳 `window.scrollTo` 的 Promise 導致白畫面；手機版護照用 `zoom` 而非 `transform` 避免頁面橫向溢出；
    `/me` 同步加上 stale guard（切換帳號時舊帳號的同步結果不會蓋掉新帳號）；分數算出前顯示「…」，不再先閃一個假的 50
  - 驗證：`tsc` 無錯誤、`vite build` 成功、Playwright E2E 1 passed（9.5 秒，選擇器沒改）、`CAPTURE=1` 重新產生 7 張截圖；
    在瀏覽器檢查淺色 / 深色、1280 寬與 375 寬手機版
- [ ] 筆電上量 G6；MetaMask（chain 400）實機測試
## Phase 5：ME 測試網部署（M1）— 完成（2026-12-05）
- [x] 產生 8 組全新測試錢包（deployer / registrar / 3 簽發方 / 2 持有者 / 新錢包），`.env` 已填好（`.env` 不 commit；地址見 `.env` 開頭註解）
- [x] `foundry.toml` 加 `bytecode_hash = "none"`（不再把本機絕對路徑寫進 metadata）；`forge test` 仍 **75 pass**
- [x] 水龍頭與地址格式查清（D-012、D-014）：`0x…` 會被擋，要用 bech32 `me1…`（41 字元）；**要選「Hub」分頁**（DA 分頁領的不會到 EVM 帳戶）
- [x] `e2e:testnet` 的 legacy gas（`type: legacy` + `eth_gasPrice`）、明確 `gas` 上限（節點 `eth_estimateGas` 只回 intrinsic gas）與 Windows 上 `DEPLOYMENTS_OUT` 路徑問題已修；`deployments/.gitkeep` 讓資料夾一定存在（D-013、D-014）
- [x] macOS（Apple Silicon、Node 25.8.2、pnpm 9.15.9、forge 1.10.1）重跑全部驗證：score-spec 12 pass、contracts 75 pass、backend 13 pass、circuits（`G4_CASES=50 G3_CASES=2`）2 pass、frontend `tsc` + `vite build` 無錯誤
- [x] 修正後本機 `e2e:local` 重跑：**全部步驟符合預期**（`docs/E2E-LOCAL.md` 已重新產生）
- [x] 測試網領到 2 MEC 後跑 `pnpm --filter @credpass/scripts e2e:testnet`：**39/39 步驟符合預期**（`docs/EVIDENCE.md`、`deployments/me-testnet.json`）
  - 7 個合約部署於 chain 400：IdentityRegistry `0xe174…644B`、IssuerRegistry `0xDeDb…05C6`、AttestationRegistry `0x1207…D314`、Groth16Verifier `0x8418…67b8`、ProofBackend `0x7e49…679A`、CreditProofVerifier `0x3B63…14C6`、CredLendPool `0xe3bf…72B`
  - 39 步包含：綁定 5 個帳號 → 3 個簽發方申請與核准 → 7 筆簽發 → 分數 86 證明 → 50% 借款 → 還款（分數 102）→ 再借再還 → 阿華 100% 借款 → 違約 → 新錢包繼承紀錄 → 舊的乾淨證明被鏈上拒絕（`InvalidProof`）
  - Node 產生證明 4 次中位數 **3018 ms**（測試網機器）；合約呼叫全部 status 1
  - 測試網節點的 `gasUsed` 一律回 `gasLimit / 2`、`effectiveGasPrice` 回 0，`EVIDENCE.md` 已註明 gas 欄位不可用於成本分析（D-014）
- [x] 前端接測試網：`DEPLOYMENTS_FILE=deployments/me-testnet.json pnpm --filter @credpass/frontend build` 成功（`public/deployments.json` 已指向 chain 400 的合約）
  - 公開瀏覽器只索引 Cosmos 交易，查不到 EVM 交易雜湊；驗證方式改用 RPC（`cast receipt`，指令見 `docs/EVIDENCE.md`）

## Phase 6：評測與加分（M2）— 未開始
## Phase 7：文件與展示 — 進行中（2026-12-05）
- [x] `README.md`：問題、累加器設計、架構、實測數字（附出處）、快速開始、信任假設與限制
- [x] `docs/figures/`：本機實際操作截圖 5 張（護照、違約後護照、借貸、簽發方、首頁）
- [x] `docs/DEMO.md`：3 分鐘台上流程、事前準備、備援、評審 Q&A（流程已在本機實際走過）
- [x] `scripts/seed-demo.ts`（`seed:demo`）：預先建好 3 個簽發方與阿華的違約紀錄；在全新 dev:stack 上驗證通過
- [x] `docs/作品說明書.md` 草稿（PLAN §12 大綱）
- [x] 測試網數據已填回文件：README「目前狀態」與指標表、作品說明書 G1 / §4.6 / §5.4（39/39、合約地址、`EVIDENCE.md`）
- [x] 系統截圖（改版後）：`docs/figures/screens/` 7 張，由 Playwright `CAPTURE=1` 從實際流程產生（2026-12-05）。`docs/figures/*.png` 5 張是改版前的手動截圖
- [x] 簡報（2026-12-05）：13 頁，與網頁同一套「簽證頁」視覺；每頁附講稿；數字全部取自本表、`docs/ZK.md`、`docs/EVIDENCE.md`
  - 位置：Claude Slides 簡報 https://claude.ai/artifact/NKEhq7xCCZjUWu4mutqH99 （目前只有擁有者看得到，要給隊友請在簡報頁按 Share）
- [x] 現實檢討（2026-12-06）：`docs/現實檢討.md` 逐條列出不實用的地方（額度上限、利息、私鑰備份、簽發方誘因、借貸池紀錄公開等），附程式碼出處與改法；作品說明書新增 6.2「簽發方為什麼要蓋章」、6.5 擴充為「限制與現實檢討」；簡報增為 15 頁（新增簽發方誘因、現實檢討兩頁，隱私頁更正）
  - 第 12 頁已把「部署到 ME 測試網」移到已完成（39/39）；封面與結尾的 `[隊伍名稱]` 待填
- [ ] Sybil 對照實驗、筆電 G6、團隊分工（文件上仍標「⏳ 待補」）
- [ ] 展示影片
- [ ] 提交前打 tag（`v1.0-submission`）
