# 交接文件（HANDOFF）— 給下一個接手的 AI agent

> 最後更新：2026-12-05（第 2 位 agent 接手 / 環境重建 + Phase 5 準備）。
> **這份文件是接手的唯一入口。** 照順序讀完第 0–3 節就能開工。
> **每個 agent 在 token / context 快用完前，都要更新這份文件、`docs/PROGRESS.md`，然後 commit + push。**

---

## 0. 一分鐘看懂專案

**CredPass 信用護照**：ME Network 黑客松作品。
- 房東、社團、接案平台（簽發方）把「履約紀錄」寫上鏈，綁在持有者的 **ME ID**（不是錢包地址）。
- 鏈上只存承諾值，串進每個 ME ID 的 **Poseidon 累加器**。
- 借款時，持有者在瀏覽器產生 **Groth16 零知識證明**「我的分數 ≥ 門檻」。借貸池驗證後降低抵押：150% → 100% → 50%。
- 負面紀錄藏不住：證明必須重算出鏈上的累加器，少一筆就對不上。換錢包也洗不掉，因為紀錄綁在 ME ID 上。

完整規格在 `docs/PLAN.md`，章節編號以它為準。工作規則在 `CLAUDE.md`。

## 1. ⚠ 時程與最優先事項

| 賽事 | 截止 | 要求 |
| --- | --- | --- |
| BEACON（台灣場） | **2026-12-06** | M1 可提交版：**必須部署到 ME 測試網** |
| HARBOR（全球賽） | 2026-12-21 15:59 UTC | 同上，加上 M2 加分項目 |

**M1 還差的關鍵一步是 Phase 5（測試網部署），現在只剩「測試網 2 MEC 入帳」。**
- 第 2 位 agent 已經產生 8 組全新測試錢包並寫進 `.env`（deployer `0xee70…48A1`），也把部署腳本修到可跑。
- **接手後第一件事**：確認 `0xee7065461A129c8820D7D364A5107dCc8D7A48A1` 在 chain 400 的餘額是否 > 0（`cast balance --rpc-url http://118.175.0.249:8545 0xee70…`）。
  - 有餘額 → 直接做第 4.1 節第 3 步（`e2e:testnet`）。
  - 沒有 → 請使用者到水龍頭領（見第 4.1 節第 2 步；**需要人工收 email 驗證碼**，無法自動化）。
- 使用者要**兩場都參加**（BEACON 12/06、HARBOR 12/21）。

## 2. 目前完成度（全部可重跑，數字都來自實際輸出）

| Phase | 狀態 | 證據 |
| --- | --- | --- |
| 0 可行性 | 大部分完成 | chainId 400、BN254 預編譯可用、EVM 要用 `paris`（`docs/DECISIONS.md` D-001～D-003） |
| 1 分數規格 + 合約 | ✅ | `forge test` 75 pass；核心合約行覆蓋率 100% |
| 2 ZK 電路 | ✅ | 35,435 條約束；G4 1000/1000、G3 320/320；`docs/ZK.md` |
| 3 後端 | 核心完成 | Registrar（EIP-712 Bind）/ Vault / RPC proxy，13 tests；**缺 Indexer、Vault 取件驗證、Docker、真實 ME ID 查詢** |
| 4 前端 | 三頁完成 | 瀏覽器點過完整流程；證明中位數 717.5 ms（10 次，32 核桌機）；**缺 Playwright、筆電 G6** |
| 5 測試網部署 | 就緒，等 MEC | 錢包、腳本、`bytecode_hash=none` 都好了；水龍頭要人工收信（D-012） |
| 6 評測 / 加分 | ❌ 未開始 | |
| 7 文件 / 展示 | 草稿完成 | README、DEMO、作品說明書；缺截圖、影片、簡報、待補數據 |

驗證指令：

| 套件 | 指令 | 預期 |
| --- | --- | --- |
| score-spec | `pnpm --filter @credpass/score-spec test` | 12 pass |
| contracts | `cd packages/contracts && forge test` | 75 pass |
| circuits | `pnpm --filter @credpass/circuits test` | G4 1000/1000、G3 320/320（約 3.5 分鐘；用 `G4_CASES=50 G3_CASES=2` 可加速） |
| backend | `pnpm --filter @credpass/backend test` | 13 pass（會自動起 anvil :8611） |
| e2e（本機） | `pnpm --filter @credpass/scripts e2e:local` | 39/39 步驟，寫 `docs/E2E-LOCAL.md` |
| frontend | `pnpm --filter @credpass/frontend build`（會先跑 copy-assets） | 無錯誤（chunk 大小警告可忽略） |

