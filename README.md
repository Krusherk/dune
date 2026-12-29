# Dune

**Get an insurance price without telling the insurer your private answers.**

- **Live app:** https://dune-two.vercel.app
- **Read-only live proof (zero wallet, zero gas):** https://dune-two.vercel.app/#/proof
- **CoverPool v2 (BNB Smart Chain testnet, chain 97):** `0x505c12C3140202C8B9362a22C7D19eDF604aa05c`
- **Source verification:** [Sourcify exact match](https://sourcify.dev/#/lookup/0x505c12C3140202C8B9362a22C7D19eDF604aa05c) · [BscScan testnet](https://testnet.bscscan.com/address/0x505c12C3140202C8B9362a22C7D19eDF604aa05c)
- **License:** [BSD-3-Clause-Clear](./LICENSE)

---

## Judge quickstart (5 minutes)

Testnet only. Test money only.

- **Zero-wallet path (30 seconds):** Open https://dune-two.vercel.app/#/proof to inspect the full verified v2 lifecycle of **Claim #1 / Policy #3** (quoted -> bought in 1 tx -> activated -> claim filed -> 2-of-3 jury approved -> paid) with direct BscScan testnet links and Sourcify exact-match verification.
- **Full interactive path:**
  1. Open https://dune-two.vercel.app and press **Get started**. Log in with email or wallet (Privy — wallet confirmation popups are kept ON so every signature is visible).
  2. If your wallet has `< 0.002 tBNB`, press **Get test gas (tBNB)** on the inline gas banner to receive a `0.0025 tBNB` test-gas drip (or copy your address for the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet)).
  3. Open **Get cover**, answer the five banded questions, enter the demo proof code `DUNE-DEMO-7F3K` (wrong codes fail closed), set cover (e.g. `100`), and press **Encrypt answers & get my price**.
  4. Sign the free decryption permit to reveal your private premium (`2%–8%` of cover). Only your wallet can decrypt it.
  5. Press **Buy this policy** — **1 buyer transaction** (`confidentialTransferAndCall`). The relayer loads fixed test cUSD (`500 cUSD`, so wrapping never leaks your premium) and calls `finalizeBuy` with the KMS-signed paid-in-full proof.
  6. Open **My policy** to confirm status **Active**, and **Pool** to inspect the public `SOLVENT` boolean.

---

## Why Dune exists

People who work for themselves — freelancers, independent contractors, developers, designers, creators, tutors, drivers — have no employer sick pay. When work stops, income stops the same day.

Traditional insurance requires handing over deeply personal facts (age, income stability, work risk, health history, prior claims) and trusting a company to guard them. Putting insurance on a public blockchain makes that worse: plaintext answers and premiums leak forever to employers, lenders, and competitors.

Dune removes that trade-off. **CoverPool** prices your policy, collects your premium, tracks encrypted pool liabilities, proves solvency, and executes claim payouts — without anyone ever seeing your answers, your risk score, or your amounts.

---

## Technical edge (what FHE enforces on-chain)

1. **Un-decryptable risk score (zero ACL grants):** `CoverPool.quote` computes the weighted risk score on ciphertexts and **never calls `FHE.allow` or `FHE.allowThis`** on the score handle. Neither the buyer, nor the pool owner, nor any juror can decrypt the risk score.
2. **ERC-7984 zero/short-transfer trap protection:** Confidential ERC-7984 transfers clamp to `0` instead of reverting when a buyer lacks balance. Dune never activates cover blindly: `onConfidentialTransferReceived` / `buyPolicy` marks the policy `PendingPayment`, compares actual pulled amount against required premium on ciphertexts, and requires a KMS-signed `paidInFull` boolean in `finalizeBuy`. Short payments automatically `Void` and refund; underpaid cover can never activate.
3. **One-bit public solvency proof:** Anyone can trigger `requestSolvencyCheck()` to compare encrypted pool reserves against encrypted total liabilities and reveal **only one public boolean** (`SOLVENT`), verified on-chain via `FHE.checkSignatures`.

---

## Architecture & user flow

### System architecture

