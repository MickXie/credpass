# 合約安全檢查清單（PLAN 4.7）

每一項都對應到實際存在且通過的測試（`packages/contracts/test/`）。

| # | 項目 | 狀態 | 對應測試 |
| --- | --- | --- | --- |
| 1 | 重入：`repay`、`markDefault`、`slash`、`borrow`、`withdrawLiquidity` 使用 CEI + `ReentrancyGuard` | ✅ | `CredLendPool.t.sol::test_reentrancy_repayBlocked`、`test_reentrancy_borrowBlocked` |
| 2 | 簽章重放：EIP-712 含 nonce、deadline、chainId、合約地址；他人地址不能用 | ✅ | `IdentityRegistry.t.sol::test_revert_signatureForOtherAccount`、`test_revert_expired`、`test_domainIncludesChainAndContract`、`test_revert_alreadyBound` |
| 3 | 證明重放：同一 `context` 第二次使用被拒；他人地址使用被拒 | ✅ | `CredLendPool.t.sol::test_revert_contextReuse`、`test_revert_contextOfOtherAddress` |
| 4 | 舊狀態證明：簽發新紀錄後舊證明被拒 | ✅ | `CreditProofVerifier.t.sol::test_staleStateRejected`、`CredLendPool.t.sol::test_revert_staleProofAfterNewRecord`、`test_sybil_newWalletInheritsDefault` |
| 5 | 時間偏移：`nowTs` 超出 ±600 秒被拒 | ✅ | `CreditProofVerifier.t.sol::test_timeSkew` |
| 6 | 欄位範圍：進電路的值 < `SNARK_SCALAR_FIELD` | ✅ | `test_revert_keyOutsideField`、`test_revert_fieldOverflow`、`test_fieldRangeChecks` |
| 7 | 權限：非 admin 不能 approve/slash；停權簽發方不能簽發；不能自己簽自己 | ✅ | `IssuerRegistry.t.sol::test_revert_approve_nonAdmin`、`test_revert_slash_cases`；`AttestationRegistry.t.sol::test_revert_suspendedIssuer`、`test_revert_selfAttestation` |
| 8 | 上限：第 33 筆紀錄被拒 | ✅ | `AttestationRegistry.t.sol::test_revert_33rdAttestation` |
| 9 | 資金守恆（invariant） | ✅ | `Invariants.t.sol::invariant_poolConservesAssets`、`invariant_liquidityBacked` |

> 電路層的健全性測試（省略紀錄、竄改欄位等）在 Phase 2 補上，見 `docs/ZK.md`。
