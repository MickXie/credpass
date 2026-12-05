# ME 測試網交易證據（EVIDENCE）

> 由 `pnpm --filter @credpass/scripts e2e:testnet` 自動產生，2026-12-05T13:52:37.526Z。
> chainId 400，RPC `http://118.175.0.249:8545`，證明後端 Groth16（真證明）。ME ID 查詢：mock（D-011）。

> **gas 欄位不是實際消耗量**：ME 測試網節點（Go EVM）回報 `gasUsed = gasLimit / 2`，且 `effectiveGasPrice = 0`（本次交易一律用 `gasLimit 1,500,000`，`cast receipt` 因此顯示 750,000 與 0 手續費）。交易都成功、雜湊可查，但成本分析請看本機 anvil 的數字（`docs/E2E-LOCAL.md`、`docs/ZK.md`）。

## 如何驗證

ME 的公開瀏覽器（<https://www.explorer-testnet.me>）只索引 Cosmos 交易，**查不到 EVM 交易雜湊**。請用 RPC 直接查：

```bash
RPC=http://118.175.0.249:8545
cast chain-id --rpc-url $RPC                                  # 400
cast receipt 0x3b33c7726803ae3d865611cfbd04126ebb481f6a90a380164d78f134cc7121d1 --rpc-url $RPC   # status 1
cast call 0xe3bf200C0f5C7736dCa6048d43E968CF848db72B "availableLiquidity()(uint256)" --rpc-url $RPC   # 30000000000000000
cast call 0xe1748Caf9948D856F8c09D8ccB61dC982E40644B "meIdKeyOf(address)(uint256)" 0xA84d72B03c90BFe4adAf09f9d73503956288701a --rpc-url $RPC
```


## 合約地址

| 合約 | 地址 |
| --- | --- |
| IdentityRegistry | `0xe1748Caf9948D856F8c09D8ccB61dC982E40644B` |
| IssuerRegistry | `0xDeDbe245e5b2AFC36091053e6A7368e5857205C6` |
| AttestationRegistry | `0x12073d57494f880822f8A851767Dbf57321AD314` |
| Groth16Verifier | `0x84189beebFBBA36EFD015fb388F2682369cC67b8` |
| ProofBackend | `0x7e49f0DF0fb1BF3C8339b1A372452595c6EB679A` |
| CreditProofVerifier | `0x3B638607D7b0920CaF1774B6787Bc2C79B4214C6` |
| CredLendPool | `0xe3bf200C0f5C7736dCa6048d43E968CF848db72B` |

## 步驟（39/39 符合預期）

