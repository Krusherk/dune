# Dune — Architecture

**Name:** Dune (plain, no variant).
**Product:** Confidential mutual income-interruption cover for people who work for themselves (freelancers, independent contractors, developers, designers, creators, couriers, tutors).
**Active deployment (v3):** `0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5` on BNB Smart Chain testnet (chain 97), Sourcify exact-match verified (superseding previous v2 deployment `0x505c12C3140202C8B9362a22C7D19eDF604aa05c` with identical frozen `CoverPool.sol` source to enable live auto-jury voting).

## One line

Get an insurance price without telling the insurer your private answers.

## End-to-end flow (v2)

```mermaid
flowchart TD
  Q1[1. Browser encrypts 5 answers + cover] --> Q2[/api/attest signs encrypted handles]
  Q2 --> Q3[CoverPool.quote prices on ciphertext<br/>Risk score gets ZERO ACL grants]
  Q3 --> Q4[Member signs free EIP-712 permit<br/>Decrypts own premium]
  Q4 --> B1[/api/fund wraps fixed 500 cUSD to member]
  B1 --> B2[Member sends 1 tx: confidentialTransferAndCall]
  B2 --> B3[Policy enters PendingPayment]
  B3 --> B4[/api/finalize submits KMS paidInFull proof]
  B4 -->|paidInFull = true| ACT[Policy Active; encrypted liabilities++]
  B4 -->|paidInFull = false| VOID[Policy Void; automatic encrypted refund]
  ACT --> C1[Member calls fileClaim]
  C1 --> C2[2-of-3 Jury calls approveClaim<br/>Sees trigger only, never amounts]
  C2 --> C3[Encrypted cover transferred in 2nd approval tx]
```

1. **Quote** — Member encrypts 5 banded answers + cover amount in the browser via `@fhevm/sdk`. `/api/attest` checks the demo credential code and signs the exact encrypted handles bound to `user + handles + nonce + expiry`. `CoverPool.quote` clamps answers/cover branchlessly, computes the encrypted risk score (weighted sum) and encrypted premium (branchless tier rate × cover). Only the member can decrypt their premium; **nobody** can decrypt the risk score.
2. **Buy (1 buyer transaction in v2)** — `/api/fund` wraps a fixed `500 cUSD` to the buyer (fixed amount prevents wrapping from leaking the premium). The buyer signs **one transaction**: `cUSD.confidentialTransferAndCall(coverPool, encryptedPremium, inputProof, encodedQuoteId)`. Because ERC-7984 transfers clamp to `min(amount, balance)` instead of reverting, the policy starts `PendingPayment`. `/api/finalize` fetches the KMS-signed `paidInFull` boolean and calls permissionless `finalizeBuy`:
   - `paidInFull == true` -> `Active`, encrypted liabilities increase.
   - `paidInFull == false` -> `Void` + automatic encrypted refund. Underpaid cover can never activate.
3. **Solvency** — Anyone calls `requestSolvencyCheck()`: the contract compares its confidential token balance against encrypted total liabilities on ciphertexts and marks **one boolean** publicly decryptable. `finalizeSolvency` verifies `FHE.checkSignatures` and stores `lastSolvent`.
4. **Claim** — Holder calls `fileClaim(policyId)`. A 2-of-3 jury approves the trigger event without seeing any amounts. Payout of the encrypted cover executes automatically inside the second juror's `approveClaim` transaction. Ineligible, expired, or duplicate claims pay `0` branchlessly.

## Who can decrypt what

| Value | Member | Pool contract | Jury | Public |
|---|---|---|---|---|
| Answers (5 bands) | own inputs only (never stored) | no | no | no |
| Risk score | **no** | **no** (zero ACL grants issued) | no | no |
| Premium | yes (own) | computes / compares | no | no |
| Cover amount | yes (own) | yes (liabilities / payout) | no | no |
| Total liabilities | no | yes | no | no |
| Pool reserve balance | no | via ERC-7984 handle | no | no |
| `SOLVENT` boolean | yes | yes | yes | **yes (public output)** |
| `paidInFull` boolean | yes | yes | yes | yes |
| Payout amount | claimant only | yes | no | no |
| Addresses, policy IDs, timing, jury votes | — | — | — | yes (metadata) |

## FHE operations used

- `FHE.fromExternal` — verifies ZK input proofs for encrypted answers and cover.
- `FHE.min` / `FHE.max` — branchless clamping (out-of-band answers price as highest risk; cover clamped to `[10, 5000]` cUSD) so clamping leaks nothing.
- `FHE.mul` + `FHE.add` — encrypted weighted risk score (max 104).
- `FHE.lt` + nested `FHE.select` — branchless premium tier selection (`200 / 350 / 550 / 800` bps).
- `FHE.div` — encrypted premium `cover * bps / 10_000`.
- `FHE.ge` / `FHE.eq` + `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` — paid-in-full verification and one-bit public solvency proof.
