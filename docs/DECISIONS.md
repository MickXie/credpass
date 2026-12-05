# 架構決策紀錄（DECISIONS）

> 每項決策：背景 → 實驗/證據 → 決策 → 影響。Phase 0 的實測結果都在這裡。

## D-001 ME 測試網基本資訊（2026-12-04 實測）
- RPC `http://118.175.0.249:8545`：`eth_chainId` = `0x190`（**400**）、`net_version` = 400、`eth_syncing` = false。
- `web3_clientVersion`：`Version dev ()  Compiled at  using Go go1.24.11`（Go 實作，推測為 Cosmos-EVM 系）。
- `eth_gasPrice` = 7 wei、`baseFeePerGas` = 7、區塊 `gasLimit` = `0xffffffff`。
- **決策**：前端必須經後端 RPC Proxy（RPC 為 http，見 PLAN 3.1）。

## D-002 BN254 預編譯可用 → 採用 Groth16 鏈上驗證（不用備援模式）
- 實驗（`eth_call` 直接呼叫預編譯）：
  - `ecAdd(0x06)`：G + G 回傳 `0x030644e7…d3, 0x15ed738c…c4`（= 2G，正確）。
  - `ecMul(0x07)`：G × 2 回傳同上（正確）。
  - `ecPairing(0x08)`：空輸入回傳 1；`e(G1,G2)·e(−G1,G2)` 回傳 **1**、`e(G1,G2)·e(G1,G2)` 回傳 **0**（非平凡配對正確）。
  - `eth_estimateGas` 兩組配對 = 138,980（含 21,000 基本費，符合 EIP-1108 計價）。
- **決策**：`CreditProofVerifier` 預設使用 `Groth16Backend`。`AttestedBackend`（PLAN 7.4）保留實作與測試，但不部署為預設。

## D-003 ME EVM 不支援 Shanghai / Cancun opcode → `evm_version = "paris"`
- 實驗（`eth_call` 執行 initcode）：
  - `PUSH0 (0x5f)` → `invalid opcode: PUSH0`
  - `TSTORE/TLOAD (0x5d/0x5c)`、`MCOPY (0x5e)`、`BLOBBASEFEE (0x4a)` → `opcode not defined`
  - `CHAINID`、`BASEFEE`（London）正常。
- **決策**：`foundry.toml` 設 `evm_version = "paris"`；**禁止**使用 OZ `ReentrancyGuardTransient` 等需要 transient storage 的合約。snarkjs 產生的 `Groth16Verifier.sol` 也以 paris 編譯。

## D-004 Poseidon：`poseidon-solidity@0.0.5` 與 circomlibjs 一致
- `PoseidonT3`（2 輸入）25 組、`PoseidonT4`（3 輸入）16 組（含 0、1、p−1 邊界）與 circomlibjs 輸出逐一相同；
  32 筆累加器序列（混合權重 1/2/4、遞增時間）每一步 `accOf` 與 JS 參考實作相同。
- 證據：`packages/contracts/test/AttestationRegistry.t.sol` 的 `test_poseidon_matchesCircomlibjs`、`test_accumulator_matchesJsReference`；向量由 `pnpm --filter @credpass/score-spec gen:vectors` 產生。
- Gas（`forge test --gas-report`，2,195 次呼叫）：`attest` 中位數 171,656、最大 206,137（PoseidonT4 + PoseidonT3 + 儲存寫入）；測試網實測待 Phase 5。
- 註：poseidon-solidity 的 `hash` 為 `public` library 函式，部署時需連結（forge script 自動處理）。

## D-005 `apply` 為 Solidity 保留字 → 函式名稱改為 `applyAsIssuer`
- PLAN 4.3 的 `apply(string)` 無法編譯。功能不變。

## D-006 系統簽發方（借貸池）
- `CredLendPool` 沒有 ME ID 也不質押，由 admin 透過 `IssuerRegistry.registerSystemIssuer` 註冊為 tier 3（權重 4）。
- 其 `meIdKey` 記為 0；因 `IdentityRegistry.bind` 拒絕 `meIdKey = 0`，不會發生「自己簽自己」的誤判。

## D-007 借貸池簽發紀錄的 salt 為公開（已知取捨）
- 借貸池需要在鏈上計算 `contentCommitment = Poseidon3(kind, outcome, salt)`，鏈上沒有祕密，所以 salt = `keccak(pool, chainId, loanId, kind) >> 8`，並在 `PoolAttested` 事件公開。
- 影響：借貸池寫的「還款 / 違約」紀錄的正負面是公開的。但還款/違約本身在鏈上就是公開事件（`Repaid` / `Defaulted`），因此沒有額外洩漏。其他簽發方的紀錄仍保密。
- 好處：持有者不需要 Vault 就能從鏈上事件重建借貸池紀錄的明文。寫入限制（PLAN 10.3）。

