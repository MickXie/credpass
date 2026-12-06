# CredPass 信用護照

**好紀錄帶得走，壞紀錄洗不掉。** CredPass 把租屋、社團、接案的履約紀錄綁在 **ME ID** 上，不綁錢包地址。借款時，持有者用零知識證明告訴借貸方「我的信用分數過門檻」，分數與紀錄內容都不公開。

> ME Network 黑客松作品。合約已部署於 **ME 測試網（EVM，chainId 400）**。
> 目前狀態：本機（anvil）與 **ME 測試網都跑完整流程**（真 Groth16 證明，39/39 步），交易雜湊見 [`docs/EVIDENCE.md`](docs/EVIDENCE.md)；其餘待辦見[進度](#進度)。

---

## 解決什麼問題

| 問題 | CredPass 的做法 |
| --- | --- |
| 好紀錄帶不走：換平台就從零開始 | 房東、社團、接案平台都把紀錄寫進同一本「護照」 |
| 壞紀錄洗得掉：開新帳號就重來 | 紀錄以 `meIdKey` 為鍵；換錢包只要綁回同一個 ME ID，紀錄照樣跟著 |
| 鏈上借貸只能超額抵押 | 出示「分數 ≥ 門檻」的證明，抵押 150% → 100% → 50% |
| 證明信用就得交出隱私 | 借貸方只知道「是否過門檻」；分數、紀錄類型、正負面都不公開 |

## 核心設計：為什麼藏不住負面紀錄

1. 簽發方只把承諾值 `cc = Poseidon(kind, outcome, salt)` 送上鏈，明文用 ECDH + AES-GCM 加密後交給持有者。
2. `AttestationRegistry` 依序計算 `leaf = Poseidon(cc, weight, t)`，再算 `acc' = Poseidon(acc, leaf)`。每個 ME ID 都有一個累加器和筆數；一般簽發方蓋的章，正面與負面在鏈上長得一樣（借貸池的還款 / 違約紀錄除外，見 D-007）。
3. 電路要求持有者用**全部**紀錄、照原順序重算出**鏈上當下**的累加器與筆數，然後才計算分數並檢查門檻。
   - 少一筆、換順序、改任何一個欄位，或用舊的累加器，都對不上，證明產生不出來。
   - 這部分用 G3 實測：16 類竄改 × 20 組，320/320 被拒。
4. 借貸池違約時，由合約自動寫入負面紀錄，並綁在借款人的 ME ID 上。

分數規則見 [`packages/score-spec/SPEC.md`](packages/score-spec/SPEC.md)：基礎分 50；正面加分、負面扣 3 倍；依 90 / 180 / 365 天衰減；簽發方權重 1 / 2 / 4。

## 架構

```mermaid
flowchart LR
  subgraph Browser[瀏覽器]
    H[持有者<br/>解密紀錄・本機算分<br/>Web Worker 產生 Groth16 證明]
    I[簽發方<br/>房東 / 社團 / 接案平台]
    L[借貸方<br/>CredLend Demo]
  end
  subgraph Backend[後端 Fastify]
    R[Registrar<br/>確認 ME ID → EIP-712 綁定授權]
    V[Vault<br/>只存密文]
    P[RPC Proxy]
  end
  subgraph Chain[ME EVM chain 400]
    IR[IdentityRegistry]
    IS[IssuerRegistry]
    AR[AttestationRegistry<br/>Poseidon 累加器]
    VF[CreditProofVerifier<br/>Groth16]
    LP[CredLendPool]
  end
  H -->|bind + 簽章| IR
  I -->|attest 承諾值| AR
  I -->|加密明文| V --> H
  H -->|證明| LP --> VF
  LP -->|還款 / 違約紀錄| AR
  R -.-> IR
```

| 元件 | 位置 |
| --- | --- |
| 分數規格與 Poseidon（單一真相來源） | `packages/score-spec` |
| 合約（Solidity 0.8.24、Foundry、EVM `paris`） | `packages/contracts` |
| 電路（circom 2.2.3、N = 32、Groth16） | `packages/circuits` |
| 後端（Registrar / Vault / RPC Proxy） | `packages/backend` |
| 前端（Vite + React + viem，全中文） | `packages/frontend` |
| 端對端腳本、本機開發環境 | `scripts/` |

## 畫面

| 持有者：信用護照（分數 82） | 借貸：出示證明後 50% 抵押 |
| --- | --- |
| ![護照](docs/figures/screens/04-passport.png) | ![借貸](docs/figures/screens/05-borrow-with-proof.png) |

| 簽發方：簽發履約紀錄 | 違約後換新錢包：紀錄還在，分數 18 |
| --- | --- |
| ![簽發方](docs/figures/screens/03-issuer-attest.png) | ![違約](docs/figures/screens/07-new-wallet-inherits-default.png) |

截圖由 Playwright 從實際流程自動產生（`CAPTURE=1 pnpm --filter @credpass/frontend e2e`），全部 7 張在 `docs/figures/screens/`。

## 實測結果

以下數字都來自 repo 內的腳本輸出，出處在最後一欄。

| 指標 | 結果 | 出處 |
| --- | --- | --- |
| 電路 vs JS 參考實作（G4） | **1000 / 1000** 一致 | `packages/circuits/reports/g4.json` |
| 竄改輸入被拒（G3） | **320 / 320**（16 類 × 20 組） | `packages/circuits/reports/g3.json` |
| 合約測試 | 75 pass；核心合約行覆蓋率 100% | `forge test` / `forge coverage` |
| 電路大小 | 35,435 條約束；zkey 22.9 MB | `docs/ZK.md` |
| 鏈上驗證 gas | `verifyProof` 222,177；`verifyCredit` 241,404 | `docs/ZK.md` |
| 瀏覽器產生證明 | 中位數 **717.5 ms**（10 次，32 執行緒桌機；筆電待量） | `docs/ZK.md` §4 |
| 本機端對端（真證明） | 39 / 39 步驟符合預期 | `docs/E2E-LOCAL.md` |
| ME 測試網全流程（G1） | **39 / 39 步驟符合預期**（chain 400） | `docs/EVIDENCE.md`、`deployments/me-testnet.json` |
| 測試網 Node 證明時間 | 中位數 3018 ms（4 次，測試網機器） | `docs/EVIDENCE.md` |

## 快速開始

需要：Node ≥ 20、pnpm 9、[Foundry](https://book.getfoundry.sh/)。只有重新編譯電路才需要 circom。

```bash
git clone --recursive https://github.com/MickXie/credpass.git
cd credpass
pnpm install
```

**本機 Demo（anvil + 真證明）**
```bash
pnpm --filter @credpass/scripts dev:stack   # anvil :8545、部署全部合約、後端 :8787
pnpm --filter @credpass/frontend dev        # 另開終端 → http://localhost:5174
```
在右上角切換 demo 帳號：管理員、房東、學會、小明、阿華、阿華的新錢包。流程如下：
1. 綁定 ME ID。
2. 申請成為簽發方，由管理員核准。
3. 簽發方簽發紀錄。
4. 持有者到「借貸」頁出示證明並借款。

**測試**
```bash
pnpm --filter @credpass/score-spec test
(cd packages/contracts && forge test)
pnpm --filter @credpass/circuits test          # G4 + G3，約 2–4 分鐘
pnpm --filter @credpass/backend test
pnpm --filter @credpass/scripts e2e:local      # 端對端，輸出 docs/E2E-LOCAL.md
```

**ME 測試網**（已部署；以下指令會重新部署一組新合約，需 deployer 有測試 MEC）
```bash
cp .env.example .env    # 填入金鑰；.env 不會被 commit
pnpm --filter @credpass/scripts e2e:testnet    # 部署 + 全流程 → deployments/me-testnet.json、docs/EVIDENCE.md
```
- 測試 MEC：<https://www.mec.me/zh-TW/faucet>，地址用 bech32 `me1…`，**選「Hub」分頁**（DA 分頁領的不會到 EVM 帳戶）。
- 已部署的合約地址在 `deployments/me-testnet.json`；驗證方式（公開瀏覽器查不到 EVM 交易）見 `docs/EVIDENCE.md`。

## 信任假設與限制

照實寫出，不隱藏：
- **Registrar 信任點**：合約無法直接查詢 ME ID，綁定授權由後端確認後以 EIP-712 簽章。
  - npm 上的 `meta-earth-js-sdk` 已下架（D-011）。後端改為直接查 ME 節點的 REST API（`MEID_PROVIDER=rest`，D-015），已用測試網上的真實 DID 驗證查詢結果。
  - 本機 Demo 的帳號是 anvil 測試金鑰，鏈上沒有 ME ID，所以本機仍用 mock；以隊員真實 ME ID 走完整綁定：⏳ 待補。
- **簽發方審核**：由管理員核准。簽發方須有 ME ID、質押 MEC，違規可停權、沒收質押。
- **Trusted setup**：Groth16 使用公開的 Powers of Tau，加上 1 次隊內 contribution。正式上線需要多方儀式。
- **上限與可見資訊**：
  - 每個 ME ID 最多 32 筆紀錄。
  - `meIdKey` 公開，同一人的多個地址可被關聯。這是為了「洗不掉」所做的取捨。
  - 紀錄筆數、簽發方、時間在鏈上可見。
- 分數規則僅供示範，不構成金融建議；只使用測試網 MEC。
- **離實用還有距離**：借款沒有額度上限、不收利息、押 MEC 借 MEC、私鑰沒有備份、違約一年後不再扣分、簽發方缺乏誘因等。逐條分析與改法見 [`docs/現實檢討.md`](docs/現實檢討.md)。

## 進度

| 階段 | 狀態 |
| --- | --- |
| 分數規格、合約、ZK 電路 | ✅ |
| 後端 Registrar / Vault / RPC Proxy | ✅（Indexer、Docker 未做） |
| 前端三頁 + 瀏覽器證明 | ✅ |
| ME 測試網部署 | ✅ 39/39 步（`docs/EVIDENCE.md`） |
| Sybil 對照實驗、評測報告、更正流程 | ⏳ |

詳細進度：[`docs/PROGRESS.md`](docs/PROGRESS.md)；設計決策：[`docs/DECISIONS.md`](docs/DECISIONS.md)；完整規格：[`docs/PLAN.md`](docs/PLAN.md)。

## 生成式 AI 使用聲明

開發過程使用 Claude Code 作為輔助：撰寫程式、測試與文件草稿。所有數據都由 repo 內的腳本實際執行產生，可以重跑驗證。
