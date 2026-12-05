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
- [x] ME ID 真實查詢：`RestMeIdProvider`（`MEID_PROVIDER=rest`）直接查節點 REST API（D-012）。後端 21 pass + 2 個即時測試對測試網通過；Registrar 查詢失敗時回 502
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
## Phase 5：ME 測試網部署（M1）— 準備中（2026-12-05，第 2 位 agent）
- [x] `foundry.toml` 加 `bytecode_hash = "none"`：`CredLendPool` deployedBytecode 已不含 IPFS metadata 標記（結尾只剩 solc 0.8.24 的 CBOR），`forge test` 仍 75 pass
- [x] 修正全新 clone 無法部署：`deployments/` 不存在時 `fs_permissions` 會拒絕 `vm.writeJson`，`e2e:local` 失敗。加 `deployments/.gitkeep` 後 `e2e:local` 39/39 步驟符合預期（35 ✅ + 4 個預期的拒絕）
- [x] macOS（Apple Silicon、Node 25.8.2、pnpm 9.15.9、forge 1.10.1）重跑全部驗證：score-spec 12 pass、contracts 75 pass、backend 13 pass、circuits（`G4_CASES=50 G3_CASES=2`）2 pass、frontend `tsc` + `vite build` 無錯誤
- [ ] 部署者私鑰：使用者有 ME ID 錢包，建議另開部署專用錢包（`cast wallet new`）並從 ME 錢包轉測試 MEC 過去，尚未完成
- [ ] `e2e:testnet` 實際部署、`deployments/me-testnet.json`、`docs/EVIDENCE.md`
## Phase 6：評測與加分（M2）— 未開始
## Phase 7：文件與展示 — 進行中（2026-12-05）
- [x] `README.md`：問題、累加器設計、架構、實測數字（附出處）、快速開始、信任假設與限制
- [x] `docs/DEMO.md`：3 分鐘台上流程、事前準備、備援、評審 Q&A（流程已在本機實際走過）
- [x] `scripts/seed-demo.ts`（`seed:demo`）：預先建好 3 個簽發方與阿華的違約紀錄；在全新 dev:stack 上驗證通過
- [x] `docs/作品說明書.md` 草稿（PLAN §12 大綱）；Sybil、測試網、筆電 G6、截圖、團隊分工標為「⏳ 待補」
- [x] 系統截圖：`docs/figures/screens/` 7 張，由 Playwright `CAPTURE=1` 從實際流程產生（2026-12-05）
- [x] 簡報（2026-12-05）：13 頁，與網頁同一套「簽證頁」視覺；每頁附講稿；數字全部取自本表與 `docs/ZK.md`
  - 位置：Claude Slides 簡報 https://claude.ai/artifact/NKEhq7xCCZjUWu4mutqH99 （目前只有擁有者看得到，要給隊友請在簡報頁按 Share）
  - 封面與結尾的 `[隊伍名稱]` 待填；測試網部署完成後要把第 12 頁「還要做」改成已完成
- [ ] 展示影片
- [ ] 提交前打 tag（`v1.0-submission`）
