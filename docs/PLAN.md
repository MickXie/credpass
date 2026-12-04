# CredPass 信用護照：執行計畫（給 Claude Code）

> 本文件是 **CredPass（信用護照）** 的完整實作規格與執行計畫。Claude Code 請依「第 11 節 階段計畫」逐階段實作，每階段完成時須通過該階段的驗收條件，並更新 `docs/PROGRESS.md`。
>
> 一句話：**各 App 把使用者的履約紀錄寫上 ME Network，綁在使用者的 ME ID（不是錢包地址）上；使用者用零知識證明向借貸方證明「信用分數 ≥ 門檻」，不公開分數與紀錄內容，換錢包也洗不掉壞紀錄。**

---

## 0. 比賽對照（所有設計決策以此為準）

### 0.1 比賽資訊

| 項目 | BEACON（台灣場） | HARBOR（全球賽） |
| --- | --- | --- |
| 官方頁面 | https://www.mec.me/zh-TW/hackathon/beacon | https://www.mec.me/zh-TW/hackathon/harbor |
| 作品提交截止 | 2026-12-06 | 2026-12-21 15:59 (UTC+0) |
| Demo Day | 2026-12-24 | 依官方公告 |
| 隊伍 | 3–5 人，全員完成 ME ID 進階認證 | 2–5 人，全員完成 ME ID 進階認證 |
| 硬性要求 | 至少一項核心功能可實際使用並運行在 ME Network 上 | 同左 |
| 程式碼 | 不強制開源，但評審必須能存取（私有 repo 須開權限） | 同左 |
| 既有專案 | 可，但只評比賽期間新增的部分 | 同左 |
| 建議賽道 | 第 3 賽道：鏈上金融與交易（把信用變成可交易的資產） | 同左 |

> 以隊伍實際報名的那一場為準。**M1「可提交版」**（第 11 節）必須能在截止日前完成並部署到 ME 測試網。

### 0.2 評分標準對照（HARBOR 公布的權重；BEACON 未公布，視為相同）

| 評分項目 | 權重 | CredPass 的對應內容 | 對應章節 |
| --- | --- | --- | --- |
| 技術實現 | 30% | 6 個合約 + Groth16 電路 + 完整測試（合約、電路、E2E）、CI、Docker 一鍵啟動、測試網實測數據 | 4, 5, 6, 9 |
| ME 應用 | 25% | ME ID 是核心機制：紀錄綁 ME ID 而非地址；ME ID 子帳戶綁定（`bindSubAccount`）；MEC 為借貸與質押結算資產；合約部署於 ME EVM（chain 400） | 3, 4.1 |
| 產品價值 | 20% | 學生、接案者等「沒有信用紀錄的人」可用履約紀錄降低抵押；借貸方降低壞帳；簽發方共享信用 | 1, 10 |
| 創新 | 15% | 「綁人不綁帳號」＋「ZK 證明分數門檻且不能隱藏負面紀錄」（累加器設計，見 5.2） | 5 |
| 使用體驗 | 10% | 三種角色介面、一鍵產生證明、借款前後抵押對比、全中文介面 | 7 |

**設計原則（每個決策都要回到這四條）：**
1. **拿掉 ME ID，題目就不成立**：所有信用資料以 `meIdKey` 為鍵，不以錢包地址為鍵。
2. **使用者不能挑選對自己有利的紀錄**：證明必須涵蓋該 ME ID 的全部紀錄（鏈上累加器保證）。
3. **借貸方只知道「過門檻」**：分數、紀錄內容、紀錄的正負都不公開。
4. **誠實揭露信任假設與限制**：哪些地方仍需信任後端（Registrar），寫進文件，不隱藏。

---

## 1. 問題與目標

### 1.1 問題
- **好紀錄帶不走**：平台評價、準時繳租、準時交件，換一個平台就從零開始。
- **壞紀錄洗得掉**：以錢包地址或平台帳號為基礎的信譽，開新帳號就重來。
- **鏈上借貸只能超額抵押**：沒有身分與信用，DeFi 借款通常要抵押 150% 以上，學生與接案者借不到。
- **交出信用就交出隱私**：要證明自己可靠，往往必須公開收入、住址、交易紀錄。

### 1.2 目標與可檢驗指標

每個指標都必須在第 9 節的評測程式中被量測，結果寫入 `docs/EVALUATION.md` 與作品說明書。

| # | 目標 | 檢驗指標 | 目標值 |
| --- | --- | --- | --- |
| G1 | 核心功能運行於 ME Network | 6 個合約部署於 ME 測試網（chain 400）；完整流程（綁定→簽發→證明→借款→還款/違約）在測試網跑通，交易雜湊記錄於 `docs/EVIDENCE.md` | 全流程 100% 跑通 |
| G2 | 換錢包洗不掉紀錄 | Sybil 模擬（9.4）：攻擊者用 k 個新錢包重來，負面紀錄被規避的比例 | 對照組（以地址為鍵）100%；CredPass 0% |
| G3 | 不能隱藏負面紀錄 | 電路與合約負面測試：省略任一筆紀錄、使用舊累加器、竄改任一欄位，證明皆被拒 | 拒絕率 100% |
| G4 | 分數計算正確 | 電路計算的分數 vs JS 參考實作，隨機 1,000 組 | 一致率 100% |
| G5 | 隱私 | 借貸方取得的資訊僅為：是否過門檻、紀錄筆數、各筆的簽發方與時間；不含正負與分數 | 以資訊揭露表（5.6）逐項核對 |
| G6 | 可用性 | 瀏覽器產生證明時間（N=32）；鏈上驗證 Gas；測試網交易確認時間 | 證明 < 10 秒（筆電）；其他照實回報 |
| G7 | 工程品質 | 核心合約測試行覆蓋率；CI 每次 push 自動跑全部測試 | ≥ 90%；全綠 |

