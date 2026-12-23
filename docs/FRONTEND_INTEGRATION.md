# Frontend integration notes (for the UI phase — no UI built yet)

Jake sends UI ideas first. This file is everything the UI will need.

## Chain + SDK

- BSC testnet, chainId 97, RPC `https://bsc-testnet-dataseed.bnbchain.org`
  (or data-seed-prebsc-1-s1.binance.org:8545), explorer testnet.bscscan.com.
- `@fhevm/sdk` 0.14.10, `bscTestnet` preset (relayer
  `https://relayer.testnet.zama.org`, no API key). Ethers entry:
  `@fhevm/sdk/ethers` (`createFhevmClient`, `initFhevmRuntime`), chains from
  `@fhevm/sdk/chains`. Viem entry also exists (`@fhevm/sdk/viem`).
- Addresses: `deployments/bsc-testnet.json` after deploy (CoverPool, token,
  attestor, jurors). ABI: `artifacts/contracts/CoverPool.sol/CoverPool.json`.

## Exact call sequence

### Get cover (quote)
1. User answers 5 banded questions + cover amount.
2. `fhevm.encryptValues({ values: [5× {type:'euint8'}, {type:'euint64', cover}], contractAddress: pool, userAddress })`
   → `encryptedValues[6]`, `inputProof`. Expect ~seconds to ~30s (relayer);
   show progress state, disable double-submit.
3. POST handles to attestor endpoint (mock signer service — needs a tiny
   serverless function holding the mock attestor key; **never in frontend code**).
   It returns signature over `pool.attestationDigest(user, answerHandles,
   coverHandle, nonce, expiry)` where nonce = `pool.attestationNonce(user)`.
4. `pool.quote(answerHandles, coverHandle, inputProof, expiry, sig)` → quoteId
   from `QuoteCreated` event / `nextQuoteId()-1`.
5. Read `pool.getQuote(quoteId).premium` handle → user-decrypt (transport key
   pair + signed permit, see scripts/smoke.ts `userDecrypt`). Show premium.
   Also decrypt cover handle to show clamped cover if it differed.

### Buy
6. Token: `setOperator(pool, expiry)` once (skip if `isOperator` true).
   User needs confidential token balance first: wrap USDCMock → cUSDCMock
   (faucet/wrap steps in RESEARCH.md).
7. `pool.buyPolicy(quoteId)` → policyId, status PendingPayment.
8. `pool.getPolicy(policyId).paidInFullHandle` →
   `fhevm.decryptPublicValuesWithSignatures` → `pool.finalizeBuy(policyId,
   handlesList, abiEncodedCleartexts, decryptionProof)`.
   Status Active = covered; Void = short payment, refunded automatically.
   UI must handle both and say which happened in plain words.

### Pool solvency (public page)
9. `pool.requestSolvencyCheck()` → `pool.pendingSolvencyHandle()` →
   public-decrypt with signatures → `pool.finalizeSolvency(...)`.
   Display `lastSolvent` + `lastSolvencyAt`. Anyone can run it; button must work.

### Claim
10. Holder: `pool.fileClaim(policyId)` → claimId.
11. Jurors (separate wallets): `pool.approveClaim(claimId)` ×2 → payout executes.
12. Claimant decrypts `pool.getClaim(claimId).payout` handle + token balance.

## UX rules from Jake (standing)

- Every button works; nothing that looks tappable is decorative.
- Plain words first: problem before features. No AI-slop copy.
- Encrypted-state UX is judged: show "encrypting…", "only you can see this",
  explorer links proving amounts are ciphertext handles.
- Fast: optimistic states around relayer latency; never block the whole page.
- Mobile-first check at 390px + desktop screenshots before calling it done.

## Pages implied by backend (Jake decides design)

Get cover / My policy / Pool solvency / Claim / How it works
(who-decrypts-what table from ARCHITECTURE.md).

## SDK choice update

Use **`@zama-fhe/sdk` 3.9.2** for the frontend (official documented path,
`bscTestnet` preset, no relayer API key), not the low-level `@fhevm/sdk`
used in scripts/smoke.ts. Pin exact versions. Set short operator expiries.
USDCMock mint is permissionless: UI funding flow is mint → approve → wrap.