```mermaid
flowchart LR
  User["Self-employed member<br/>(Browser + Privy wallet)"]
  SDK["@fhevm/sdk<br/>Client-side FHE encryption"]
  Attest["/api/attest<br/>Mock credential verifier"]
  Faucet["/api/faucet & /api/fund<br/>tBNB gas drip + fixed 500 cUSD"]
  Finalize["/api/finalize<br/>Permissionless KMS finalizer"]
  Pool["CoverPool v2 (BSC Testnet 97)<br/>0x505c…aa05c"]
  Token["Confidential cUSD (ERC-7984)<br/>0xbD87…9e78"]
  Jury["2-of-3 Jury<br/>Trigger check only (no amounts)"]
  KMS["Zama FHEVM KMS<br/>Public decrypt proofs"]

  User --> SDK --> Attest --> Pool
  User --> Faucet --> Token
  User -- "1-tx confidentialTransferAndCall" --> Token --> Pool
  Pool -- "paidInFull / SOLVENT handle" --> KMS --> Finalize --> Pool
  Jury -- "approveClaim (2 of 3)" --> Pool --> Token
```

### Policy & claim lifecycle

```mermaid
sequenceDiagram
  participant U as Member (Browser)
  participant A as /api/attest & Relayer
  participant C as CoverPool v2 (Chain 97)
  participant K as Zama KMS
  participant J as 2-of-3 Jury

  U->>U: Encrypt 5 answers + cover (euint8[5], euint64)
  U->>A: POST handles + demo proof code
  A-->>U: EIP-191 attestation signature
  U->>C: quote(answers, cover, proof, expiry, sig)
  Note over C: Risk score computed with ZERO ACL grants
  U->>U: Free EIP-712 permit -> decrypt own premium
  A->>U: Load fixed 500 cUSD (prevents amount leakage)
  U->>C: 1-tx buy via confidentialTransferAndCall
  Note over C: Policy enters PendingPayment
  K->>A: KMS signature for paidInFull boolean
  A->>C: finalizeBuy(policyId, proof) -> Active (or Void + refund)
  U->>C: fileClaim(policyId)
  J->>C: approveClaim x2 (sees trigger only, never amounts)
  C->>U: Encrypted cover transferred automatically
```

---

## Verified v2 on-chain proof table (BSC Testnet, Chain 97)

All hashes below are verified on `CoverPool v2` (`0x505c12C3140202C8B9362a22C7D19eDF604aa05c`). Structured JSON is in [`deployments/v2-proof.json`](./deployments/v2-proof.json).