## D-008 借貸池的額外規則（PLAN 未明訂，為了安全加上）
- **每個 ME ID 同時只能有一筆進行中的借款**（`activeLoanOf[meIdKey]`）：避免同一人用多個錢包並行借款。
- **紀錄已滿 32 筆時不能借款**：確保還款/違約紀錄一定寫得進去。若借款後被其他簽發方塞滿，`repay/markDefault` 仍會結算，只是發 `PoolAttestFailed` 事件（不讓簽發失敗卡住資金）。
- 抵押率檔位：`threshold = 0` → 150%；`60 ≤ threshold < 80` → 100%；`threshold ≥ 80` → 50%；`0 < threshold < 60` 拒絕。
- 會計：新增 `defaultedPrincipal`（壞帳）。`availableLiquidity = (存入 + 沒收抵押) − (提領 + 未還本金 + 壞帳)`。這是 invariant 測試抓到的 bug（原本違約後會高估可借資金）。

## D-009 Proof 格式（合約 ↔ 電路 ↔ 前端共同契約）
- 公開輸入：`[meIdKey, acc, count, now, threshold, context]`。
- `uint256[8] proof = [a0, a1, b00, b01, b10, b11, c0, c1]`，與 snarkjs `exportSolidityCallData` 輸出的順序相同（b 已是 verifier 期望的交換順序）。
- `threshold ≤ 2^32 − 1`；`|now − block.timestamp| ≤ 600`。

## D-010 Powers of Tau 改用 PSE Perpetual Powers of Tau（`ppot_0080_16.ptau`）
- PLAN 指定的 Hermez `powersOfTau28_hez_final_16.ptau`：兩個官方位置（`storage.googleapis.com/zkevm/ptau/`、`hermez.s3-eu-west-1.amazonaws.com`）2026-12-04 實測皆回 **403**。
- 改用 PSE 的 Perpetual Powers of Tau 第 80 次貢獻、2^16 版本：`https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/ppot_0080_16.ptau`（75,590,802 bytes）。這是 Hermez 儀式的延續（同一條貢獻鏈、更多參與者）。
- 電路 `--O2` 後 35,435 條約束 < 2^16，2^16 即足夠。
- 下載很慢（本機約 30 KB/s）：用 `curl.exe -L -C - -o packages/circuits/ptau/ppot_0080_16.ptau <url>` 可續傳；`setup.ts` 會檢查檔案大小。

## D-011 `meta-earth-js-sdk` 已從 npm 下架
- `npm view meta-earth-js-sdk` → `E404 Unpublished on 2026-02-12`。網路搜尋也找不到公開的 JS SDK 或 `getMeIdByAddress` 的文件。
- **決策**：Registrar 透過 `MeIdProvider` 介面查 ME ID（`packages/backend/src/meid.ts`）。
  - `MEID_PROVIDER=mock`（預設）：每個地址都有 ME ID（DID = `did:me:mock:<addr>`），`MEID_ALIASES` 可把多個地址指到同一個 DID，用來示範換錢包。
  - `MEID_PROVIDER=sdk`：原本尚未實作。**已由 D-015 的 `RestMeIdProvider` 取代**（`sdk` 保留為 `rest` 的別名）。
- 影響：M1 的硬性要求是「核心功能運行在 ME Network」，合約部署在 chain 400 即滿足；但 PLAN 0.2「ME 應用 25%」需要真實 ME ID 查詢，**這是目前最大的外部阻塞**。

## D-012 ME 測試網水龍頭、地址格式與 ME ID 查詢 API（2026-12-05 實測）
- 水龍頭：<https://www.mec.me/faucet>（zh-TW 版 `/zh-TW/faucet`）。規則：**每個地址每天 1 次、每次 2 MEC**，UTC 00:00 重置。表單＝Wallet Address、Email、Email 驗證碼；頁面另有「Testnet ME ID」分頁。
- **地址格式**：`0x…` 會被擋（顯示「ME 鏈地址格式錯誤」）。水龍頭前端（`/_next/static/chunks/pages/[language]/faucet-*.js`）的檢查是 `startsWith("me") && length === 41 && /^[a-zA-Z0-9]+$/`。`me` + 39 字元＝bech32（hrp `me`）編碼 20 bytes，因此 EVM 地址可轉成 `me1…`：`0xee7065461A129c8820D7D364A5107dCc8D7A48A1` → `me1aecx23s6z2wgsgxh6dj22yraejxh5j9prwqsr3`（41 字元，前端格式檢查通過；實際入帳待驗證）。
- 水龍頭後端 API：`https://mex0xzfdsaofficiagw1.meapi.live/faucet`，端點 `/coins/sendCode`、`/coins/claim`、`/kyc/info`、`/kyc/auth`。`/coins/claim` 需要 email 驗證碼＋人機驗證（Cloudflare Turnstile／Aliyun captcha），**無法全自動**，必須由人完成收信與驗證。
- **ME ID 查詢（D-011 的替代管道，未完全驗證）**：`GET /faucet/kyc/info?address=<0x…>` 免驗證回傳
  `{"address":…,"authLevel":"UNVERIFIED_AUTH","did":null,…}`。地址通過測試網 KYC 後 `did` 應有值（推測為 `did:me:…`）。
  這是目前找到唯一公開、免金鑰的「地址 → ME ID」查詢介面；要有已 KYC 的地址才能確認回傳格式。