---

## 2. 範圍

### 2.1 必做（M1 可提交版）
- ME ID 綁定：錢包地址 → `meIdKey`（經 Registrar 查詢 ME SDK 後簽章上鏈）。
- 簽發方註冊與分級（權重）。
- 履約紀錄簽發：內容保密、鏈上只存承諾值，累加進該 ME ID 的累加器。
- 信用借貸池（Demo 用）：依證明結果決定抵押率；違約時借貸池本身以簽發方身分寫入負面紀錄。
- 證明驗證：**Groth16 鏈上驗證**（若 ME EVM 不支援配對預編譯，則切換到 7.4 的備援模式，介面不變）。
- 三個前端角色：持有者（使用者）、簽發方入口、借貸方。
- 測試網部署、E2E 腳本、交易證據。

### 2.2 加分（M2 完整版）
- 爭議與更正流程（更正紀錄、簽發方質押沒收）。
- Demo Day 現場互動：觀眾用自己的 ME ID 領取「Demo Day 出席」紀錄，現場看到分數門檻變化。
- 評測報告全部指標、Sybil 模擬圖表、作品說明書、展示影片腳本。

### 2.3 不做（寫進限制，不實作）
- 真實金融借貸與真實資金（只用測試網 MEC）。
- 個資上鏈（任何姓名、住址、金額明細都不上鏈）。
- 主網部署（除非比賽明確要求，且隊伍決定）。
- 自建 Rollapp、跨鏈。

---

## 3. 系統架構

```mermaid
flowchart LR
  subgraph Client[使用者端（瀏覽器）]
    H[持有者 App<br/>保管紀錄明文<br/>瀏覽器內產生 ZK 證明]
    I[簽發方入口<br/>房東 / 社團 / 接案平台]
    L[借貸方頁面<br/>CredLend Demo]
  end
  subgraph Backend[後端服務（Node.js）]
    R[Registrar<br/>查 ME ID 並簽章]
    V[Vault<br/>紀錄明文暫存與投遞]
    X[Indexer<br/>鏈上事件索引]
    P[RPC Proxy<br/>HTTPS → ME RPC]
  end
  subgraph ME[ME Network 測試網（EVM chain 400）]
    IR[IdentityRegistry]
    IS[IssuerRegistry]
    AR[AttestationRegistry<br/>Poseidon 累加器]
    VF[CreditProofVerifier<br/>Groth16]
    LP[CredLendPool]
  end
  SDK[(meta-earth-js-sdk<br/>ME ID 查詢)]
  R --> SDK
  H -->|綁定簽章| IR
  I -->|簽發| AR
  I -->|紀錄明文| V --> H
  H -->|證明| LP --> VF
  LP -->|違約時簽發負面紀錄| AR
  X --> ME
  P --> ME
```

### 3.1 元件與職責

| 元件 | 職責 | 信任假設 |
| --- | --- | --- |
| `IdentityRegistry` | 地址 → `meIdKey` 映射；一個 ME ID 可綁多個地址，一個地址只能綁一個 ME ID | 綁定須附 Registrar 的 EIP-712 簽章 |
| `IssuerRegistry` | 簽發方註冊、分級（權重）、質押 MEC、停權 | 管理員（隊伍多簽或單一 admin，Demo 用）核准 |
| `AttestationRegistry` | 接收簽發、計算 leaf、更新每個 `meIdKey` 的累加器與筆數、發事件 | 無（純合約規則） |
| `CreditProofVerifier` | 驗證 Groth16 證明並檢查公開輸入與鏈上狀態一致 | 無（若為備援模式則信任驗證服務簽章） |
| `CredLendPool` | Demo 借貸池：抵押、借款、還款、違約；違約寫負面紀錄 | 無 |
| Registrar（後端） | 呼叫 ME SDK 確認地址有 ME ID，簽發綁定授權 | **信任點**：見 10.2 |
| Vault（後端） | 簽發方把紀錄明文（含 salt）加密投遞給持有者；持有者下載後本機保存 | 只存密文；持有者遺失時可重新下載 |
| Indexer（後端） | 索引事件供前端顯示；不參與任何判定 | 無（僅顯示） |
| RPC Proxy（後端） | ME 測試網 RPC 為 http，前端若為 https 會有 mixed content，經後端轉發 | 無 |

### 3.2 鏈上 / 鏈下 / 電路的分工

