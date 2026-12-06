# 交接文件（HANDOFF）— 給下一個接手的 AI agent

> 最後更新：2026-12-06（合併兩條線：第 2 位 agent（macOS）的 Playwright E2E、ME ID REST 查詢、UI 改版、簡報；隊友的 Phase 5 測試網部署，M1 已可在 ME 測試網跑完整流程）。
> 使用者：**BEACON（12/06）與 HARBOR（12/21）都參加**，希望盡量做多、做完整。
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

**M1 的硬性要求（部署到 ME 測試網）已完成**：7 個合約在 chain 400，39/39 步完整流程都成功，證據在 `docs/EVIDENCE.md`。
- 部署者：`0xee7065461A129c8820D7D364A5107dCc8D7A48A1`（合約地址見 `deployments/me-testnet.json`）。
- 測試網每筆交易的 gas 欄位不可信（節點回 `gasLimit / 2`、手續費 0），詳見 D-014。
- **BEACON 截止是 2026-12-06**：現在起以「提交素材」為主（README / 作品說明書 / 截圖 / 影片 / 簡報），不要再動電路與合約介面。
- 使用者要**兩場都參加**（BEACON 12/06、HARBOR 12/21），HARBOR 再用 M2 加分（Sybil 評測、Indexer、更正流程）。

## 2. 目前完成度（全部可重跑，數字都來自實際輸出）

| Phase | 狀態 | 證據 |
| --- | --- | --- |
| 0 可行性 | 大部分完成 | chainId 400、BN254 預編譯可用、EVM 要用 `paris`（`docs/DECISIONS.md` D-001～D-003） |
| 1 分數規格 + 合約 | ✅ | `forge test` 75 pass；核心合約行覆蓋率 100% |
| 2 ZK 電路 | ✅ | 35,435 條約束；G4 1000/1000、G3 320/320；`docs/ZK.md` |
| 3 後端 | 核心完成 | Registrar（EIP-712 Bind）/ Vault / RPC proxy；真實 ME ID 查詢已實作（`MEID_PROVIDER=rest`，D-015），21 tests；**缺 Indexer、Vault 取件驗證、Docker、真實帳號正向綁定** |
| 4 前端 | 三頁完成 + 改版 | 瀏覽器點過完整流程；證明中位數 717.5 ms（10 次，32 核桌機）；Playwright E2E 1 passed（`pnpm --filter @credpass/frontend e2e`）；**缺筆電 G6** |
| 5 測試網部署 | ✅ | 7 合約在 chain 400；`e2e:testnet` 39/39；`docs/EVIDENCE.md`、`deployments/me-testnet.json` |
| 6 評測 / 加分 | ❌ 未開始 | |
| 7 文件 / 展示 | 草稿完成 | README、DEMO、作品說明書、7 張截圖、15 頁簡報（連結見 PROGRESS Phase 7）、`docs/現實檢討.md`；缺影片、待補數據 |

驗證指令：

| 套件 | 指令 | 預期 |
| --- | --- | --- |
| score-spec | `pnpm --filter @credpass/score-spec test` | 12 pass |
| contracts | `cd packages/contracts && forge test` | 75 pass |
| circuits | `pnpm --filter @credpass/circuits test` | G4 1000/1000、G3 320/320（約 3.5 分鐘；用 `G4_CASES=50 G3_CASES=2` 可加速） |
| backend | `pnpm --filter @credpass/backend test` | 13 pass（會自動起 anvil :8611） |
| e2e（本機） | `pnpm --filter @credpass/scripts e2e:local` | 39/39 步驟，寫 `docs/E2E-LOCAL.md` |
| e2e（測試網） | `pnpm --filter @credpass/scripts e2e:testnet` | 39/39 步驟，寫 `docs/EVIDENCE.md`（已跑過；重跑會重新部署） |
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

**macOS（第 2 位 agent，Apple Silicon）**：全部驗證都能跑。
- Node 25 沒有內建 corepack：用 `npm install -g pnpm@9.15.9`。
- `foundryup` 不會自動改 PATH：在 `~/.zshrc` 加 `export PATH="$HOME/.foundry/bin:$PATH"`。
- 路徑含空格（例如 `Application Support`）時，`blake-hash` 原生模組編譯失敗，但會退回 JS 實作，測試不受影響。
- 縮減版電路測試（`G4_CASES=50 …`）會覆寫 `packages/circuits/reports/*.json`，跑完要 `git checkout packages/circuits/reports/`。`e2e:local` 也會改寫 `docs/E2E-LOCAL.md`，沒要更新證據就還原。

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

> **BEACON 截止 2026-12-06**：先做「能交出去」的東西（4.2 的截圖 / 影片 / 簡報 / 待補數據），程式功能不要在這之前改介面。HARBOR（12/21）再補 4.4 / 4.5。