- 影響：Phase 5 部署前要先用 `me1…` 格式在水龍頭領 2 MEC（每地址每天一次，8 個測試錢包要 8 次或由 deployer 轉帳）。

## D-013 Windows 上 forge 寫入 deployments 的兩個坑（2026-12-05 實測）
- **`fs_permissions` 的目錄必須先存在**：`deployments/` 是 gitignored，clone 下來沒有這個資料夾，`vm.writeJson` 會直接 revert（`path … is not allowed to be accessed for write operations`）。目前 `scripts/e2e.ts`、`scripts/dev-stack.ts` 會在部署前先建立；手動跑 `forge script` 前也要 `mkdir deployments`。
- **`DEPLOYMENTS_OUT` 用相對於 `packages/contracts` 的路徑**（例如 `../../deployments/local.json`）：Foundry 1.10.1 在 Windows 對絕對路徑（`C:\…`）也會拒絕寫入。
- **Groth16 verifier 的 bytecode metadata**：`packages/contracts/foundry.toml` 已加 `bytecode_hash = "none"`，避免 metadata 把本機絕對路徑寫進鏈上 bytecode；改後 `forge test` 仍 75 pass。

## D-014 水龍頭要選 Hub（不是 DA）；測試網節點的 gas 行為（2026-12-05 實測）
- **DA 分頁領的 MEC 不會到 EVM 帳戶**：第一次在 DA 分頁用 `me1aecx23s6z2wgsgxh6dj22yraejxh5j9prwqsr3` 領取，API 曾回 `USER_CLAIM_EMAIL_CODE_ERROR`（驗證碼過期），之後同一地址顯示「已領取」，但 `eth_getBalance`（chain 400）與 Hub REST（`/cosmos/bank/v1beta1/balances/…`）都是 0。
- **正解：選 Hub 分頁**。用同一個 `me1…` 地址在 Hub 分頁領 2 MEC，`eth_getBalance` 立刻變成 `0x1bc16d674ec80000`（= 2 MEC，18 位小數）。
  - 證實 chain 400 就是 ME Hub（`mechain_400-1`）的 EVM：`eth_blockNumber` 與 Hub `/blocks/latest` 的 height 同步（同一條鏈、同一個高度）。
  - 推測 DA 分頁發的是 DA 層代幣，不會自動跨到 Hub；文件要寫清楚「部署用 Hub 分頁」。
- **`eth_estimateGas` 不可信**：對 `IdentityRegistry.bind`（實際 98,705 gas）只回 23,196（intrinsic gas）。viem 自動估 gas 會讓交易 `OutOfGas`（status 0、gasUsed 剛好等於 gasLimit）。
  - 解法：`scripts/e2e.ts` 對非本機鏈明確指定 `gas: 1_500_000n`（gasPrice 7 wei，未用的 gas 幾乎不花錢）。
- **`eth_getTransactionReceipt` 的 gas 欄位不可信**：節點一律回報 `gasUsed = gasLimit / 2`（1,500,000 → 750,000）且 `effectiveGasPrice = 0`，即使交易成功。`docs/EVIDENCE.md` 因此標註「gas 欄位不是實際消耗量」，成本分析一律引用本機 anvil 的數字。
- 其餘 legacy 交易欄位正常：`type: 0`、`chainId 400`、`gasPrice 7`、`v` 值 0x344/0x345（EIP-155），交易可查、狀態 1。
- 部署花費：2 MEC 足夠（8 個帳號各轉 0.05 MEC + 借貸池 seed 0.3 MEC + 部署與 39 步交易，gasPrice 7 wei 下總計 < 0.1 MEC）。
  - `.env` 的 `E2E_UNIT_WEI` 已從 `1e16` 調成 `1e15`，讓 39 步流程的轉帳總額落在 2 MEC 內。

