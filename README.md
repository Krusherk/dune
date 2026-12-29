# Dune

**Get an insurance price without telling the insurer your private answers.**

- **Live app:** https://dune-two.vercel.app
- **Read-only live proof (zero wallet, zero gas):** https://dune-two.vercel.app/#/proof
- **CoverPool v3 (BNB Smart Chain testnet, chain 97):** `0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5` (previous v2 deployment: `0x505c12C3140202C8B9362a22C7D19eDF604aa05c`)
- **Source verification:** [Sourcify exact match](https://sourcify.dev/#/lookup/0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5) · [BscScan testnet](https://testnet.bscscan.com/address/0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5)
- **License:** [BSD-3-Clause-Clear](./LICENSE)

---

## Judge quickstart (5 minutes)

Testnet only. Test money only.

- **Zero-wallet path (30 seconds):** Open https://dune-two.vercel.app/#/proof to inspect the full verified v3 lifecycle of **Claim #1 / Policy #1** (quoted -> bought in 1 tx -> activated -> claim filed -> 2-of-3 jury approved -> paid) with direct BscScan testnet links and Sourcify exact-match verification.
- **Full interactive path:**
  1. Open https://dune-two.vercel.app and press **Get started**. Log in with email or wallet (Privy — wallet confirmation popups are kept ON so every signature is visible).
  2. If your wallet has `< 0.002 tBNB`, press **Get test gas (tBNB)** on the inline gas banner to receive a `0.0025 tBNB` test-gas drip (or copy your address for the [BNB Chain testnet faucet](https://www.bnbchain.org/en/testnet-faucet)).
  3. Open **Get cover**, answer the five banded questions, enter the demo proof code `DUNE-DEMO-7F3K` (wrong codes fail closed), set cover (e.g. `100`), and press **Encrypt answers & get my price**.
  4. Sign the free decryption permit to reveal your private premium (`2%–8%` of cover). Only your wallet can decrypt it.
  5. Press **Buy this policy** — **1 buyer transaction** (`confidentialTransferAndCall`). The relayer loads fixed test cUSD (`500 cUSD`, so wrapping never leaks your premium) and calls `finalizeBuy` with the KMS-signed paid-in-full proof.
  6. Open **My policy** to confirm status **Active**, file a demo claim (the auto-jury votes 2-of-3 automatically within seconds and pays out), and open **Pool** to inspect the public `SOLVENT` boolean.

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

## Verified v3 on-chain proof table (BSC Testnet, Chain 97)

All hashes below are verified on `CoverPool v3` (`0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5`), deployed from the identical frozen `CoverPool.sol` source as previous deployment v2 (`0x505c12C3140202C8B9362a22C7D19eDF604aa05c`, archived in [`deployments/v2-proof.json`](./deployments/v2-proof.json)) with live auto-jury wallets enabled. Structured JSON is in [`deployments/v3-proof.json`](./deployments/v3-proof.json).

| Step | Event / Result | Block | BscScan Testnet Proof |
|---|---|---:|---|
| Deploy CoverPool v3 | Exact-match verified on Sourcify | 151,269,315 | [`0xea707b…dd32`](https://testnet.bscscan.com/tx/0xea707b7db36783d65b0bd98836dc1519d073457df5093eb5a039bcc49275dd32) |
| Seed Pool Reserve | 20,000 test cUSD | 151,269,353 | [`0xf1561d…91d1`](https://testnet.bscscan.com/tx/0xf1561da01612f72dda9eef3d59e869cc4ccd54f44a2ef04a5c232de015c191d1) |
| Solvency Proof | `SOLVENT = true` (KMS verified) | 151,269,392 | [`0xd77f7b…bfb4`](https://testnet.bscscan.com/tx/0xd77f7b187a4b8d75611551f090890dd6e40237dafc39998c7cef77a0b0ddbfb4) |
| **Claim #1 / Policy #1 — Quote #1** | `QuoteCreated(1)` (100 cover @ 2 cUSD) | 151,270,047 | [`0xdbeab3…6908`](https://testnet.bscscan.com/tx/0xdbeab31137f40f6f8f203f091c3c5c46619c623f6906cae7b06e82d4332b6908) |
| **Claim #1 / Policy #1 — Buy (1 tx)** | `PolicyPending(1)` via `confidentialTransferAndCall` | 151,270,111 | [`0xf519b7…5afe`](https://testnet.bscscan.com/tx/0xf519b7f88ca9ee9f0406ae1061182f998fa22c310a655ed38ea46e829f225afe) |
| **Claim #1 / Policy #1 — Activate** | `finalizeBuy(1)` -> `Active` | 151,270,142 | [`0xc1072f…838e`](https://testnet.bscscan.com/tx/0xc1072f5a1787fc39d0c74e78cd2a0f65b891bdf724f3c2ed5132699726b5838e) |
| **Claim #1 / Policy #1 — File Claim** | `ClaimFiled(1)` | 151,270,155 | [`0x210c35…8244`](https://testnet.bscscan.com/tx/0x210c35bf452c8586a5f7ea57d0dd0c4f3ef41716786c874fbb7f253e21848244) |
| **Claim #1 — Auto-Jury Vote #1** | 1 / 2 quorum (`0x8Ce5…9CcF`) | 151,270,169 | [`0xb26edb…091e`](https://testnet.bscscan.com/tx/0xb26edbe3301e9a28e498e4a0ca42d20228bd7f95514b7ee66f05c4366c09091e) |
| **Claim #1 — Auto-Jury Vote #2 & Payout** | 2 / 2 quorum (`0x65AC…7AB2`) -> `Paid` | 151,270,178 | [`0xc11a30…d9c2`](https://testnet.bscscan.com/tx/0xc11a30cd343dfb1da0bf1af0047276a914f74e99d6c78314562ce4307448d9c2) |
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
