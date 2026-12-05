# 本機端對端測試結果（E2E-LOCAL）

> 由 `pnpm --filter @credpass/scripts e2e:local` 自動產生，2026-12-05T10:34:22.108Z。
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
| 2 | bind landlord -> meIdKey 8280147250… | ✅ | `0xa9e10a5c37ba62a5f372889cf28953d19da1565660e5af03516c49553ca4a4ba` | 98705 |
| 3 | bind club -> meIdKey 5546140206… | ✅ | `0xf7356c17b053ec2cc70198cfeec754ce92a18c90e6936ff36a3527d97cd18a60` | 98705 |
| 4 | bind platform -> meIdKey 3536588725… | ✅ | `0x5a9b2124f854f298a584653fe53c2b401586f068147715cb566cb369e2f08746` | 98693 |
| 5 | bind alice -> meIdKey 1946897256… | ✅ | `0x36461e73a38a4e4f106a0ce09926b25455280e6542e2b8ffbddbb990ba5c07bc` | 98705 |
| 6 | bind bob -> meIdKey 1564889511… | ✅ | `0x5d56a52f898f5ab44e8a70180156e4bf3803fb4a41c43de2bba804dbc82c94bb` | 98705 |
| 7 | issuer apply: landlord | ✅ | `0x14577ee147edac2bfd5788e2c46974a96c76937bf2f93e8d1a4a5ee3df3ef439` | 122138 |
| 8 | admin approve landlord tier 2 | ✅ | `0xb1678fd3770a75089bf78399235f091e9e2ac80198508409a4703e4539de280a` | 53182 |
| 9 | issuer apply: club | ✅ | `0x2ab16ba87421646fa58df231f0ca3308a50ba9ddb426735cf299334d9d137832` | 122090 |
| 10 | admin approve club tier 1 | ✅ | `0x13d61b33b2f48c37162bf60d1ff900bda726571d957dcfba92193b357774af7a` | 53165 |
| 11 | issuer apply: platform | ✅ | `0x634e7c38638ef4ffbdee0de98e3b8757ecf795f52d0de98a87ae53066760e85a` | 122138 |
| 12 | admin approve platform tier 3 | ✅ | `0x12003b995a71b97186f750c6cc1feab50ed56dc53d0543fbc8dbaaca6107e8d0` | 53223 |
| 13 | attest landlord -> alice kind=1 + | ✅ | `0x42feb54b86ffec911468038306f30d46cfaf18845707b5525b8fb0f4d9859ec6` | 206504 |
| 14 | attest landlord -> alice kind=1 + | ✅ | `0x9df4542988c103a6d9cd127f6d4245c0eac843c429de6bd19102bc6f100cc835` | 172304 |
| 15 | attest platform -> alice kind=3 + | ✅ | `0xc32dbfc5da4a8130613b1698cb94ea946fe546958006593283d11ba1daed153d` | 172333 |
| 16 | attest club -> alice kind=2 + | ✅ | `0xd9896c48254057bfcdd306ab5133aca3bd2aef42a94a6cc051452c2db0b42c35` | 172275 |
| 17 | attest landlord -> bob kind=1 + | ✅ | `0x8ccac57be4c31b1abe486f13ec17ebc62796901e863dee073a4d233a41e77088` | 206504 |
| 18 | attest landlord -> bob kind=1 + | ✅ | `0x92db809c59c3533da4b83f56f9e28766add6eea8b0b775aaa615196ce4384cc8` | 172304 |
| 19 | attest club -> bob kind=2 + | ✅ | `0xe7b9526cfd39d862bbafe7cb8fc75c00228cc779af989de8d2fb42d93729e515` | 172275 |
| 20 | requestContext (alice) | ✅ | `0xdf7e1a8c3a1c48b9703a9189ef7dd0a037191e5bd50d3a997d9e5aa791be0c47` | 67514 |
| 21 | alice proves score >= 80 in browser-equivalent prover (holder-side score 86) | ✅ |  |  |
| 22 | alice borrow 10 with 5 collateral (no proof would need 15) | ✅ | `0x58bfdff96dcd9f08d990bc23e44a4a0b6018b0beaf8c8c2caf30b34bdef6455a` | 524395 |
| 23 | alice repays -> pool writes positive record | ✅ | `0xc4b876312cf19a89ca159584ff866789e922645f0291e4626b178d795920faed` | 289788 |
| 24 | replaying the used proof/context is rejected | ✅ reverted: BadContext |  |  |
| 25 | requestContext (alice again) | ✅ | `0x3bdb3d905242bd53a31dabed85bef881d09b10112ca913d106cc962f2713efae` | 50414 |
| 26 | alice re-proves >= 80 after repayment (holder-side score 86 -> 102) | ✅ |  |  |
| 27 | alice borrows again at 50% | ✅ | `0x35cbe40a20e525a88bebb4585001d789b822e066e0f02ff22a074bd118237573` | 507283 |
| 28 | alice repays loan 2 | ✅ | `0xd180c947452dcc2867d8923bbce4bb9c2e7f8114f407445785edeb84b3b7be66` | 289800 |
| 29 | requestContext (bob) | ✅ | `0x5ac1aad295767a5ac244731b74b5e9d5ed6e63f773019945dfeac8c7538d1c27` | 67514 |
| 30 | bob proves score >= 60 (holder-side score 70) | ✅ |  |  |
| 31 | bob borrow 10 at 100% collateral | ✅ | `0x41bb229f03ee7eee8b9fed84c6b8d00d1e3147ce9fb4d7c101939735286dc478` | 507341 |
| 32 | anyone marks bob's overdue loan as defaulted -> negative record | ✅ | `0x38db8e67957dcf9db0cd9e82fb0645f005cdebd7f32572c30424fe2ec6475b9a` | 325541 |
| 33 | requestContext (bob after default) | ✅ | `0x6a07cba566de68904e8d1843bfacafc604b69707df201d1a10950257698e7888` | 50414 |
| 34 | bob cannot produce a >= 60 proof after default (holder-side score 70 -> 22) | ✅ circuit constraint fails |  |  |
| 35 | bind bob's NEW wallet (same ME ID) -> meIdKey 1564889511… | ✅ | `0x8a2b8e08bef273946d63155e0ccc2c2e39604a043ace98653020f4fcdc3c5a29` | 81593 |
| 36 | new wallet resolves to bob's meIdKey: true; inherited records: 4 | ✅ |  |  |
| 37 | requestContext (bob new wallet) | ✅ | `0xe63b7a2d29b14c7e553409f3f85a0df430bcfd661a6e30651421fc44a7a43060` | 67514 |
| 38 | bob builds a valid-looking proof over his clean pre-default history | ✅ |  |  |
| 39 | new wallet + stale clean proof is rejected on chain | ✅ reverted: InvalidProof |  |  |

## 證明產生時間（Node，snarkjs fullProve，N=32）

- 次數 4，中位數 **1747 ms**，全部：2317, 1730, 1747, 1666 ms
- 瀏覽器內時間另行量測（Phase 4）。