## D-015 ME ID 可以直接查節點 REST API，不需要 SDK（2026-12-05 實測）
- 來源：`meta-earth-js-sdk` 的原始碼仍在 GitHub（`openmetaearth/meta-earth-js-sdk`，最後 commit a56f3e9，2026-09-14）。`src/api/identity.ts` 的三個查詢都只是對 Cosmos REST（gRPC-gateway）發 GET；SDK 的測試網設定 `restfulUrl` 就是 `http://118.175.0.249:1317`（與本專案用的 EVM RPC 同一台）。
  | SDK 函式 | REST 路徑 |
  | --- | --- |
  | `getMeIdByAddress(me1…)` | `GET /metaearth/did/did?address=` |
  | `getMeIdByDid(did)` | `GET /metaearth/did/didInfo?did=` |
  | `getMeIdBySubAccount(me1…)` | `GET /metaearth/kyc/QuerySubAccountDidResponse?sub_account=` |
- 實測（測試網 :1317）：
  - 鏈上應用名稱 `me-hub`（`med` v2.0.18，cosmos-sdk v0.47.13、ethermint v0.22.0），network `mechain_400-1`。
  - 不存在的地址或 DID → `codespace did code 111: DID not found`；不存在的子帳號 → `failed to get DID by sub-account`。對照組假路徑 → `Not Implemented`，代表三個路徑都是真的端點。
  - `GET /metaearth/kyc/DIDs` 可列出真實 DID。以 DID `1788228745701` 測，三種查詢都回同一筆 `info`：`did`、`address`（me1 主帳號）、`pubkey`、`status = DID_STATUS_ACTIVE`、`regionId`、`kycLevel = KYC_LEVEL_TWO`、`sub_account`。
  - **`sub_account` 參數必須用 bech32（`me1…`）**：同一個子帳號用 0x 格式（`0x277c…a9b4`）查會失敗。0x 與 me1 是同一組 20 bytes 的兩種編碼，後端要先轉換。
  - 真實 DID 的主帳號公鑰是 `/cosmos.crypto.secp256k1.PubKey`（Cosmos 金鑰，不能簽 EVM 交易），EVM 錢包要以「子帳號」綁到 ME ID（`metaearth.kyc` 的 `MsgCreateSubAccount`）。
- **決策（已實作）**：`packages/backend/src/meid.ts` 的 `RestMeIdProvider`（`MEID_PROVIDER=rest`，`ME_REST_URL` 預設 `http://118.175.0.249:1317`）：0x 錢包 → bech32 `me1…`（`@scure/base`）→ 先查子帳號，查不到再查主帳號；只接受 `DID_STATUS_ACTIVE`；`meIdKey = meIdKeyFromDid("did:me:" + did)`。
  - 只有節點明確回「DID not found / failed to get DID by sub-account」才算沒有 ME ID；連線失敗、逾時（8 秒）、其他 HTTP 錯誤一律丟錯，Registrar 回 **502**，避免節點故障被誤判成「沒有 ME ID」。
  - 驗證：`test/meid.rest.test.ts` 7 個單元測試 + 2 個即時測試（`ME_LIVE=1`，對測試網：已知子帳號查到 DID 1788228745701、未使用地址回沒有 ME ID）；以 `MEID_PROVIDER=rest` 啟動真正的 server，沒有 ME ID 的錢包請求綁定得到 403。
  - 還需要：隊員真實帳號（已綁 ETH 子帳號）走一次「查到 → 簽 Bind → 鏈上綁定」的正向流程。
- 掃描：最近 319 筆交易中 316 筆是 `MsgEthereumTx`、3 筆 `metaearth.rollapp.MsgUpdateState`；熱門 EVM 合約的 bytecode 都沒有 ME ID 相關 selector，ME ID 不是 EVM 合約。

## 待決（Phase 0 尚未完成的項目，需要隊員帳號 / 測試幣）
- [x] **ME ID SDK 來源**（D-011）：不需要 SDK，直接查節點 REST API（D-015）。
- [x] **測試網 MEC**：水龍頭 Hub 分頁領到 2 MEC，EVM 餘額 `0x1bc16d674ec80000`，確認 18 位小數；合約已部署並跑完 39 步（D-014、`docs/EVIDENCE.md`）。
- [ ] **ME ID 查詢**：回傳格式已用鏈上真實 DID 驗證（D-015）；還要用隊員真實帳號（已綁 ETH 子帳號）走一次綁定。
- [ ] **MetaMask**：自訂網路 chain 400 是否可簽交易（需要瀏覽器 + 有餘額的帳號）。
