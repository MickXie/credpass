# CredPass — 給 Claude Code / AI agent 的工作規則

完整規格：`docs/PLAN.md`（原始執行計畫，章節編號以此為準）。

## 接手順序（每個新 agent 必做）
1. 讀 `docs/HANDOFF.md`（上一個 agent 留下的「從哪裡繼續」）。
2. 讀 `docs/PROGRESS.md` 與 `docs/DECISIONS.md`。
3. 依 `docs/PLAN.md` 第 11 節的 Phase 順序繼續。
4. **token / context 快用完前**：更新 `docs/HANDOFF.md`、`docs/PROGRESS.md`，並 commit。

## 本機環境（Windows）
- 工具在 `%USERPROFILE%\.local\bin`（forge、anvil、cast、circom），git 在 `C:\Program Files\Git\cmd`。
  若 PowerShell 找不到，先執行：`$env:Path += ";$env:USERPROFILE\.local\bin;C:\Program Files\Git\cmd"`
- 套件管理：pnpm 9（workspace）。snarkjs 0.7.5 全域安裝，也在 circuits 的 devDependencies。

## 工作規則（PLAN 第 13 節）
1. 每階段開始前讀 `docs/PROGRESS.md` 與 `docs/DECISIONS.md`；結束時更新兩者。
2. **規格優先**：分數規則只改 `packages/score-spec`，再同步電路與前端，然後重跑 G4。
3. **測試優先**：新增合約函式或電路約束時先寫失敗的測試。不得為了通過測試而刪測試或放寬斷言。
4. **不得提交任何私鑰、助記詞、`.env`**；Demo 金鑰只用於測試網。
5. **不得捏造數據**：`EVALUATION.md`、`EVIDENCE.md` 的每個數字都要來自實際執行的腳本輸出。
6. **公開輸入順序** `[meIdKey, acc, count, now, threshold, context]` 是合約、電路、前端的共同契約；要改三處同時改並加測試。
7. 不確定 ME Network 行為時：寫小實驗驗證，結果記進 `DECISIONS.md`。
8. 程式碼註解與 commit 訊息用英文；使用者介面與 `docs/` 用繁體中文。
9. 每完成一個可運作的段落就 commit；commit 訊息說明「做了什麼、怎麼驗證」。

## 常用指令
```powershell
pnpm install
pnpm --filter @credpass/score-spec test
cd packages/contracts; forge test -vv; forge coverage --report summary
pnpm --filter @credpass/circuits build   # 編譯電路 + setup
pnpm --filter @credpass/circuits test
```