| 事情 | 由誰負責 | 理由 |
| --- | --- | --- |
| 地址是否有 ME ID | Registrar 查 ME SDK，簽章後由合約驗證 | 目前 SDK 未提供合約內可呼叫的 ME ID 查詢（Phase 0 確認） |
| 誰可以簽發、權重多少 | `IssuerRegistry` | 規則公開、可稽核 |
| 紀錄是否被完整納入 | `AttestationRegistry` 累加器 + 電路重算 | 使用者無法省略負面紀錄 |
| 分數計算 | 電路（與 JS 參考實作逐位一致） | 分數不公開，但計算規則公開且可重現 |
| 是否過門檻 | 電路輸出約束 + 合約驗證 | 借貸方只得到布林結果 |
| 抵押率 | `CredLendPool` 依門檻檔位決定 | 規則公開 |

---

## 4. 智能合約規格（Solidity 0.8.24，Foundry）

### 4.1 共用常數與型別
- `SNARK_SCALAR_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617`
- `meIdKey = uint256(keccak256(bytes(did))) % SNARK_SCALAR_FIELD`（did 來自 `getMeIdByAddress(...).info.did`）。
- Poseidon：使用與 circomlib 相容的 `poseidon-solidity`（`PoseidonT3`、`PoseidonT4`）。**Phase 0 必須驗證 Solidity 與 circomlib 對同一輸入的輸出一致。**
- 時間一律用秒（`uint64`）。

### 4.2 `IdentityRegistry`
```solidity
mapping(address => uint256) public meIdKeyOf;      // 0 表示未綁定
mapping(uint256 => uint256) public addressCount;   // 每個 ME ID 綁了幾個地址
address public registrar;                          // 後端簽章者
mapping(address => uint256) public nonces;

function bind(uint256 meIdKey, uint256 deadline, bytes calldata registrarSig) external;
// EIP-712: Bind(address account,uint256 meIdKey,uint256 nonce,uint256 deadline)
// 規則：msg.sender == account；未綁定才可綁；deadline 未過；簽章來自 registrar
event Bound(address indexed account, uint256 indexed meIdKey);
```
- 不提供解除綁定（MVP）。換錢包 = 新地址綁到同一個 `meIdKey`，紀錄自動延續。

### 4.3 `IssuerRegistry`
```solidity
struct Issuer { uint256 meIdKey; uint8 tier; uint256 stake; bool active; string name; }
// tier → weight：1 → 1、2 → 2、3 → 4（常數，寫死於合約與電路文件）
function apply(string calldata name) external payable;   // 須已綁 ME ID；質押 >= MIN_STAKE（MEC）
function approve(address issuer, uint8 tier) external onlyAdmin;
function suspend(address issuer) external onlyAdmin;
function slash(address issuer, uint256 amount, address to) external onlyAdmin;
function weightOf(address issuer) external view returns (uint256); // 未啟用回傳 0
```
- 簽發方本身必須有 ME ID：避免同一人以多個假簽發方灌水（仍需 admin 審核，見限制）。
- `CredLendPool` 在部署時註冊為 tier 3 簽發方（違約紀錄權重最高）。

### 4.4 `AttestationRegistry`
```solidity
uint256 public constant MAX_ATTESTATIONS = 32;      // 與電路 N 一致
mapping(uint256 => uint256) public accOf;           // meIdKey → 累加器（初始 0）
mapping(uint256 => uint256) public countOf;         // meIdKey → 筆數

function attest(uint256 subjectMeIdKey, uint256 contentCommitment) external returns (uint256 index);
// 規則：
// 1. weight = issuerRegistry.weightOf(msg.sender) > 0
// 2. subjectMeIdKey 必須至少綁定一個地址（addressCount > 0）
// 3. subjectMeIdKey != issuer 自己的 meIdKey（不能自己簽自己）
// 4. countOf < MAX_ATTESTATIONS
// 5. t = uint64(block.timestamp)
// 6. leaf = Poseidon3(contentCommitment, weight, t)
// 7. accOf = Poseidon2(accOf, leaf)；countOf++
event Attested(uint256 indexed subjectMeIdKey, address indexed issuer, uint256 index,
               uint256 contentCommitment, uint256 weight, uint64 timestamp, uint256 newAcc);
```
- `contentCommitment = Poseidon3(kind, outcome, salt)` 由簽發方在鏈下計算；`outcome ∈ {0 負面, 1 正面}`；`salt` 為 248-bit 隨機數。
- **鏈上看得到**：簽發方、權重、時間、筆數。**看不到**：紀錄類型、正負面。
- 更正（M2）：簽發方不能刪除紀錄，只能追加一筆 `kind = CORRECTION` 的相反紀錄。

### 4.5 `CreditProofVerifier`
```solidity
// 公開輸入順序（必須與電路 public signals 完全一致）：
// [0] meIdKey  [1] acc  [2] count  [3] now  [4] threshold  [5] context
function verifyCredit(uint256 meIdKey, uint256 threshold, uint256 context,
                      uint64 nowTs, uint256[8] calldata proof) external view returns (bool);
// 檢查：
// a. acc == attestationRegistry.accOf(meIdKey)、count == countOf(meIdKey)  ← 不能用舊狀態
// b. |nowTs - block.timestamp| <= 600
// c. groth16Verifier.verifyProof(...)
```
- 透過 `IProofBackend` 介面呼叫底層驗證器，可切換 `Groth16Backend`（鏈上）或 `AttestedBackend`（備援，見 7.4）。