| Step | Event / Result | Block | BscScan Testnet Proof |
|---|---|---:|---|
| Deploy CoverPool v2 | Exact-match verified on Sourcify | 150,145,939 | [`0x8c4933…d718`](https://testnet.bscscan.com/tx/0x8c4933cfd4f09e28242c35cdbbf4d85b041ca43bc065d99a1cb4fdb2854bd718) |
| Seed Pool Reserve | +20,000 test cUSD (total 20,500) | — | [`0x17d728…461e`](https://testnet.bscscan.com/tx/0x17d7282e113b461cd8e5f1080d6b3c0110ca7127606f78c21d108a838c80461e) |
| Solvency Proof | `SOLVENT = true` (KMS verified) | — | [`0xf39b10…b3b5`](https://testnet.bscscan.com/tx/0xf39b10ec51820ba1029f3822dd47d069e420ace1669d954a88ed5b97029cb3b5) |
| Smoke Policy #1 | 100 cover @ 2 cUSD, 1-tx buy -> Active | — | [Quote](https://testnet.bscscan.com/tx/0xd05aa2499ea97c1050ba6007b310b0e4deaa2b7a91c6ec6e4560736a8cd10ffc) · [Buy](https://testnet.bscscan.com/tx/0xb7e02ea70f49757cd6e402c8fa62d0fcb75b7fc1d4b9acde540a83b496526cb9) · [Finalize](https://testnet.bscscan.com/tx/0x2129520f1ca22441faa81caf561657c0b5335113918f283e30a02f2ffadfa563) |
| **Claim #1 / Policy #3 — Quote #3** | `QuoteCreated(3)` | 150,599,250 | [`0xc63590…c7ec`](https://testnet.bscscan.com/tx/0xc63590334a0786123e6f32c81418fc1e06c54dabea266ed853b9b4ddb934c7ec) |
| **Claim #1 / Policy #3 — Buy (1 tx)** | `PolicyPending(3)` | 150,599,376 | [`0x33aee2…aaef`](https://testnet.bscscan.com/tx/0x33aee2b69240bc9376398d3ad654ad07242653c3bf1df0e064e795d37ad3aaef) |
| **Claim #1 / Policy #3 — Activate** | `PolicyActivated(3)` (paid-in-full KMS proof) | 150,599,409 | [`0xc127fa…b597`](https://testnet.bscscan.com/tx/0xc127fa075ab7b363a0b0542c3255e06e6369ee02f5aa21f08ca45a3ac3fdb597) |
| **Claim #1 / Policy #3 — File Claim** | `ClaimFiled(1, 3)` | 150,599,468 | [`0x6961f3…7adf`](https://testnet.bscscan.com/tx/0x6961f334bab96d45389bcbfc33739ef10f4c9b45cd1b3826e3febf47cdc67adf) |
| **Claim #1 / Policy #3 — Juror #1** | `ClaimApproved(1, 0x3626…1f31, 1)` | 150,617,649 | [`0x5432bc…b5d1`](https://testnet.bscscan.com/tx/0x5432bcdd503a347fa95b3c8dfed38951e32732999eb4b1ccf5b00480357fb5d1) |
| **Claim #1 / Policy #3 — Juror #2 & Payout** | `ClaimApproved(1, 0x8d9D…038e, 2)` + `ClaimExecuted(1, 3)` | 150,617,664 | [`0xd17fc1…ef13`](https://testnet.bscscan.com/tx/0xd17fc189bc438d87905623d13158ca32f6028d39ebc16da0f8d715012fc2ef13) |

*(Legacy v1 deployment `0x4500…Fe94` records remain archived in `deployments/browser-proof.json` and are explicitly labeled as v1.)*

---

## Honest limits (stated plainly)

- **Mutual cover pool on testnet, not a licensed insurer.** No real money is held or moved.
- **Mock credential attestor:** `/api/attest` checks a demo proof code (`DUNE-DEMO-7F3K`) before signing encrypted handles. Production replaces this gate with a real verifier (clinic, platform, or employer attesting bands).
- **Demo 2-of-3 jury:** Three team-held juror wallets approve trigger events. Jurors never see answers, risk score, premium, or payout amounts.
- **Demo auto-jury:** `/api/auto-jury` is a demo stand-in for an independent jury. After an eligible claim is filed, it casts two of the team-held juror approvals so the 2-of-3 threshold is reached and the claim pays out within about a minute, with no manual voting. It only votes on existing, eligible, unpaid claims, and it is rate-limited per connection, per claimant and per claim. The juror keys live only in encrypted Vercel env vars. `approveClaim` takes just the claim id, so the jury still never sees the cover or payout amount. In production the votes would come from independent jurors.
- **Public metadata:** Wallet addresses, policy existence, timing, jury votes, and the solvency boolean are public on-chain. Answers, scores, premiums, cover amounts, and payouts are never public.

---

## Running locally

```bash
# Contract tests (Hardhat + FHEVM mock)
npm install
npx hardhat test

# Frontend (Vite + React)
cd frontend
npm install
npm run dev
```

Serverless endpoints in `frontend/api/`:
- `POST /api/attest` — verifies demo proof code and signs the encrypted quote digest (`ATTESTOR_PRIVATE_KEY`).
- `POST /api/fund` — wraps fixed `500 cUSD` to a wallet with a valid unused quote (`ATTESTOR_PRIVATE_KEY`).
- `POST /api/finalize` — fetches KMS proof for `paidInFull` and calls permissionless `finalizeBuy` (`ATTESTOR_PRIVATE_KEY`).
- `POST /api/faucet` — drips `0.0025 tBNB` when a wallet has `< 0.002 tBNB` (`RELAYER_PRIVATE_KEY` or `ATTESTOR_PRIVATE_KEY`).
