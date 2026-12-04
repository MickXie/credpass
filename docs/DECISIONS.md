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

## 待決（Phase 0 尚未完成的項目，需要隊員帳號 / 測試幣）
- [ ] **測試網 MEC**：需要有餘額的部署者帳號才能部署 Hello 合約與確認 MEC 在 EVM 中的小數位數（預期 18）。
- [ ] **ME ID 查詢**：以隊員真實帳號測 `meta-earth-js-sdk` 的 `getMeIdByAddress`、`getMeIdBySubAccount`、`bindSubAccount` 回傳格式。
- [ ] **MetaMask**：自訂網路 chain 400 是否可簽交易（需要瀏覽器 + 有餘額的帳號）。
