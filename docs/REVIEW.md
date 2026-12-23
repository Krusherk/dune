# Brutal self-review — is this a real build or AI slop?

Written by the builder, judged like a Zama judge. 22 Dec 2026.
Updated 22 Dec 2026 after live deployment + smoke (below).

## Live proof (22 Dec 2026)

- CoverPool deployed on BSC testnet (chain 97):
  `0x4500F031E1c6f9e8979d60bCd851be14C3d8Fe94`,
  deploy tx `0x411a42cdb158a160d21a4b5fadc60e4de61402fa54f168707cd7bb0db82a3c6b`.
  Settlement token is the official cUSDCMock; pool seeded with 500 wrapped
  cUSDCMock, smoke user with 100.
- Full smoke passed against the real relayer/KMS (all tx hashes in
  `deployments/smoke-bsc-testnet.json`): quote (all-zero answers, 100 cover)
  → user decrypted premium **2 cUSD** (tier-1 2%) → buy → paid-in-full
  boolean verified on-chain, policy Active → solvency boolean **true**,
  finalized on-chain → claim filed → 2 jury approvals → claimant decrypted
  payout **100 cUSD**. Policy status Paid.
- Source verification: DONE 22 Dec 2026. Sourcify exact match (creation and
  runtime), verified 18:09 UTC, no Etherscan key needed:
  https://sourcify.dev/#/lookup/0x4500F031E1c6f9e8979d60bCd851be14C3d8Fe94
  Sourcify also forwarded it to Etherscan/BscScan verification.
- Still mocked, unchanged: attestor (single key, signs what it is given),
  jury (keys we control), invented risk model, naive pool economics.
  Live proof fixes "does it run", not those.

## Verdict up front

The contract is a real build. The product around it is not finished, and two
parts are mocked in ways a judge will poke within a minute. If we submitted
today it would read as a strong contract demo with no product. The gap is
frontend, deployment proof, and the attestor story — not the FHE design.

## What is genuinely strong

- **Confidentiality design is not decorative.** Answers are never stored,
  the risk score has no ACL grant for anyone (test-enforced: user and owner
  decryption both fail), premium tier is selected on ciphertext, liabilities
  are ACL-locked, and the only public outputs are two booleans verified
  on-chain with KMS signatures. This is computation on ciphertext, not
  "normal app, hidden amounts".
- **The ERC-7984 short-payment trap is handled.** Most hackathon entries
  assume transfers succeed. Ours knows transfers move min(amount, balance)
  silently, so policies only activate after a verified paid-in-full boolean,
  and short payments auto-refund. A judge who knows ERC-7984 will notice.
- **Branchless everywhere it matters:** clamps, tiers, zero-pay duplicate
  claims. No revert leaks whether a balance was low or a claim was fake.
- **19 tests, all passing,** including adversarial edges (stranger claim,
  forged proof, expired policy, replayed attestation, double vote).
- **Lane is still empty** (re-checked 22 Dec: no insurance entry found in
  HackQuest/GitHub/X search scope).

## Where it is AI slop / weak

1. **The attestor is a single mock key, and the frontend needs a signer
   service.** "What stops lying?" is the first judge question. Our answer
   (attestation proves, FHE hides) is correct but currently the attestor
   proves nothing — it signs whatever handles it is given. If the demo
   attestor auto-signs, a sharp judge calls the whole risk model theatre.
   Mitigation not yet built: attestor demo flow that visibly checks something
   (e.g. signed band credential from a mock clinic page) or at minimum
   honest labelling everywhere. This is the weakest point.
2. **Jury = 3 keys we control, owner can rotate them.** Claim approval is
   centralised. Labelled, but it is still "trust us" for the payout trigger.
3. ~~No deployment proof yet.~~ Fixed 22 Dec: live on BSC testnet with
   official cUSDCMock, real-relayer smoke passed (see Live proof above).
   Source verified on Sourcify (exact match, 22 Dec).
4. **Risk model is invented.** Weights and tiers have no actuarial basis.
   Fine for a hackathon, but do not pretend otherwise in the pitch.
5. **Pool economics are naive.** No reserve ratio enforcement (solvency is
   reported, not enforced — new policies can still be sold while insolvent),
   no reinsurance, no premium refunds on expiry, no partial claims. A finance
   judge will see a demo pool, not a protocol.
6. **Two-step buy adds a tx and a failure mode** (user abandons between
   buyPolicy and finalizeBuy; policy stuck PendingPayment, premium held).
   Anyone can finalize for them, but UI must handle/resume this state.
7. **Quote spam / griefing:** free quotes, attestor is the only rate limit.
   Solvency check is permissionless and overwrites the pending handle —
   a griefer can race finalizeSolvency, though they cannot forge the result.
8. **Metadata:** policy existence + timing + jury votes are public. Premium
   tier inference is possible for the user themselves. Stated, not solved.
9. **Mock token in repo** could confuse judges if not clearly separated from
   the real cUSDCMock integration. It is labelled tests-only; keep it that way.
10. **Name, cover type, audience are defaults**, not Jake's choices yet.

## What a judge will poke, and our answers

- "Users will lie." → Attestation split; clamps bound the lie; mock labelled.
  Weakest answer today. Improve attestor demo before submission.
- "Who decides claims?" → 2-of-3 jury, no amounts visible to jurors.
  Centralised, stated.
- "What if the pool can't pay?" → Solvency boolean is public and verified;
  payout is min(cover, balance). We report insolvency, we don't prevent it.
- "Why FHE and not ZK?" → Pricing is computation over private inputs by a
  counterparty who must not see them; ZK proves statements, FHE computes
  the price. Score nobody can decrypt is the demo moment.
- "Is this insurance?" → Mutual cover pool, testnet, not licensed. Say it first.

## Must-fix before submission

1. ~~Deploy + real-relayer smoke + verified source.~~ Done 22 Dec
   (addresses/tx hashes in `deployments/`; Sourcify exact match).
2. Attestor demo that checks something visible, or ruthless honest labelling.
3. Frontend (Jake's UI ideas first) with working buttons, encrypted-state UX,
   PendingPayment resume, mobile check.
4. Consider blocking new policy activation while last solvency check is
   false/stale — cheap, makes economics look serious. (Design call for Jake:
   adds a failure mode if solvency check is never run.)
5. README shown to Jake before any GitHub push; repo under Krusherk for
   bonus-pool matching; HackQuest registration + submission by Jake.
6. 3-min video showing actual FHE mechanics (score decryption failing is a
   strong 10 seconds), X thread in Jake's voice.

## Score against judging criteria (today, backend only)

- Use case: strong. Breaks if public, empty lane.
- Confidentiality design: strong. Best part of the build.
- Functionality: live end-to-end on BSC testnet (quote → claim payout,
  real relayer). Frontend still none; source unverified on explorer.
- UX: none yet. Backend only by Jake's instruction.
- Mainnet readiness: mixed. Clean contract + tests + honest docs; mock
  attestor/jury/economics are demo-grade and labelled as such.
