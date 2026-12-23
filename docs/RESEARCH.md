# Research — Zama on BSC testnet, verified 22 Dec 2026

## Hackathon terms (verified)

- BNB Chain Privacy Hackathon, online 15 Dec 2026 – **15 Jan 2027 23:59 UTC**,
  9 tracks, $65k base prizes. Judging ends 22 Jan 2027.
  Sources: https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon ·
  https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain ·
  https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes
- Zama track: 10,000 cUSDT, up to 5 winners (3,500/2,500/2,000/1,000/1,000).
  Submission: functioning app on BSC testnet, contract + frontend code, live
  demo website, docs, 3-min video, X thread/article. Register/submit on HackQuest.
- Judging: use case (breaks if public?), confidentiality design (what stays
  encrypted, who decrypts), functionality end-to-end on BSC testnet, UX of
  encrypted state, mainnet readiness.
- Bonus pool: separate 10,000 cUSDT for previous-season submitters who win any
  track with a Zama-integrated project, matched by **same GitHub account**
  (Krusherk). No extra application.

## Crowding re-check (22 Dec 2026)

No insurance / mutual-cover / underwriting entry found. Searched: web queries
for insurance+Zama/BNB hackathon terms, HackQuest-indexed projects,
GitHub-indexed repos, X via Monid free tier. Closest adjacents: LayakSeal
(MSME credit eligibility from encrypted revenue), QuietCircle (rotating
savings). Lane clear **within searched scope**; unsubmitted builds invisible.
Top entries ship proof: live addresses, tx hashes, test counts, honest limits.

## Zama Protocol on BSC testnet (chain 97)

- Live since 15 Dec 2026, mainnet planned Q1 2027:
  https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem
- Stack that works (verified by compiling/testing here + multiple live entrants):
  `@fhevm/solidity` **0.14.9** (`ZamaBscConfig` in
  `@fhevm/solidity/config/ZamaConfig.sol`, also answers on local 31337),
  Hardhat **3** + `@fhevm/hardhat-plugin-v3` 0.14.2, `@fhevm/sdk` 0.14.10,
  viem 2.x, solc 0.8.27, evmVersion cancun.
  Note: `@fhevm/solidity` latest tag is 0.13.4; 0.14.9 is the `next` tag and
  is what BSC entrants use. Old Battleship stack (0.11.1 / relayer-sdk 0.4.x /
  Hardhat 2) does **not** have BSC config — do not reuse it here.
- Official template: https://github.com/zama-ai/fhevm-hardhat-template
  (Hardhat 3 + Viem + Ignition). We scaffolded our own config instead of
  copying it; plugin API from the `@fhevm/hardhat-plugin-v3` npm README.
- SDK preset `bscTestnet` (`@fhevm/sdk/chains`): relayer
  `https://relayer.testnet.zama.org` (no API key), gateway chain 10901,
  ACL `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`,
  KMS verifier `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`,
  coprocessor `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08`.
  Verified live on chain 97 via eth_getCode (proxy code present) 22 Dec.
- OpenZeppelin confidential contracts (ERC-7984) pin `@fhevm/solidity`
  0.11.1 — incompatible with 0.14.9. We use a minimal ERC-7984 interface
  against Zama's deployed token instead of importing OZ.

## Confidential token (verified on-chain 22 Dec)

- **cUSDCMock** (ERC-7984): `0xbD875FBC6048461f703691793049Da082CeF9e78`
  name "Confidential USDC (Mock)", 6 decimals — read directly from chain 97.
- **USDCMock** (underlying ERC-20): `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`,
  6 decimals. Flow used by live entrants: mint USDCMock → approve → `wrap()`
  on cUSDCMock → `setOperator(pool)` → confidential transfers. Unwrap:
  `unwrap` → public-decrypt proof → `finalizeUnwrap`.
- Address cross-checked across independent live entries (CipherOdds,
  Confidential Creator Payroll, Veil, SealedRate) + on-chain name/decimals.
  No cUSDT wrapper on BSC testnet; cUSDCMock is the settlement token.
- ERC-7984 semantics that shaped the design: transfers move
  `min(amount, balance)` branchlessly and return the amount actually moved.
  Callers must verify the returned handle (our paid-in-full boolean).

## tBNB faucet reality

Official BNB Chain faucet: 0.3 tBNB/day but requires 0.002 BNB on BSC
mainnet in the receiving wallet. QuickNode/Chainstack similar gates.
No-login faucets exist but are captcha-gated and small. Fresh deployer
`0x3626AF1d681225ddd0C876727F8fA9f3E10b1f31` currently holds 0 tBNB —
deployment is blocked until Jake faucets it (or sends tBNB from a wallet
that can). Keys are in gitignored `.env` (0600), never personal wallets.

## Patterns adopted from strong FHE apps (learned, not copied)

- ACL discipline: `allowThis` + `allow(user)` on every stored handle;
  re-grant after every reassignment; transient allowance for token calls.
- Public decrypt + `FHE.checkSignatures` before trusting any cleartext
  on-chain (paid-in-full, solvency).
- Branchless `FHE.select` instead of reverting on encrypted conditions.
- Proof-first submission style: live addresses, tx hashes, test counts,
  honest limits stated up front.

## Addendum from official-docs research stream

- Official testnet apps page confirms the token pair:
  https://docs.zama.org/protocol/addresses/testnet/apps.md (cUSDCMock +
  USDCMock + Wrappers Registry 0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43).
  `USDCMock.mint(address,uint256)` is permissionless (simulated on-chain);
  `rate()=1`. No token faucet needed, only tBNB for gas.
- **Recommended frontend SDK is `@zama-fhe/sdk` 3.9.2** (+ react-sdk),
  `bscTestnet` preset from `@zama-fhe/sdk/chains`, `sdk.encrypt`,
  `sdk.decryption.decryptValues/decryptPublicValues`. The `@fhevm/sdk`
  0.14.10 low-level client we use in scripts/smoke.ts is entrant-verified
  live on BSC but not the documented path — UI phase should use
  `@zama-fhe/sdk` and pin exact versions (4.0 alphas already exist).
- HCU limits: 20M/tx, 5M sequential depth. Our quote tx (5 answers +
  premium) is well inside; never loop over policies on-chain.
- Operator grants are all-or-nothing until expiry — UI should set short
  `until` values, not far-future, for real users.