| # | 步驟 | 結果 | 交易雜湊 | gas 欄位 |
| --- | --- | --- | --- | --- |
| 1 | deploy 6 contracts (Groth16 backend) | ✅ pool 0xe3bf200C0f5C7736dCa6048d43E968CF848db72B |  |  |
| 2 | bind landlord -> meIdKey 4952915965… | ✅ | `0x3b33c7726803ae3d865611cfbd04126ebb481f6a90a380164d78f134cc7121d1` | 750000 |
| 3 | bind club -> meIdKey 4235424619… | ✅ | `0x02cb53bb02dd5a4167710c667bc25d0d797a899d7c4f36fa7fe6d4b0737aa9da` | 750000 |
| 4 | bind platform -> meIdKey 4459806165… | ✅ | `0x5a71a6b9b80a288d4e682a70f798a93259b6c2218ab8e4db94e33457c0275fca` | 750000 |
| 5 | bind alice -> meIdKey 2205600974… | ✅ | `0xb72d0fe6938e76ffba17c936c0ac9e6cc430d8805015ca97ae4af769a911d4fc` | 750000 |
| 6 | bind bob -> meIdKey 2069574080… | ✅ | `0x741828a7735c8972b36254f63a49e60335dc675ac748546199dd7db65556edbd` | 750000 |
| 7 | issuer apply: landlord | ✅ | `0x6160bfdfcac54e2a686d2c2560dbdba60da98ae06670d210b0055ab6f5c127ba` | 750000 |
| 8 | admin approve landlord tier 2 | ✅ | `0x4ef8e9731d22bb262d93e69781799485227935c478b2cbf571d81de1de8a5c7e` | 750000 |
| 9 | issuer apply: club | ✅ | `0xa0f1c1cf583b097d89d72671d3a7f82873b12f96883b7c1887f5a12d0a8bef46` | 750000 |
| 10 | admin approve club tier 1 | ✅ | `0xdc6bc411d076c6bc663a8700d580013ee3b655eb47d40725640febeada96c357` | 750000 |
| 11 | issuer apply: platform | ✅ | `0xf9d826fcbde17b966f9e621ba38add5e79dde12a1853c34d454c032b07d30807` | 750000 |
| 12 | admin approve platform tier 3 | ✅ | `0xba9c7449f561ccd9f02cdd53d7e2ec2f0d76d92858fb777a1f120aaf47a70061` | 750000 |
| 13 | attest landlord -> alice kind=1 + | ✅ | `0xd1b0256fdf920652f88072bcd4dea15c32f07296b8bd53cfb20da571351f55b2` | 750000 |
| 14 | attest landlord -> alice kind=1 + | ✅ | `0x1312ae772921b4cc6017ea63d77b14804e79326faee4df837330b2f9f4b483c1` | 750000 |
| 15 | attest platform -> alice kind=3 + | ✅ | `0x9d9d383b7df06a063603755da45e5c48adab27416f1e2f6b0555451019045c96` | 750000 |
| 16 | attest club -> alice kind=2 + | ✅ | `0x2a633d92778c48b6863fd35db8c3a652af67b6fcab471951b0c4dbf7cdeff965` | 750000 |
| 17 | attest landlord -> bob kind=1 + | ✅ | `0x290740c270d20ebfad5aeb0ca906b1b4a618afde424be028279ace4e1d9f4f49` | 750000 |
| 18 | attest landlord -> bob kind=1 + | ✅ | `0xfb7799a69a5469a66bd059dbc71518dfc606e4ff27463855bc0d0dcd53adc33f` | 750000 |
| 19 | attest club -> bob kind=2 + | ✅ | `0x481b23dfc5c82bf202c4e5bea979c8a13c12fa5827a10b863a1fdab240bdf809` | 750000 |
| 20 | requestContext (alice) | ✅ | `0xe34bc82748d9d9b1c68bb6c577c9410acbb668c4b58795e7e81f04657bbd743f` | 750000 |
| 21 | alice proves score >= 80 in browser-equivalent prover (holder-side score 86) | ✅ |  |  |
| 22 | alice borrow 0.01 with 0.005 collateral (no proof would need 0.015) | ✅ | `0x12ddfa70c3f9adc119035d65333bde3ef7e8141b1fafdd552ac36d6ca9687edd` | 750000 |
| 23 | alice repays -> pool writes positive record | ✅ | `0x52df93b09ce2ceb1a211492711e85370ac09d156a95622d75e462766aa121662` | 750000 |
| 24 | replaying the used proof/context is rejected | ✅ reverted: BadContext |  |  |
| 25 | requestContext (alice again) | ✅ | `0xe6b7d237e3f695ac9b24637a773c934e08304c6170a2a20b5a94a747d2032353` | 750000 |
| 26 | alice re-proves >= 80 after repayment (holder-side score 86 -> 102) | ✅ |  |  |
| 27 | alice borrows again at 50% | ✅ | `0xb7d54a3044f8493c093658af7baa04dfab0ac3f4333577ff59532e0cac240861` | 750000 |
| 28 | alice repays loan 2 | ✅ | `0xdef9898a910640f10896d25f1a50ee5921aa161a9ee4851aab302708da4aa1bb` | 750000 |
| 29 | requestContext (bob) | ✅ | `0x9642e2b140d36f12996be14f4cbc183ef11bc6db470f5bb33b5ba69368b5ac2e` | 750000 |
| 30 | bob proves score >= 60 (holder-side score 70) | ✅ |  |  |
| 31 | bob borrow 0.01 at 100% collateral | ✅ | `0xd5bffe26dca931cc2ee8740d254f383c84ac103cc9dd2b4e3b66a258d8ffcbde` | 750000 |
| 32 | anyone marks bob's overdue loan as defaulted -> negative record | ✅ | `0x82e071d8275c30806509d42df247e6888e74b7a6bc59c6d0ca7db1e7d212736a` | 750000 |
| 33 | requestContext (bob after default) | ✅ | `0xa06494c947ae522c3f74ec0e12e773a5a967e79378e80a5a38c40cba285003ba` | 750000 |
| 34 | bob cannot produce a >= 60 proof after default (holder-side score 70 -> 22) | ✅ circuit constraint fails |  |  |
| 35 | bind bob's NEW wallet (same ME ID) -> meIdKey 2069574080… | ✅ | `0xc044786690ff6febd8f4dabcd00318d5b6b5952ede763a22dd7296e1e9146b35` | 750000 |
| 36 | new wallet resolves to bob's meIdKey: true; inherited records: 4 | ✅ |  |  |
| 37 | requestContext (bob new wallet) | ✅ | `0x173ee8aea2cd9539f781f130de8a28b69c1eaf8cf723ce5abab8b64761f3f7c2` | 750000 |
| 38 | bob builds a valid-looking proof over his clean pre-default history | ✅ |  |  |
| 39 | new wallet + stale clean proof is rejected on chain | ✅ reverted: InvalidProof |  |  |

## 證明產生時間（Node，snarkjs fullProve，N=32）

- 次數 4，中位數 **3018 ms**，全部：3970, 2517, 3018, 2108 ms
- 瀏覽器內時間另行量測（Phase 4）。