## 3. 從 GitHub clone 下來後的環境設定

```bash
git clone --recursive <repo-url> credpass   # 一定要 --recursive：lib/forge-std、lib/openzeppelin-contracts 是 submodule
cd credpass
# 忘了 --recursive 的話：git submodule update --init --recursive
pnpm install          # pnpm 9.15.9（package.json 的 packageManager）
```

需要的工具：
- Node ≥ 20（開發時用 24；第 2 位 agent 用 v24.11.1）
- pnpm 9（`package.json` 的 `packageManager` 是 9.15.9；即使系統裝了新版 pnpm，corepack 也會用 9.15.9）
- Foundry 1.x（forge / anvil / cast）：`curl -L https://foundry.paradigm.xyz | bash && foundryup`
  - **第 2 位 agent 在乾淨的 Windows 上實測可用**：裝完在 `%USERPROFILE%\.foundry\bin`（**不是** `.local\bin`），版本 v1.10.1。
  - 在 Git Bash 跑 `foundryup` 最省事：`~/.foundry/bin/foundryup`。
- circom 2.2.3：**只有要重新編譯電路才需要**。編好的 `credit.wasm`、`credit_final.zkey`、verifier 都已 commit。
- snarkjs 0.7.5：已在 devDependencies。

**第一位 agent 的環境是 Windows 11 + PowerShell 5.1**，換機器就不適用：
- 工具在 `%USERPROFILE%\.local\bin`（Foundry 現在在 `%USERPROFILE%\.foundry\bin`），每個 PowerShell 指令先跑
  `$env:Path += ";$env:USERPROFILE\.foundry\bin;$env:USERPROFILE\.local\bin;C:\Program Files\Git\cmd"`。
- forge / snarkjs 寫 stderr 會被 PowerShell 標成 NativeCommandError，要看實際輸出判斷成敗。
- 單字母函式名（例如 `H`）會撞內建 alias。
- `git commit -F` 用 PowerShell `Set-Content -Encoding utf8` 寫的檔案會帶 BOM。要用 `[IO.File]::WriteAllText(path, text, (New-Object Text.UTF8Encoding $false))`。

### 啟動前端（本機 demo）
```bash
pnpm --filter @credpass/scripts dev:stack     # anvil :8545 + Groth16 部署 + 後端 :8787（前景執行，Ctrl+C 停）
pnpm --filter @credpass/frontend dev          # 另一個終端 → http://localhost:5174
```
- 右上角選 demo 帳號，選擇會存在 sessionStorage。順序：管理員、海大租屋房東、資工系學會、接案平台、小明、阿華、阿華的新錢包。
- 後端 mock 把「阿華的新錢包」對應到阿華的 DID，用來展示換錢包。
- 快轉時間測違約：`cast rpc --rpc-url http://127.0.0.1:8545 evm_increaseTime 301 && cast rpc --rpc-url http://127.0.0.1:8545 evm_mine`
- dev-stack 每次重啟都是全新的鏈，後端 vault 在記憶體裡，所以要重新綁定。
- 瀏覽器 localStorage 會留著舊的 ECDH 金鑰。這不影響使用，因為綁定時會重新註冊 pubkey。
- Windows 上 Vite 偶爾漏掉檔案變更，重啟 dev server 就好。
- 在 Claude 桌面版可用 `preview_start` 的 `credpass-stack` / `credpass-frontend`（設定在 `.claude/launch.json`）。

## 4. 接下來要做的事（依優先順序）

### 4.1 Phase 5：測試網部署（M1，最優先；只剩等 MEC）
1. `.env` **已經產生好了**（第 2 位 agent 用 viem 產生 8 組全新金鑰；位址在 `.env` 檔頭註解）。要重產的話跑 `node packages/backend/scripts/gen-testnet-keys.mjs`（會拒絕覆蓋既有 `.env`）。
   - **`.env` 絕不 commit。** 若外流就重產一組。
2. 領測試 MEC（**需要人**）：<https://www.mec.me/zh-TW/faucet>
   - 地址要填 **bech32 `me1…`**（41 字元），不能填 `0x…`（D-012）。deployer：`me1aecx23s6z2wgsgxh6dj22yraejxh5j9prwqsr3`（= `0xee7065461A129c8820D7D364A5107dCc8D7A48A1`）。
   - 選 **DA**、填 email → 按「驗證碼」→ 收信填 6 位數 → 「領取」。每地址每天 1 次、每次 2 MEC；每次領取都要 email 驗證碼＋人機驗證，**agent 無法代領**。
   - 想自己換算其他地址：bech32(hrp `me`, 20-byte address)。
   - 2 MEC 夠用：部署 gas 幾乎為 0（gasPrice 7 wei），主要花費是 pool seed 0.3 MEC + 轉給 7 個帳號約 0.66 MEC。