### 4.6 `CredLendPool`（Demo 借貸池）
| 檔位 | 條件 | 抵押率 |
| --- | --- | --- |
| 無證明 | — | 150% |
| 一般信用 | 證明 score ≥ 60 | 100% |
| 良好信用 | 證明 score ≥ 80 | 50% |

```solidity
function requestContext() external returns (uint256 context);   // = hash(pool, msg.sender, nonce) % FIELD，存為未使用
function borrow(uint256 amount, uint256 threshold, uint256 context, uint64 nowTs,
                uint256[8] calldata proof) external payable;   // msg.value 為抵押；threshold 0 = 無證明
function repay(uint256 loanId) external payable;               // 還款後退抵押，並簽發正面紀錄
function markDefault(uint256 loanId) external;                 // 到期未還，任何人可觸發；沒收抵押、簽發負面紀錄
```
- 每個 `context` 只能使用一次（防重放）；`context` 綁定借款人地址。
- 借款人地址必須已綁 ME ID；`meIdKey` 由 `IdentityRegistry` 查得，不由借款人自報。
- Demo 參數：借款期限可設為 5 分鐘，方便現場示範違約。

### 4.7 合約安全檢查清單（每項都要有對應測試）
- [ ] 重入：`repay`、`markDefault`、`slash` 使用 checks-effects-interactions + `ReentrancyGuard`
- [ ] 簽章重放：EIP-712 含 nonce、deadline、chainId、合約地址
- [ ] 證明重放：同一 `context` 第二次使用被拒；他人地址使用被拒
- [ ] 舊狀態證明：簽發新紀錄後，舊證明被拒
- [ ] 時間偏移：`nowTs` 超出 ±600 秒被拒
- [ ] 欄位範圍：所有進電路的值 < `SNARK_SCALAR_FIELD`
- [ ] 權限：非 admin 不能 approve/slash；停權的簽發方不能簽發；不能自己簽自己
- [ ] 上限：第 33 筆紀錄被拒（並在限制中說明）

---

## 5. 信用分數與零知識電路

### 5.1 分數規則（公開、固定、整數運算）
```
對每一筆紀錄 i（共 count 筆）：
  age_i   = now - t_i               （要求 t_i <= now）
  decay_i = 4 if age_i < 90 天
            2 if age_i < 180 天
            1 if age_i < 365 天
            0 otherwise
  c_i     = weight_i * decay_i      （weight ∈ {1,2,4}）
  outcome_i = 1 → pos += c_i
  outcome_i = 0 → neg += c_i * 3    （負面紀錄 3 倍權重）
score = BASE + pos - neg            （BASE = 50；可為負，電路中以不等式處理）
過門檻條件：BASE + pos >= neg + threshold
```
- 範例：3 筆 tier 2 的正面紀錄（都在 90 天內）→ pos = 3×2×4 = 24 → score = 74 ≥ 60。
- 規則寫在 `packages/score-spec/SPEC.md` 與 `packages/score-spec/src/score.ts`（JS 參考實作），電路、前端、評測都以此為準。**修改規則必須同時更新三者並重跑 G4。**

### 5.2 電路 `credit.circom`（circom 2.1.x + circomlib）
- `N = 32`。
- **私密輸入**（每筆 i）：`kind[i]`、`outcome[i]`、`salt[i]`、`weight[i]`、`t[i]`。
- **公開輸入**：`meIdKey`、`acc`、`count`、`now`、`threshold`、`context`。
- 約束：
  1. `active[i] = (i < count)`；`count <= N`。
  2. `cc[i] = Poseidon(kind[i], outcome[i], salt[i])`；`leaf[i] = Poseidon(cc[i], weight[i], t[i])`。
  3. `a[0] = 0`；`a[i+1] = active[i] ? Poseidon(a[i], leaf[i]) : a[i]`；`a[N] === acc`。
     → **使用者必須提供該 ME ID 的全部紀錄**，少一筆累加器就對不上。
  4. `outcome[i] * (outcome[i] - 1) === 0`；`weight[i] ∈ {1,2,4}`；`t[i] <= now`（64-bit 比較）。
  5. 依 5.1 計算 `pos`、`neg`（只累加 active 的項）；`GreaterEqThan(64)(BASE + pos, neg + threshold) === 1`。
  6. `meIdKey`、`context` 以 `x * x` 形式加入約束，避免被最佳化掉、確保證明綁定該身分與該次請求。
- Trusted setup：使用 Hermez Powers of Tau（`powersOfTau28_hez_final_16.ptau`，若約束數超過 2^16 改用 17），Phase 2 隊內做一次 contribution；`zkey` 與驗證金鑰雜湊記錄於 `docs/ZK.md`。
- 輸出：`credit.wasm`、`credit_final.zkey`、`verification_key.json`、由 snarkjs 產生的 `Groth16Verifier.sol`。