### 4.1 Phase 5：測試網部署 — ✅ 已完成（2026-12-05）
已部署到 chain 400，`e2e:testnet` **39/39**，證據：`docs/EVIDENCE.md`、`deployments/me-testnet.json`、`packages/contracts/broadcast/Deploy.s.sol/400/`。
- 合約：IdentityRegistry `0xe1748Caf9948D856F8c09D8ccB61dC982E40644B`、IssuerRegistry `0xDeDbe245e5b2AFC36091053e6A7368e5857205C6`、AttestationRegistry `0x12073d57494f880822f8A851767Dbf57321AD314`、Groth16Verifier `0x84189beebFBBA36EFD015fb388F2682369cC67b8`、ProofBackend `0x7e49f0DF0fb1BF3C8339b1A372452595c6EB679A`、CreditProofVerifier `0x3B638607D7b0920CaF1774B6787Bc2C79B4214C6`、CredLendPool `0xe3bf200C0f5C7736dCa6048d43E968CF848db72B`。
- 前端已用 `DEPLOYMENTS_FILE=deployments/me-testnet.json` build 過（`public/deployments.json` 指向上面這組）。
- 要重跑：`pnpm --filter @credpass/scripts e2e:testnet`（會重新部署一組新合約、覆寫 `deployments/me-testnet.json` 與 `docs/EVIDENCE.md`；違約那步真的等 5 分鐘）。
  - 需要 deployer 有測試 MEC。水龍頭：<https://www.mec.me/zh-TW/faucet>，地址填 bech32 `me1aecx23s6z2wgsgxh6dj22yraejxh5j9prwqsr3`，**選「Hub」分頁**（DA 分頁領的不會到 EVM 帳戶，D-014），每地址每天 2 MEC（UTC 00:00 重置），需 email 驗證碼＋人機驗證，**agent 不能代領**。
  - 換算地址：bech32(hrp `me`, 20-byte address)；`0xee70…48A1` ↔ `me1aecx…qrsr3`。
- 測試網的兩個坑已寫進 D-014：`eth_estimateGas` 只回 intrinsic gas（所以腳本固定 `gas: 1_500_000n`）；`eth_getTransactionReceipt` 的 `gasUsed` 一律是 `gasLimit / 2`。
- 公開瀏覽器 <https://www.explorer-testnet.me> 只索引 Cosmos 交易，**查不到 EVM 交易雜湊**；驗證一律用 `cast`（指令在 `docs/EVIDENCE.md` 開頭）。
- 後端接測試網：`ME_RPC_URL=http://118.175.0.249:8545 DEPLOYMENTS_FILE=deployments/me-testnet.json pnpm --filter @credpass/backend start`（Registrar 私鑰已在 `.env`）。
  - ME ID 查詢：後端可設 `MEID_PROVIDER=rest` 查真的 ME ID（D-015）；測試錢包沒有 ME ID 會被拒，所以 `e2e:testnet` 內部用 mock（見第 6 節）。

### 4.2 Phase 7 文件 / 提交素材（最優先，草稿已完成）
- 已有：`README.md`、`docs/DEMO.md`、`docs/作品說明書.md`、`scripts/seed-demo.ts`（`pnpm --filter @credpass/scripts seed:demo`，在全新 dev:stack 上只跑一次）。
- **2026-12-05 已用實際輸出填掉**：README 的「目前狀態」與進度表、作品說明書 G1 / §4.6 / §5.4（測試網 39/39、合約地址、`EVIDENCE.md`）。
- 還標「⏳ 待補」、只能用實際輸出填的：
  - Sybil（`EVALUATION.md`、`docs/figures/sybil.png`）→ 對照實驗還沒跑
  - 筆電 G6（`localStorage["credpass:proofTimes"]`，`/lend` 頁會顯示中位數）
  - 團隊分工：要問使用者
- 截圖兩套：
  - `docs/figures/screens/` 7 張是**改版後**的畫面，由 Playwright `CAPTURE=1` 從實際流程自動產生，作品說明書 §5.1 用這套。
  - `docs/figures/*.png` 5 張是改版前的手動截圖（隊友拍的），保留當紀錄。
- 簡報：13 頁，連結見 PROGRESS Phase 7；第 12 頁已把測試網部署改成已完成。封面與結尾 `[隊伍名稱]` 待填。
- 還沒做：展示影片；提交前打 tag `v1.0-submission`。

### 4.3 Phase 4 收尾
- ✅ Playwright E2E（第 2 位 agent）：`pnpm --filter @credpass/frontend e2e`（要有 anvil / forge 在 PATH；第一次要 `npx playwright install chromium`）。
  - 自己起 anvil :8546、後端 :8788、vite :5175，不會干擾 :8545 / :8787 / :5174 的 dev-stack。但 `copy-assets` 會覆寫 `public/deployments.json`，跑完 e2e 要重啟自己的 `pnpm dev`。
  - `CAPTURE=1` 會把 7 張截圖寫到 `docs/figures/screens/`（作品說明書、簡報可用）。
  - 不在 CI：前端腳本叫 `e2e` 不叫 `test`，CI 的 `pnpm -r --if-present test` 不會跑到。