3. `pnpm --filter @credpass/scripts e2e:testnet`：會部署、跑完整流程，寫出 `deployments/me-testnet.json` 和 `docs/EVIDENCE.md`（交易雜湊）。違約那步會真的等 5 分鐘。
   - 已修好（第 2 位 agent）：`type: "legacy"` + `eth_gasPrice`（不再依賴 `eth_maxPriorityFeePerGas`）；`deployments/` 會由 `.gitkeep` 保證存在、`DEPLOYMENTS_OUT` 用相對 `packages/contracts` 的路徑（D-013）。forge 已帶 `--legacy --slow`。
   - 這支仍然**從沒在測試網跑過**：第一次跑要盯著看，上面兩項是根據本機重跑與錯誤訊息修的。
   - 規則：`EVIDENCE.md` 每個數字都要來自實際輸出，不可捏造。
4. 前端接測試網：`packages/frontend/scripts/copy-assets.mjs` **已支援** `DEPLOYMENTS_FILE`（預設 `deployments/local.json`），部署後用 `DEPLOYMENTS_FILE=deployments/me-testnet.json pnpm --filter @credpass/frontend build`。
   - 測試網 RPC 是 http，前端走後端的 `/rpc` proxy，避免 https 頁面混合內容。
   - MetaMask 加 chain 400 實測（Phase 0 也還沒驗）。
5. 後端在測試網需要真的 Registrar 私鑰（`REGISTRAR_PRIVATE_KEY`，`.env` 已有），以及 ME ID 查詢方式（見第 6 節）。
   - 沒有官方 SDK 時，Demo 只能用 `MEID_PROVIDER=mock`，**要在文件中誠實標註**。
   - D-012 找到一個候選：水龍頭的 `GET /faucet/kyc/info?address=0x…` 會回 `did`（免驗證），但還沒有已 KYC 的地址可驗證格式。

### 4.2 Phase 7 文件（草稿已完成，2026-12-05）
- 已有：`README.md`、`docs/DEMO.md`、`docs/作品說明書.md`、`scripts/seed-demo.ts`（`pnpm --filter @credpass/scripts seed:demo`，在全新 dev:stack 上只跑一次）。
- 作品說明書與 README 中標「⏳ 待補」的地方，只能用實際輸出填：
  - 測試網 `EVIDENCE.md`
  - Sybil（`EVALUATION.md`、`docs/figures/sybil.png`）
  - 筆電 G6
  - 截圖
  - 團隊分工：要問使用者
- 測試網部署後要更新：README 的「目前狀態」與進度表、作品說明書 G1 / §4.6 / §5.4。
- 還沒做：截圖、展示影片、簡報、提交 tag `v1.0-submission`。

### 4.3 Phase 4 收尾
- Playwright E2E：`packages/frontend/e2e/`，起 dev-stack + vite。
  - 流程：選帳號 → 綁定 → 申請 → 管理員核准 → 簽發 → 證明借款 → 還款 → 違約（`evm_increaseTime`）→ 新錢包看到負面紀錄。
  - 第一位 agent 曾在瀏覽器 console 用 JS 自動點過這整條流程，按鈕文字可當 selector：「綁定 ME ID」「申請成為簽發方」「核准」「簽發」「出示證明」「直接借款」「還款」「標記違約」。
- 筆電上量 G6：`/lend` 每次證明的時間存在 `localStorage["credpass:proofTimes"]`，頁面會顯示中位數。PLAN 門檻是筆電 < 10 秒。

### 4.4 Phase 3 剩餘
- Indexer：用 viem `getLogs` + JSON 檔即可，避免 SQLite native build。
- Vault 取件：`GET /vault/inbox` 改成要錢包簽章。目前只回密文、無驗證，已記在 `docs/SECURITY.md`。
- Dockerfile / docker-compose：本機沒有 Docker，先問使用者。

### 4.5 Phase 6（M2 加分）
- Sybil 對照實驗與圖表（PLAN §9.4）。
- `docs/EVALUATION.md`（§9.6 格式）。
- 更正流程：追加 `kind = CORRECTION` 的反向紀錄（§4.4）。
- 簽發方停權 / 沒收質押的 UI：合約已有 `suspend` / `slash`。
- Demo Day QR 頁：觀眾領「Demo Day 出席」紀錄（kind 6）。