### 5.3 證明產生流程（瀏覽器內）
1. 持有者 App 從本機（IndexedDB）讀取該 ME ID 全部紀錄明文。
2. 向鏈上讀取 `accOf`、`countOf`，本機重算累加器，若不一致提示「紀錄不完整，請重新同步」。
3. 向借貸池取得 `context`。
4. 以 snarkjs `groth16.fullProve` 產生證明（Web Worker，避免 UI 卡住）。
5. 送出 `borrow(...)`。

### 5.4 電路測試
- 正確性：隨機 1,000 組（筆數 0–32、正負混合、各種時間）→ 電路結果與 JS 參考實作一致（G4）。
- 健全性負面測試（每項至少 20 組，G3）：省略任一筆、調換順序、竄改 outcome/weight/t/salt、使用舊 acc、`t > now`、weight 不在集合內、`count > N` → witness 產生失敗或驗證失敗。

### 5.5 Poseidon 一致性測試
- 同一組輸入，`circomlibjs`、`poseidon-solidity`、電路三者輸出相同（Phase 0 與 CI 皆執行）。

### 5.6 資訊揭露表（G5）

| 資訊 | 簽發方 | 一般大眾（鏈上） | 借貸方 | 持有者 |
| --- | --- | --- | --- | --- |
| 紀錄類型、正負面 | 自己簽的 | ✗ | ✗ | ✓ |
| 簽發方、權重、時間 | ✓ | ✓ | ✓ | ✓ |
| 紀錄筆數 | — | ✓ | ✓ | ✓ |
| 信用分數 | ✗ | ✗ | ✗ | ✓ |
| 是否過某門檻 | ✗ | 借款交易成功即可推知 | ✓ | ✓ |
| 同一 ME ID 綁了哪些地址 | ✗ | ✓（`meIdKey` 公開） | ✓ | ✓ |

> 最後兩列是已知的隱私取捨，寫入限制（10.3）。

---

## 6. 後端服務（Node.js 20 + TypeScript + Fastify）

| 服務 | API | 說明 |
| --- | --- | --- |
| Registrar | `POST /registrar/bind-auth` `{ evmAddress, meAddress, signature }` | 驗證呼叫者持有該地址（簽訊息）→ 以 `meta-earth-js-sdk` 呼叫 `getMeIdByAddress` 或 `getMeIdBySubAccount` → `hasMeId` 為真則回傳 EIP-712 綁定簽章 |
| Vault | `POST /vault/deposit`、`GET /vault/inbox?meIdKey=` | 簽發方上傳以持有者公鑰加密的紀錄明文；持有者以錢包簽章取回 |
| Issuer helper | `POST /issuer/commitment` | 產生 salt 與 `contentCommitment`（亦可在前端計算，後端只為方便） |
| Indexer | `GET /indexer/subject/:meIdKey`、`GET /indexer/loans` | 索引 `Bound`、`Attested`、借貸事件至 SQLite |
| RPC Proxy | `POST /rpc` | 轉發至 `http://118.175.0.249:8545`，白名單方法 |

- 所有私鑰（Registrar、部署者、Demo 簽發方）只放 `.env`，**絕不提交**；提供 `.env.example`。
- Registrar 簽章金鑰與部署者金鑰分開。

---

## 7. 前端（Vite + React + TypeScript，全中文）

### 7.1 三個角色頁面
1. **持有者 App `/me`**：連接錢包 → 綁定 ME ID → 查看「我的護照」（紀錄列表、哪些即將衰減）→ 產生證明 → 前往借款。
2. **簽發方入口 `/issuer`**：申請成為簽發方 → 選擇持有者（輸入地址自動查 `meIdKey`）→ 選紀錄類型（準時繳租、活動出席、準時交件）與正負 → 簽發。內建三個 Demo 身分：「海大租屋房東」「資工系學會」「接案平台 Demo」。
3. **借貸方 `/lend`**：借款畫面清楚顯示三個檔位；「不用證明」與「出示證明」並排，抵押金額即時對比（Demo 亮點：差 3 倍）。

### 7.2 錢包
- Phase 0 決定：MetaMask 自訂網路（chain 400）是否可用；不可用則用 `meta-earth-js-sdk` 的內建錢包（匯入助記詞，僅限 Demo）。
- 地址同時顯示 `0x...` 與 `me1...`（`convert0xToMeAddress`）。

### 7.3 介面規則
- 每個鏈上動作顯示交易雜湊與「在瀏覽器查看」連結（若 ME 有區塊瀏覽器）。
- 證明產生中顯示進度與預估秒數；失敗時顯示原因（紀錄不完整、累加器已更新、時間偏移）。

### 7.4 備援模式（只在 Phase 0 判定 ME EVM 不支援 BN254 配對預編譯 0x08 時啟用）
- 後端 `ProofAttestor` 以 snarkjs 驗證證明，通過後以 EIP-712 簽 `CreditOK(meIdKey, acc, count, now, threshold, context)`；鏈上 `AttestedBackend` 驗證簽章。
- 前端、電路、合約介面皆不變，只換 `IProofBackend` 實作。
- 作品說明書必須明確寫出採用哪一種模式及原因。

---

## 8. Repo 結構