- ✅ 視覺改版「簽證頁」（見 PROGRESS Phase 4）。改 UI 時注意：
  - E2E 依賴的選擇器與文字不要改：`選擇帳號`（aria-label）、帳號標籤、`.addr[title]`、`.txlog li.ok/.bad`、`.passport`、`.score .big`、`table .pos/.neg`、`.admin tr`、各按鈕文字。
  - SVG 屬性（`stroke=`、`fill=`）不吃 `var()`，CSS 變數要放 `style`。
  - React effect 一律用大括號，不要用箭頭函式直接回傳（`window.scrollTo` 在新版 Chromium 會回傳 Promise）。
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
- ~~水龍頭的一次人工操作~~：**已完成**（2026-12-05，Hub 分頁領 2 MEC 到 `me1aecx…qrsr3`；DA 分頁不會入帳，D-014）。之後若 deployer 餘額不足（重跑部署會再花 MEC），要再請使用者領一次。
- **ME ID 查詢方式**：✅ 已解決。SDK 雖然下架（D-011），但它只是對節點 REST API 發 GET，測試網 `http://118.175.0.249:1317` 可以直接查（D-015）。
  - ✅ 已實作：`packages/backend/src/meid.ts` 的 `RestMeIdProvider`，後端設 `MEID_PROVIDER=rest` 即可（`.env.example` 已更新）。即時測試：`ME_LIVE=1 pnpm --filter @credpass/backend test`。
  - `e2e:testnet` 的角色是新產生的金鑰、沒有 ME ID，腳本內仍用 mock，文件要誠實標註。
  - 另一個管道：水龍頭 `/faucet/kyc/info?address=` 也會回 `did`（D-012），目前用不到。
  - 仍需要：隊員真實 ME ID（已綁 ETH 子帳號），做一次端到端綁定驗證。
- 隊員真實 ME ID 帳號。
- 作品說明書的團隊分工（§4.8）。
- 是否安裝 Docker。
- 使用者已決定：**BEACON（12/06）與 HARBOR（12/21）都參加**。

## 7. 程式地圖
```
packages/score-spec   分數規則 + Poseidon（poseidon-lite）+ meIdKey；SPEC.md 是規格本文
packages/contracts    Foundry；src/ 六個合約 + backends/ + generated/Groth16Verifier.sol；script/Deploy.s.sol
packages/circuits     credit.circom（N=32）；src/input.ts 的 buildInput；artifacts/ 已 commit
packages/backend      Fastify：/registrar/bind-auth、/vault/*、/rpc；src/meid.ts（Mock / REST provider）
packages/frontend     Vite + React：pages/Home|Me|Issuer|Lend；ui.tsx（章、護照、分數錶、吉祥物、圖示）；styles.css（設計 token）；prover.worker.ts；records.ts（ECDH/AES-GCM + 紀錄同步）；bind.tsx
scripts/              e2e.ts（--local / --testnet）、dev-stack.ts
docs/                 PLAN、PROGRESS、DECISIONS（D-001～D-014）、SECURITY、ZK、E2E-LOCAL、EVIDENCE、HANDOFF（本檔）
```

## 8. 已知注意事項
- `deployments/local.json`、`packages/frontend/public/zk/`、`src/generated/` 都是產生檔，不 commit。前端 `pnpm dev` 會自動複製。
  - `deployments/` 本身有 `.gitkeep`：Foundry 的 `fs_permissions` 在目錄不存在時會讓 `vm.writeJson` revert（D-013）。
  - `deployments/me-testnet.json` **要 commit**（它是測試網證據；不含私鑰）。
- 測試網節點（chain 400）的怪癖（D-014）：`eth_estimateGas` 只回 intrinsic gas、`gasUsed` 一律回 `gasLimit / 2`、`effectiveGasPrice` 回 0；腳本因此固定 `gasPrice 7 wei` / `gas 1,500,000`。成本數字不要引用測試網回報值。
- 公開瀏覽器只索引 Cosmos 交易，**EVM 交易雜湊查不到**（`/tx/0x…` 是 404）。要驗證就 `cast receipt … --rpc-url http://118.175.0.249:8545`。
- 借貸池 salt 公開（D-007）是刻意的取捨：池子寫入的紀錄可從 `PoolAttested` 事件重建明文。
- 每個 ME ID 同時只能有一筆進行中的借款；紀錄上限 32 筆（D-008）。
- 無效 proof 會吃掉轉發的全部 gas（EVM 預編譯行為，`docs/ZK.md`）。
- GitHub repo：https://github.com/MickXie/credpass（私人）。每次交接都要 commit **並 push**。
- GitHub Actions CI（`.github/workflows/ci.yml`）已通過（2026-12-05，Run #2：contracts 52 秒、js 3 分 41 秒）。
  - 電路測試讀已 commit 的 `packages/circuits/artifacts/credit.wasm`，不讀 gitignored 的 `build/`；要測新編譯的電路，設 `CIRCUIT_WASM`。
  - 剩下的警告：actions 目標是 Node 20、已淘汰，不影響結果。之後可升級 `actions/checkout`、`actions/setup-node` 的版本。