## 5. 不可違反的規則（摘自 CLAUDE.md / PLAN §13）
1. **不得 commit 私鑰、助記詞、`.env`。**
   - repo 裡出現的 64 位十六進位私鑰，全是 anvil / hardhat 公開的預設測試金鑰（#0–#7），只能用在本機鏈。
2. **不得捏造數據**：`EVALUATION.md`、`EVIDENCE.md` 的數字都要有腳本輸出佐證。
3. **公開輸入順序** `[meIdKey, acc, count, now, threshold, context]` 是合約、電路、前端的共同契約。要改就三處一起改，並加測試。
4. 分數規則只改 `packages/score-spec`，然後同步電路與前端，再重跑 G4。
5. 測試優先；不得刪測試或放寬斷言。
6. **不要重跑 `trusted-setup`**：會產生新的 zkey 和 verifier，已部署的合約就對不上。
   - 真要重跑的話，ptau 檔是 PSE ppot_0080_16（75,590,802 bytes），放到 `packages/circuits/ptau/`（D-010）。
7. 註解與 commit 訊息用英文；UI 與 `docs/` 用繁體中文；**回覆使用者用繁體中文**。
8. 每完成一段就 commit，訊息寫「做了什麼、怎麼驗證」。

## 6. 需要使用者 / 隊員提供（沒有就跳過，不要捏造）
- **水龍頭的一次人工操作**：用 email 收驗證碼、完成人機驗證，把 2 MEC 領到 `me1aecx23s6z2wgsgxh6dj22yraejxh5j9prwqsr3`（D-012）。這是 M1 現在唯一的阻塞點。
- **ME ID 查詢方式**：npm 上的 `meta-earth-js-sdk` 已在 2026-02-12 下架（D-011）。需要主辦方提供 SDK 或 API。
  - 介面已預留：`packages/backend/src/meid.ts` 的 `SdkMeIdProvider`，目前會丟錯。
  - 可能的替代：水龍頭 `/faucet/kyc/info?address=` 會回 `did`（D-012，尚待有 KYC 的地址驗證）。
- 隊員真實 ME ID 帳號。
- 是否安裝 Docker。
- 使用者已決定：**BEACON（12/06）與 HARBOR（12/21）都參加**。

## 7. 程式地圖
```
packages/score-spec   分數規則 + Poseidon（poseidon-lite）+ meIdKey；SPEC.md 是規格本文
packages/contracts    Foundry；src/ 六個合約 + backends/ + generated/Groth16Verifier.sol；script/Deploy.s.sol
packages/circuits     credit.circom（N=32）；src/input.ts 的 buildInput；artifacts/ 已 commit
packages/backend      Fastify：/registrar/bind-auth、/vault/*、/rpc；src/meid.ts（Mock / SDK provider）
packages/frontend     Vite + React：pages/Me|Issuer|Lend；prover.worker.ts；records.ts（ECDH/AES-GCM + 紀錄同步）；bind.tsx
scripts/              e2e.ts（--local / --testnet）、dev-stack.ts
docs/                 PLAN、PROGRESS、DECISIONS（D-001～D-013）、SECURITY、ZK、E2E-LOCAL、HANDOFF（本檔）
```

## 8. 已知注意事項
- `deployments/local.json`、`packages/frontend/public/zk/`、`src/generated/` 都是產生檔，不 commit。前端 `pnpm dev` 會自動複製。
  - `deployments/` 本身有 `.gitkeep`：Foundry 的 `fs_permissions` 在目錄不存在時會讓 `vm.writeJson` revert（D-013）。
- 借貸池 salt 公開（D-007）是刻意的取捨：池子寫入的紀錄可從 `PoolAttested` 事件重建明文。
- 每個 ME ID 同時只能有一筆進行中的借款；紀錄上限 32 筆（D-008）。
- 無效 proof 會吃掉轉發的全部 gas（EVM 預編譯行為，`docs/ZK.md`）。
- GitHub repo：https://github.com/MickXie/credpass（私人）。每次交接都要 commit **並 push**。
- GitHub Actions CI（`.github/workflows/ci.yml`）已通過（2026-12-05，Run #2：contracts 52 秒、js 3 分 41 秒）。
  - 電路測試讀已 commit 的 `packages/circuits/artifacts/credit.wasm`，不讀 gitignored 的 `build/`；要測新編譯的電路，設 `CIRCUIT_WASM`。
  - 剩下的警告：actions 目標是 Node 20、已淘汰，不影響結果。之後可升級 `actions/checkout`、`actions/setup-node` 的版本。
