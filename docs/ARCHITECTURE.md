# Dune — architecture (backend)

Name **Dune** (locked by Jake, 22 Dec 2026 — plain Dune, no variant). Cover type default:
**gig income interruption** for gig workers / freelancers. Both are one-line
changes (copy + constants), not architecture.

## One line

Get an insurance price without telling the insurer your private answers.

## Flow

1. **Quote** — worker encrypts 5 banded answers + cover amount in the browser.
   A (mock) attestor signs the exact encrypted handles. `CoverPool.quote`
   clamps answers/cover branchlessly, computes encrypted risk score
   (weighted sum) and premium (branchless tier rate × cover). Only the worker
   can decrypt the premium.
2. **Buy** — worker `setOperator(pool)` on the confidential token, then
   `buyPolicy` pulls the premium. ERC-7984 transfers move
   `min(amount, balance)` without reverting, so the policy starts
   `PendingPayment`; `finalizeBuy` verifies the KMS-signed paid-in-full
   boolean on-chain. Paid in full → `Active`, liabilities increase.
   Short → `Void` + automatic refund. Underpaid cover can never activate.
3. **Solvency** — anyone calls `requestSolvencyCheck`: contract compares pool
   token balance vs total encrypted liabilities on ciphertexts and makes
   **one boolean** publicly decryptable. `finalizeSolvency` records it after
   `FHE.checkSignatures` verification.
4. **Claim** — holder files; 2-of-3 jury approves the trigger event (jurors
   see no amounts); payout of the encrypted cover executes in the approval
   tx. Ineligible/duplicate/expired claims pay exactly 0 branchlessly.

## Who can decrypt what

| Value | Worker | Pool contract | Jury | Public |
|---|---|---|---|---|
| Answers | own inputs only (never stored) | no | no | no |
| Risk score | **no** | **no** (no ACL grant issued) | no | no |
| Premium | yes (own) | computes/pulls | no | no |
| Cover amount | yes (own) | yes (payout/liabilities) | no | no |
| Total liabilities | no | yes | no | no |
| Pool balance | no | via token handle | no | no |
| Solvent boolean | yes | yes | yes | **yes (only public output)** |
| Paid-in-full boolean | yes | yes | yes | yes |
| Payout amount | claimant | yes | no | no |
| Addresses, policy existence, timing, jury votes | — | — | — | yes (metadata) |

The score row is the strongest claim and it is test-enforced: decryption
attempts by the user and by the owner both fail, because `quote` never calls
`FHE.allow`/`allowThis` on the score handle. It is stored only as a commitment.

## FHE operations used, and why

- `FHE.fromExternal` — verify ZK input proofs for answers + cover.
- `FHE.min` clamps — out-of-band answers price as riskiest band; cover clamped
  to [10, 5,000]. No reverts, so clamping leaks nothing.
- `FHE.mul` by public weights + `FHE.add` — encrypted risk score.
- `FHE.lt` + nested `FHE.select` — premium tier chosen on ciphertext; chain
  never learns the tier.
- `FHE.div` by public 10,000 — premium = cover × bps / 10,000.
- `FHE.eq` + `makePubliclyDecryptable` + `checkSignatures` — paid-in-full and
  solvency booleans, KMS-verified on-chain before state changes.
- `FHE.le` — solvency comparison on ciphertexts.
- `FHE.select(asEbool(eligible), cover, 0)` — branchless zero-pay.
- `allowTransient(token)` — token can use premium/payout handles for one tx
  without a permanent ACL grant.

## Risk model (public weights, encrypted answers)

Answers (higher = riskier): age band 0–4 (w4), income irregularity 0–4 (w5),
work risk 0–4 (w6), health flag 0–2 (w10), past claims 0–3 (w8). Score 0–104.
Premium per 30-day term: score <25 → 2.00% of cover; <50 → 3.50%; <75 →
5.50%; else 8.00%. Weights/rates are constants in `CoverPool.sol` — changing
the model is a redeploy, by design (no owner can reprice live policies).

## Trust points / honest limits

- **Attestor is mock.** In this deployment one key signs answer handles.
  Production: clinic/employer/platform attests bands. FHE hides answers;
  attestation proves them. Without a real attestor, users can lie to lower
  premiums — the contract only bounds the lie (clamps + max tier).
- **Jury is 3 named keys, owner-rotatable.** Trigger verification is human.
  Production: parametric trigger/oracle + jury appeal.
- **Owner is a single key** (attestor/juror rotation only; cannot move funds,
  reprice, or decrypt anything).
- **Mutual pool, testnet, not a licensed insurer.** Pool can be insolvent if
  claims exceed seeding — solvency boolean makes that visible, it does not
  prevent it. Claim payout is `min(cover, pool balance)` via ERC-7984.
- **Metadata leaks:** addresses, timing, policy/claim existence, jury votes,
  premium tier can be inferred if cover is known and premium observed by the
  user themselves. Amounts/answers/score never public.
- **Quote griefing:** quotes are free; attestor signature is the rate limit.

## Stack

- BSC testnet (chain 97), `ZamaBscConfig`, `@fhevm/solidity` 0.14.9
- Hardhat 3 + `@fhevm/hardhat-plugin-v3` 0.14.2 + `@fhevm/sdk` 0.14.10 (mock
  coprocessor locally; same contract deploys to BSC testnet)
- Money: ERC-7984 confidential token (official cUSDCMock on BSC testnet;
  `MockConfidentialToken` locally, tests only)
- Tests: `npx hardhat test` — 19 passing at time of writing