```
credpass/
├── CLAUDE.md                    # 給 Claude Code 的工作規則（見第 13 節）
├── README.md                    # 英中雙語：簡介、架構圖、一鍵啟動、測試網地址
├── docker-compose.yml           # backend + frontend + 本機 anvil（開發用）
├── .github/workflows/ci.yml     # 合約測試、電路測試、後端與前端測試、lint
├── packages/
│   ├── contracts/               # Foundry：src/ test/ script/
│   ├── circuits/                # circom：credit.circom、test/、build 腳本
│   ├── score-spec/              # SPEC.md + score.ts（JS 參考實作，單一真相來源）
│   ├── backend/                 # Fastify：registrar、vault、indexer、rpc proxy
│   ├── frontend/                # Vite React：/me /issuer /lend
│   └── eval/                    # 評測腳本：G2–G7
├── scripts/
│   ├── deploy-me-testnet.ts     # 部署全部合約並輸出 deployments/me-testnet.json
│   ├── e2e-me-testnet.ts        # 測試網完整流程，輸出交易雜湊到 docs/EVIDENCE.md
│   └── seed-demo.ts             # 建立 Demo 簽發方與示範紀錄
├── deployments/me-testnet.json
└── docs/
    ├── PROGRESS.md              # 每階段完成時更新
    ├── DECISIONS.md             # 架構決策紀錄（Phase 0 結果寫這裡）
    ├── ZK.md                    # 電路、setup、zkey 雜湊
    ├── EVALUATION.md            # 評測結果
    ├── EVIDENCE.md              # 測試網交易雜湊
    ├── SECURITY.md              # 安全檢查清單結果
    ├── DEMO.md                  # 展示腳本與備援方案
    └── 作品說明書.md             # 第 12 節大綱
```

---

## 9. 評測設計（`packages/eval`）

全部以腳本執行、可重跑；結果自動寫入 `docs/EVALUATION.md`。**不為了讓指標好看而修改門檻或測資；若結果不好，照實報告並分析原因。**

### 9.1 合約測試（Foundry）
- 單元測試：每個 external 函式的成功路徑與每個 revert 條件。
- Fuzz：`attest` 隨機序列後，`accOf` 與 JS 參考實作重算結果一致。
- Invariant：任何 `meIdKey` 的 `countOf` 只增不減；借貸池資產守恆（總存入 = 放款 + 餘額 + 沒收）。
- 覆蓋率 `forge coverage`，核心合約行覆蓋率 ≥ 90%（G7）。

### 9.2 電路測試
- 依 5.4：1,000 組正確性 + 每類 ≥ 20 組健全性負面測試。輸出混淆表。

### 9.3 端對端測試
- 本機 anvil：完整流程（綁定 → 3 個簽發方簽發 → 證明 → 良好信用借款 → 還款 → 再次證明分數上升 → 另一人違約 → 負面紀錄 → 證明失敗）。
- ME 測試網：同一流程，交易雜湊寫入 `docs/EVIDENCE.md`（G1）。

### 9.4 Sybil 對照實驗（本作品的「對照組」）
- 模擬 100 位使用者、其中 20 位為惡意（曾違約）。惡意使用者每次違約後換 k 個新錢包（k = 1, 3, 10）重新借款。
- **對照組**：信用紀錄以錢包地址為鍵（一般鏈上信譽的做法）。
- **CredPass**：紀錄以 `meIdKey` 為鍵。
- 指標：惡意使用者「以乾淨紀錄成功取得低抵押借款」的比例、借貸池壞帳金額。
- 預期：對照組 100% 洗白成功；CredPass 0%（前提是 ME ID 一人一個，此前提寫入限制）。
- 輸出圖表 `docs/figures/sybil.png`，供作品說明書使用。

### 9.5 效能量測（G6，照實報告，不設造假空間）
- 電路約束數、`zkey` 大小。
- 瀏覽器產生證明時間：N = 32，量 10 次取中位數，註明裝置型號。
- 各合約函式 Gas（`forge snapshot` + 測試網實際交易）。
- 測試網交易確認時間：20 筆取中位數與最大值。

### 9.6 評測結果表格式（寫進作品說明書）

| 指標 | 結果 | 比率 |
| --- | --- | --- |
| 電路 vs 參考實作一致 | x / 1000 | |
| 負面測試拒絕 | x / y | |
| Sybil 洗白成功率（對照組 / CredPass） | x% / y% | |
| 核心合約行覆蓋率 | | x% |
| 證明產生時間（中位數） | x 秒 | |
| 鏈上驗證 Gas | x | |

---

## 10. 風險、信任假設與限制

### 10.1 風險與對策

| 風險 | 對策 |
| --- | --- |
| ME EVM 不支援 BN254 配對預編譯 | Phase 0 實測；不支援則啟用 7.4 備援模式 |
| ME 測試網沒有公開水龍頭 | 第一天就聯繫 Meta Earth 團隊取得測試 MEC；Demo 參數縮小金額 |
| 測試網不穩或 RPC 中斷 | 本機 anvil 完整可跑；Demo 準備錄影備援；E2E 證據事先存檔 |
| 合約無法直接查 ME ID | Registrar 簽章（信任點，揭露於 10.2） |
| 冷啟動：沒有真實簽發方 | Demo 三個簽發方身分；簡報提出第一批真實簽發方（學校社團、學生宿舍、校內接案） |
| 假簽發方灌水 | 簽發方須有 ME ID + 質押 MEC + admin 審核 + 可停權沒收；限制中說明仍依賴審核 |
| 證明產生太慢 | N 可降為 16；Web Worker；預先載入 zkey |

