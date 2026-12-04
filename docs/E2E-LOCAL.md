# 本機端對端測試結果（E2E-LOCAL）

> 由 `pnpm --filter @credpass/scripts e2e:local` 自動產生，2026-12-04T16:41:09.339Z。
> chainId 31337，RPC `http://127.0.0.1:8645`，證明後端 Groth16（真證明）。ME ID 查詢：mock（D-011）。

## 合約地址

| 合約 | 地址 |
| --- | --- |
| IdentityRegistry | `0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0` |
| IssuerRegistry | `0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9` |
| AttestationRegistry | `0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9` |
| Groth16Verifier | `0x5FC8d32690cc91D4c39d9d3abcBD16989F875707` |
| ProofBackend | `0x0165878A594ca255338adfa4d48449f69242Eb8F` |
| CreditProofVerifier | `0xa513E6E4b8f2a923D98304ec87F64353C4D5C853` |
| CredLendPool | `0x2279B7A0a67DB372996a5FaB50D91eAA73d2eBe6` |

## 步驟（39/39 符合預期）

| # | 步驟 | 結果 | 交易雜湊 | gas |
| --- | --- | --- | --- | --- |
| 1 | deploy 6 contracts (Groth16 backend) | ✅ pool 0x2279B7A0a67DB372996a5FaB50D91eAA73d2eBe6 |  |  |
| 2 | bind landlord -> meIdKey 8280147250… | ✅ | `0xdda2e41bf4acb1e8876468d7087f09bc55c2f462a9c14e55f07a1e2e03e61ce2` | 98705 |
| 3 | bind club -> meIdKey 5546140206… | ✅ | `0x74fd1ab0fa15f206a2098dc0000c98180d261baf5d0a88863866bfbbdf5971d0` | 98705 |
| 4 | bind platform -> meIdKey 3536588725… | ✅ | `0xd8b5f26eececfc9912b852f290d5bb7dfe0b95da880ef42739f518042fbceaa0` | 98693 |
| 5 | bind alice -> meIdKey 1946897256… | ✅ | `0x73b42edd65ccdef367613ac4ba2f3b36f6bf19cf8bc7477df9691e8535cafcb6` | 98705 |
| 6 | bind bob -> meIdKey 1564889511… | ✅ | `0xd66cd55ea6b71bb161f5abad6698e9072f91e3564a88bf1e56daec3769c35522` | 98705 |
| 7 | issuer apply: landlord | ✅ | `0x14355ba781eb420ca109d5186e57a523218a27fb11bc3f2a6b018293462e0bfc` | 122138 |
| 8 | admin approve landlord tier 2 | ✅ | `0x652586a591a2cff6b6b70f80269bc4395582d01ea66032eb4ab1b21bfeefb365` | 53182 |
| 9 | issuer apply: club | ✅ | `0x614776f31173abbc6a7d70f594490b2ab52135a255739600c03a40ccfb4abda9` | 122090 |
| 10 | admin approve club tier 1 | ✅ | `0x2bbe6547475b3dd8b158b020df93fa85581aae39749a1a458bf598f331e0c2c2` | 53165 |
| 11 | issuer apply: platform | ✅ | `0x749f386fffc60342f496266343bdcfca166be215b2ec6935c43a92a3be296af2` | 122138 |
| 12 | admin approve platform tier 3 | ✅ | `0xf6d6d84b8e1de4cf6daac1eaa229fd0e8f5822787ed96ecfe2fcc484008b2c20` | 53223 |
| 13 | attest landlord -> alice kind=1 + | ✅ | `0xca28bd4463508ad15cc4f7caa17de8878c70e6a79886022d64bc24116c78b274` | 206504 |
| 14 | attest landlord -> alice kind=1 + | ✅ | `0x4206fe6ed0820932ffacf9367d9facbfa7dafbea9aeb51f621807286233f8cfb` | 172304 |
| 15 | attest platform -> alice kind=3 + | ✅ | `0x1c3b094be0cd1cc49476b1e301aeb1368026c21e170b864f6893739e5664b1f1` | 172333 |
| 16 | attest club -> alice kind=2 + | ✅ | `0x06d5d29435477923ea51a0777bb27be3e019856b810772d53a7103892d9950d5` | 172275 |
| 17 | attest landlord -> bob kind=1 + | ✅ | `0xb4425967b58cfb4879dc9683fc35d632432c3183df30c9536121907a60e46d5c` | 206504 |
| 18 | attest landlord -> bob kind=1 + | ✅ | `0x49ce2afffef7a3d44321a3bd9a1872eccbda9ad6e0a821b9c6fba778cb57ef85` | 172304 |
| 19 | attest club -> bob kind=2 + | ✅ | `0x568e82736e52ca4fae9137b749f327671ce549f52a5f2f33162ce5de02aec87a` | 172263 |
| 20 | requestContext (alice) | ✅ | `0x65753dc462d46e44e6ed16ebb16518429d8c0043aa4e9f8a9dbb4b7d42f6f0f9` | 67514 |
| 21 | alice proves score >= 80 in browser-equivalent prover (holder-side score 86) | ✅ |  |  |
| 22 | alice borrow 10 with 5 collateral (no proof would need 15) | ✅ | `0xd1d160614972072f8fbd16a10ee868937ee36a4045561ca7a2d5cc2d90aca359` | 524395 |
| 23 | alice repays -> pool writes positive record | ✅ | `0x7c8608e2c7bb9c354234300ae0844246f757b4f3d96bb72d0022f1250a563661` | 289788 |
| 24 | replaying the used proof/context is rejected | ✅ reverted: BadContext |  |  |
| 25 | requestContext (alice again) | ✅ | `0x277f9556a919fa524e07d16f3cbbb27ab65d199ddc4111db6713f5edbea40408` | 50414 |
| 26 | alice re-proves >= 80 after repayment (holder-side score 86 -> 102) | ✅ |  |  |
| 27 | alice borrows again at 50% | ✅ | `0xde7827dfe6b7639ccb2a4e520bbdb6c5d73e6b1e0cf99a86326ede61cb019357` | 507271 |
| 28 | alice repays loan 2 | ✅ | `0x854156af3126405fe35bf5168944cb40553a9922c368a4270ecd8e7d1ab9697e` | 289800 |
| 29 | requestContext (bob) | ✅ | `0x22edec59dea2a8989ef20dbb72387036cf1583acd39ebf08f97ccbb07c281eb9` | 67514 |
| 30 | bob proves score >= 60 (holder-side score 70) | ✅ |  |  |
| 31 | bob borrow 10 at 100% collateral | ✅ | `0x337ec034d60f2db3e8537a9b18e1770413f3f8af4a7a8afb9a4679a56e97e28b` | 507329 |
| 32 | anyone marks bob's overdue loan as defaulted -> negative record | ✅ | `0x632e0aeedf3a05f16a79d6b13316eb8a4d885cb9943b668a4bdaf4061d410821` | 325541 |
| 33 | requestContext (bob after default) | ✅ | `0xc1f1ea908be557ed104d1ae5ab685c1959c305ead8ad357807d322af7ec3122d` | 50414 |
| 34 | bob cannot produce a >= 60 proof after default (holder-side score 70 -> 22) | ✅ circuit constraint fails |  |  |
| 35 | bind bob's NEW wallet (same ME ID) -> meIdKey 1564889511… | ✅ | `0x174214d185f5110ca4306f6ca3d7810a1e72083ce21c4ddf2c4df65dec43a676` | 81605 |
| 36 | new wallet resolves to bob's meIdKey: true; inherited records: 4 | ✅ |  |  |
| 37 | requestContext (bob new wallet) | ✅ | `0x72c02009c109cae4725689bd854ede7b69fcf906ea5c4c5de8b43a9ed628900a` | 67514 |
| 38 | bob builds a valid-looking proof over his clean pre-default history | ✅ |  |  |
| 39 | new wallet + stale clean proof is rejected on chain | ✅ reverted: InvalidProof |  |  |

## 證明產生時間（Node，snarkjs fullProve，N=32）

- 次數 4，中位數 **733 ms**，全部：969, 733, 726, 648 ms
- 瀏覽器內時間另行量測（Phase 4）。
