# Confidential mutual cover for Zama Season 6 / BNB Privacy Hackathon
Draft plan, 21 Dec 2026. Deadline 15 Jan 2027 23:59 UTC.

## One line
Get an insurance price without telling the insurer your private answers.

## Stolen from
Ensura (ETHGlobal Buenos Aires 2025, 0G track 3rd, P2P insurance from personal
details), GuardChain (Arbitrum, gig-worker mutual insurance), Azurance /
Blockshield (Chainlink). Insurance keeps winning big hackathons; zero
insurance entries found in the BNB/Zama field on 21 Dec 2026.

## Problem
Insurance needs your most private data: age, income, health, work risk.
On a public chain that data is public forever, so onchain insurance cannot
work. FHE lets the contract price you without anyone seeing the answers.

## Product (demo scope)
Mutual cover pool for gig workers / creators / freelancers.
Cover example: income interruption / tool loss, user picks cover amount.
Frame honestly: mutual cover pool on testnet, not a licensed insurer.

## User flow
1. Answer 5 banded questions (age band, income band, work type, health flag,
   prior claims) + choose cover amount. Browser encrypts everything.
2. Contract computes encrypted risk score (weighted sum) and premium tier
   (branchless select). Only the user can decrypt their premium.
3. User pays premium in confidential token into the pool. Policy stored:
   encrypted cover, encrypted score, public policy id/address/timing.
4. Anyone can run solvency check: pool balance vs total encrypted
   liabilities -> one public boolean, verified with KMS proof.
5. Claim: jury/trigger approval (demo 2-of-3 approvers, labelled mock
   attestation). Payout = encrypted cover via confidential transfer.
   Invalid/duplicate claim pays exactly 0 branchlessly (no leaking revert).

## What stays encrypted / who decrypts
- Risk answers: encrypted; only user decrypts own.
- Risk score: encrypted; NOBODY decrypts it.
- Premium: encrypted; user only.
- Cover amount: encrypted; user, claim approvers at claim time only.
- Total liabilities: encrypted aggregate; public output = solvent boolean.
- Public: addresses, policy existence, timing, solvency boolean.

## Tech
- Chain: BSC testnet (chain 97). Zama Protocol live there since 15 Dec 2026.
- Contracts: Solidity, ZamaBscConfig, @fhevm/solidity 0.14.x, Hardhat or
  Foundry Zama template. One main contract (CoverPool) + mock attestor.
- FHE ops: euint64 answers/score/premium/cover; FHE.mul by public weights,
  FHE.add, FHE.lt + FHE.select for premium tiers, FHE.le for solvency,
  FHE.allow / allowThis ACL, makePubliclyDecryptable + FHE.checkSignatures
  for the solvency boolean (same pattern as Battleship hit/miss).
- Money: ERC-7984 confidential token. No cUSDT wrapper on BSC testnet;
  use official cUSDCMock pair like other entrants. Premium in, claim out,
  amounts encrypted.
- Frontend: React + Vite + viem/wagmi, Zama relayer SDK (bscTestnet preset,
  relayer.testnet.zama.org) for input encryption + user decryption.
  Pages: Get cover (quote), My policy, Pool (solvency), Claim, How it works
  (who-decrypts-what table). Every button works; optimistic states for
  relayer latency (~20-30s encrypt reported by entrants).
- Hosting: Vercel demo, GitHub under Krusherk (same account as Season 5 =
  bonus-pool eligible).

## Submission requirements (Zama track)
Functioning app on BSC testnet, contract + frontend code, live demo site,
docs, 3-min video, X thread/article. Deadline 15 Jan 2027 23:59 UTC.
Prizes: 3,500 / 2,500 / 2,000 / 1,000 / 1,000 cUSDT + share of 10,000
cUSDT previous-season bonus pool if we win any track with Zama integrated.

## Honest limits (say them in pitch, judges will ask)
- Lying on answers: demo uses signed mock attestation ("verified answers"
  stand-in). FHE hides answers; attestation proves them. Real version:
  clinic/employer/platform attests bands without seeing the policy.
- Claims: jury-approved in demo, labelled. Real: trigger/oracle + jury.
- Regulation: mutual pool, testnet, not a licensed insurer.
- Metadata leaks: address/timing/policy existence public; premium tier can
  hint at risk band. Amounts/answers/score never public.

## Timeline
- 22 Dec: Zama workshop 11:00 CET. Contract skeleton + BSC testnet deploy.
- By 28 Dec: quote + premium + buy policy end-to-end on testnet.
- By 4 Jan: solvency boolean + claim payout end-to-end; frontend complete.
- By 10 Jan: polish, docs, README (simple, human), demo hardening.
- By 13 Jan: video + X thread drafted/shown to Jake; submit early.
- 15 Jan 23:59 UTC: deadline (buffer, not target).

## Design questions for Jake
1. Cover type: gig income interruption, tool/phone loss, health, or other?
2. ~~Name~~ **Dune** — locked by Jake 22 Dec 2026 (plain Dune, no variant,
   despite Dune Analytics collision flag).
3. Target user in pitch: gig workers, creators, freelancers, riders?
4. Claim trigger in demo: jury approval ok, or want a fake oracle trigger?