### 10.2 信任假設（作品說明書必須寫出）
1. **Registrar**：相信後端只為確實擁有 ME ID 的地址簽綁定授權。未來若 ME 提供鏈上 ME ID 查詢（預編譯或模組），可移除此信任點。
2. **簽發方審核**：Demo 中由 admin 核准簽發方。
3. **Trusted setup**：Groth16 需要可信設置，使用公開 Powers of Tau 加隊內 contribution；正式上線需公開多方儀式。

### 10.3 限制
- 每個 ME ID 最多 32 筆紀錄（電路大小限制）；正式版需改為分段累加或遞迴證明。
- `meIdKey` 公開，同一人的多個地址可被關聯（為了「洗不掉」所做的取捨）。
- 鏈上可見紀錄筆數、簽發方與時間，借款成功本身會透露「過了某門檻」。
- 分數規則為示範用，未經信用風險專家驗證；不構成金融建議。
- 「一人一個 ME ID」依賴 ME 進階認證的嚴格程度。

---

## 11. 階段計畫（依序執行；每階段須通過驗收才進下一階段）

### Phase 0：可行性驗證（Spike）
**任務**
- [ ] 建立 monorepo 骨架、CI、`CLAUDE.md`、`.env.example`。
- [ ] 以 `meta-earth-js-sdk` 連上測試網，讀餘額、`getNetworkStatus`。
- [ ] 以 `deployEvmContract` 或 Foundry `--rpc-url http://118.175.0.249:8545` 部署 Hello 合約到 chain 400，確認 MEC 在 EVM 中的小數位數。
- [ ] 部署測試合約呼叫 `ecPairing`（0x08）、`ecAdd`（0x06）、`ecMul`（0x07）：判定 Groth16 鏈上驗證可行與否。
- [ ] 部署 `PoseidonT3/T4`，與 `circomlibjs` 比對輸出，記錄 Gas。
- [ ] 以隊員真實帳號測 `getMeIdByAddress`、`getMeIdBySubAccount`、`bindSubAccount`：確認回傳格式、測試網是否有 ME ID 資料。
- [ ] 測 MetaMask 自訂網路 chain 400 是否可簽交易。

**驗收**：`docs/DECISIONS.md` 記錄每項結果與決策（鏈上驗證 or 備援、錢包方案、MEC 小數位數、ME ID 測試方式）。

### Phase 1：分數規格與合約
- [ ] `score-spec`：SPEC.md + `score.ts` + 單元測試（含 5.1 範例）。
- [ ] 合約 4.2–4.6 全部實作，`IProofBackend` 先用 `MockBackend`。
- [ ] 9.1 測試全部通過，覆蓋率 ≥ 90%。
- [ ] 4.7 安全檢查清單逐項有測試。

**驗收**：`forge test` 全綠；`forge coverage` 達標；本機 anvil 部署腳本可跑。

### Phase 2：零知識電路
- [ ] `credit.circom` 依 5.2 實作；記錄約束數。
- [ ] Trusted setup，產生 `Groth16Verifier.sol`，接上 `Groth16Backend`（或 7.4 備援）。
- [ ] 5.4、5.5 測試全部通過（G3、G4）。
- [ ] Node 端可產生證明並在本機鏈上驗證成功。

**驗收**：`pnpm --filter circuits test` 全綠；本機鏈上驗證通過；`docs/ZK.md` 完成。

### Phase 3：後端
- [ ] Registrar（含簽訊息驗證、SDK 查詢、EIP-712 簽章）、Vault、Indexer、RPC Proxy。
- [ ] API 測試（vitest + supertest），SDK 呼叫以 mock 測試，另有一支打真實測試網的整合測試（CI 中可選擇性略過）。

**驗收**：後端測試全綠；`docker compose up` 可啟動。

### Phase 4：前端
- [ ] `/me`、`/issuer`、`/lend` 三頁，依第 7 節。
- [ ] 瀏覽器內產生證明（Web Worker）。
- [ ] 本機 anvil 上完整點過 9.3 流程。

**驗收**：Playwright E2E（本機鏈）跑通 9.3 流程。

### Phase 5：ME 測試網部署　→　**M1 可提交版**
- [ ] `deploy-me-testnet.ts` 部署並輸出 `deployments/me-testnet.json`。
- [ ] `seed-demo.ts` 建立 Demo 簽發方與紀錄。
- [ ] `e2e-me-testnet.ts` 跑完整流程，交易雜湊寫入 `docs/EVIDENCE.md`（G1）。
- [ ] README 寫清楚如何連線測試網、合約地址、如何重現。

**驗收**：以隊員的真實 ME ID 在測試網完成「綁定 → 簽發 → 證明 → 借款 → 還款」；評審照 README 可重現。

