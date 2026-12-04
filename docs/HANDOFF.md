# 交接文件（HANDOFF）— 給下一個接手的 AI agent

> 最後更新：2026-12-04，Phase 1 完成、Phase 2 即將開始。
> **每個 agent 在 token / context 快用完前都要更新這份文件並 commit。**

## 0. 先讀這些
1. `CLAUDE.md`（工作規則、環境）
2. `docs/PLAN.md`（完整規格，章節編號以此為準）
3. `docs/PROGRESS.md`、`docs/DECISIONS.md`（已做的事與理由）

## 1. 環境（Windows 11，PowerShell 5.1）
```powershell
$env:Path += ";$env:USERPROFILE\.local\bin;C:\Program Files\Git\cmd"
```
- 已安裝：Node 24、pnpm 9.15.9、git 2.56、forge/anvil/cast 1.10.1、circom 2.2.3、snarkjs 0.7.5（全域）、Python 3.12。
- 沒有 Docker（Phase 3 的 `docker compose` 需要另外安裝 Docker Desktop，要先問使用者）。
- Foundry 函式庫在 repo 根目錄 `lib/`（git submodule：forge-std、openzeppelin-contracts v5.1.0）；poseidon-solidity 由 pnpm 裝在 `packages/contracts/node_modules`。
- PowerShell 小陷阱：`H`、`R` 等單字母是內建 alias，自訂函式要用 Verb-Noun 名稱。forge 輸出到 stderr 會被 PowerShell 標成 NativeCommandError，不代表失敗，看 `Suite result` / `Compiler run successful`。

## 2. 目前狀態
- Phase 0：除了「需要真實帳號 / 測試 MEC」的三項，其他都完成（見 PROGRESS）。
- Phase 1：完成。`cd packages/contracts; forge test` → 71 tests pass。
- 本機部署：
  ```powershell
  cd packages/contracts
  Start-Process anvil -ArgumentList '--port','8545','--silent' -WindowStyle Hidden
  $env:DEPLOYER_PRIVATE_KEY='0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'  # anvil 公開測試金鑰
  $env:REGISTRAR_ADDRESS='0x70997970C51812dc3A010C7d01b50e0d17dc79C8'
  $env:PROOF_BACKEND='mock'; $env:POOL_SEED_WEI='100000000000000000000'
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
  ```

## 3. 下一步（依序）
### Phase 2：電路（PLAN 5.2–5.5）
1. 建 `packages/circuits`：`package.json`（name `@credpass/circuits`，devDeps：circomlib、snarkjs、circom_tester 或自寫 witness 測試、vitest）。
2. `circuits/credit.circom`，N=32，公開輸入順序 `[meIdKey, acc, count, now, threshold, context]`（D-009）。
   - 用 circomlib `Poseidon(3)`、`Poseidon(2)`、`LessThan(64)`、`GreaterEqThan(64)`、`IsZero`/`IsEqual`。
   - `active[i] = i < count`（用 LessThan(6) 比 i 與 count，並約束 count ≤ 32）。
   - 累加器：`a[i+1] = a[i] + active[i] * (Poseidon(a[i], leaf[i]) - a[i])`；`a[N] === acc`。
   - weight ∈ {1,2,4}：`(w-1)(w-2)(w-4) === 0`（拆成兩個二次約束）。
   - decay：用三個 `LessThan(64)` 比 age 與 90/180/365 天，decay = 1·lt365 + 1·lt180 + 2·lt90（lt90 ⊂ lt180 ⊂ lt365，所以 4/2/1/0）。
   - inactive 項的 t 可以任意，但要把它們的貢獻乘以 active；`t[i] <= now` 只在 active 時強制（或要求 inactive 項填 t=now）。
   - `GreaterEqThan(64)(BASE + pos, neg + threshold) === 1`；threshold 要 Num2Bits(32) 範圍檢查。
   - `meIdKey`、`context` 用 `x*x` 加入約束。
3. `scripts/build.ps1` 或 node 腳本：compile → 下載 `powersOfTau28_hez_final_16.ptau`（若約束 > 65536 改 17）→ groth16 setup → contribute → export vkey → `snarkjs zkey export solidityverifier` 到 `packages/contracts/src/generated/Groth16Verifier.sol`（**改 pragma 為 0.8.24 或保持 ^0.8.0，並確認以 paris 編譯**）。下載 ptau 前要記錄檔名、來源、大小。
4. 測試：G4（1,000 組隨機 vs `@credpass/score-spec`）、G3 負面測試每類 ≥ 20 組；把結果寫進 `docs/ZK.md`。
5. 合約整合測試：用 snarkjs 產生真證明的 fixture（JSON），`Groth16Backend` 在 forge 裡驗證成功 → 補上 Groth16Backend 覆蓋率。

### Phase 3 以後
照 PLAN 第 11 節。後端用 Fastify + viem（EIP-712 簽章），前端 Vite + React + viem/wagmi。

## 4. 需要使用者 / 隊員提供的東西（沒有就先跳過，不要捏造）
- 有測試 MEC 的部署者私鑰（放 `.env`，絕不 commit）。
- 隊員真實 ME ID 帳號，測 `meta-earth-js-sdk`。
- 是否安裝 Docker Desktop。
- GitHub repo（要推上去才有 CI；目前只有本機 git）。

## 5. 已知注意事項
- `deployments/local.json` 是本機產物，不必 commit。
- 借貸池的 salt 是公開的（D-007），這是刻意的取捨。
- 比賽期限：BEACON 2026-12-06、HARBOR 2026-12-21。使用者表示會由多個 agent 持續接手直到完成。
