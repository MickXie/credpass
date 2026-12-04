# CredPass 信用分數規格（單一真相來源）

> 電路（`packages/circuits/circuits/credit.circom`）、前端、評測都必須與本文件及 `src/score.ts` 逐位一致。
> **修改規則必須同時更新：本文件、`src/score.ts`、電路，並重跑 G4（電路 vs JS 1,000 組比對）。**

## 1. 常數

| 名稱 | 值 | 說明 |
| --- | --- | --- |
| `N` / `MAX_ATTESTATIONS` | 32 | 每個 ME ID 最多紀錄數（電路大小） |
| `BASE` | 50 | 基礎分 |
| `NEG_MULTIPLIER` | 3 | 負面紀錄倍率 |
| `DAY` | 86400 | 秒 |
| 衰減門檻 | 90 / 180 / 365 天 | 見 3 |
| tier → weight | 1→1、2→2、3→4 | 合約 `IssuerRegistry` 同一張表 |
| `SNARK_SCALAR_FIELD` | 21888242871839275222246405745257275088548364400416034343698204186575808495617 | BN254 純量域 |

## 2. 紀錄（attestation）

每筆紀錄的明文（持有者保管）：

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `kind` | uint（< 2^32） | 紀錄類型（見 5） |
| `outcome` | 0 或 1 | 0 = 負面，1 = 正面 |
| `salt` | 248-bit 隨機數 | 讓承諾值無法被猜出 |
| `weight` | 1、2、4 | 簽發時由合約依簽發方 tier 寫入 |
| `t` | uint64 秒 | 簽發時的 `block.timestamp`，由合約寫入 |

承諾與累加器（Poseidon 為 circomlib 版本，BN254）：

```
contentCommitment = Poseidon3(kind, outcome, salt)        // 簽發方鏈下計算
leaf              = Poseidon3(contentCommitment, weight, t) // 合約計算
acc_0 = 0
acc_{i+1} = Poseidon2(acc_i, leaf_i)                       // 合約依序累加
```

## 3. 分數

```
對每一筆紀錄 i（0 <= i < count）：
  要求 t_i <= now
  age_i   = now - t_i
  decay_i = 4 if age_i < 90 天
            2 if age_i < 180 天
            1 if age_i < 365 天
            0 otherwise
  c_i     = weight_i * decay_i
  outcome_i = 1 → pos += c_i
  outcome_i = 0 → neg += c_i * 3
score = BASE + pos - neg            （可為負）
過門檻：BASE + pos >= neg + threshold
```

邊界：`age = 90 天整` 屬於 `decay = 2`（嚴格小於）。

範例：3 筆 tier 2 正面紀錄（皆 90 天內）→ pos = 3 × 2 × 4 = 24 → score = 74 ≥ 60。

數值上限：pos、neg 最大 32 × 4 × 4 × 3 = 1536，threshold 限制 < 2^32，電路以 64-bit 比較即安全。

## 4. 證明公開輸入（順序是共同契約）

```
[0] meIdKey  [1] acc  [2] count  [3] now  [4] threshold  [5] context
```

## 5. 紀錄類型 `kind`

| kind | 名稱 |
| --- | --- |
| 1 | 準時繳租 |
| 2 | 活動出席 |
| 3 | 準時交件 |
| 4 | 借款還款（CredLendPool 自動簽發） |
| 5 | 借款違約（CredLendPool 自動簽發） |
| 6 | Demo Day 出席 |
| 100 | 更正（CORRECTION，M2） |

`kind` 只影響顯示；分數只看 `outcome`、`weight`、`t`。