### Phase 6：評測與加分功能　→　**M2 完整版**
- [ ] 9.4 Sybil 對照實驗與圖表；9.5 效能量測。
- [ ] `docs/EVALUATION.md` 依 9.6 格式完成。
- [ ] 更正流程、簽發方質押沒收（4.3、4.4）。
- [ ] Demo Day 現場互動：「Demo Day 出席」簽發方 + QR Code 領取頁。

**驗收**：所有 G1–G7 指標有實測數字。

### Phase 7：文件與展示
- [ ] `docs/作品說明書.md`（第 12 節大綱）。
- [ ] `docs/DEMO.md`：3 分鐘展示腳本 + 現場備援方案。
- [ ] 展示影片腳本與簡報大綱。
- [ ] 第 14 節提交檢查清單全部打勾。

---

## 12. 作品說明書大綱（`docs/作品說明書.md`）

目標完整度：每個主張都有數字或證據，每個數字都說明怎麼量的、代表什麼；限制寫得和成果一樣清楚。

1. **摘要**（250–300 字）：問題 → 做法 → ME 整合 → 關鍵實測數字。
2. **創作動機與目的**
   - 動機：好紀錄帶不走、壞紀錄洗得掉、DeFi 只能超額抵押、證明信用要交出隱私。
   - 目的與可檢驗指標表（即 1.2 的表，加上「目前達成情形」欄）。
3. **前言（相關技術與產品比較）**
   - 背景：零知識證明、可驗證憑證、鏈上信譽。
   - 比較表：聯徵中心、平台評價、以錢包地址為鍵的鏈上信譽、CredPass（比較：可攜性、洗白難度、隱私、涵蓋無銀行紀錄者、是否需要信任中心機構）。
4. **作品描述與特色**
   - 系統架構圖（第 3 節）、鏈上 / 鏈下 / 電路分工表（3.2）。
   - 合約設計、分數規則、電路設計（為什麼累加器能防止隱藏負面紀錄：這是本作品最重要的設計）。
   - 資訊揭露表（5.6）。
   - ME 整合說明：ME ID、子帳戶、MEC、chain 400 部署。
   - 創新特色與評分面向對照表（0.2）。
   - 團隊分工表、開發工具表、生成式 AI 使用聲明（Claude Code 作為開發輔助；設計、實驗與數據由團隊完成與驗證）。
5. **作品成果**
   - 系統畫面（三個角色）。
   - 實際案例：小明從無信用到良好信用，抵押由 150% 降到 50%；另一位違約者換錢包後仍被拒。
   - 評測結果（9.6 表）、Sybil 對照圖、效能數據。
   - 測試網證據（交易雜湊表）。
6. **結論與建議**
   - 預期效益、應用場景（學生借貸、租屋押金、接案平台、活動免押金）。
   - 風險與對策表（10.1）、信任假設（10.2）、限制（10.3）。
   - 下一步：真實簽發方試辦、移除 Registrar 信任點、遞迴證明解除 32 筆上限、分數規則請風控專家審閱。
7. **參考文獻**：Groth16 論文、circom/snarkjs、Poseidon 論文、W3C Verifiable Credentials、ME SDK 與官方文件。

---

## 13. 給 Claude Code 的工作規則（放進 `CLAUDE.md`）

1. **每階段開始前**讀 `docs/PROGRESS.md` 與 `docs/DECISIONS.md`；**結束時**更新兩者。
2. **規格優先**：分數規則只改 `packages/score-spec`，再同步電路與前端，然後重跑 G4。
3. **測試優先**：新增合約函式或電路約束時，先寫失敗的測試。不得為了通過測試而刪測試或放寬斷言。
4. **不得提交任何私鑰、助記詞、`.env`**；Demo 金鑰只用於測試網。
5. **不得捏造數據**：`EVALUATION.md`、`EVIDENCE.md` 中的每個數字都必須來自實際執行的腳本輸出。
6. **公開輸入順序**（4.5）是合約、電路、前端的共同契約，任何修改要三處同時改並加測試。
7. **不確定 ME Network 行為時**：寫小型實驗驗證，把結果記進 `DECISIONS.md`，不要憑假設實作。
8. 程式碼註解與 commit 訊息用英文；使用者介面與 `docs/` 用繁體中文。
9. 每完成一個可運作的段落就 commit；commit 訊息說明「做了什麼、怎麼驗證」。

---

## 14. 提交檢查清單

- [ ] 全體隊員完成 ME ID 進階認證（比賽報名前提）
- [ ] 至少一項核心功能運行於 ME Network（`docs/EVIDENCE.md` 有交易雜湊）
- [ ] 評審可存取程式碼（公開 repo，或私有 repo 已加評審權限）
- [ ] README：一句話介紹、架構圖、合約地址、一鍵啟動、如何重現測試網流程
- [ ] 若沿用既有程式碼：說明原有基礎與比賽期間新增的部分
- [ ] 作品說明書、展示影片、簡報（依官方提交表單要求的格式）
- [ ] 提交前凍結版本：打 git tag（例如 `v1.0-submission`），提交表單填該 tag 或 commit hash
- [ ] Demo Day 準備：現場流程、備援錄影、觀眾互動 QR Code、測試網 MEC 足夠
