# Dune

Get an insurance price without telling the insurer your private answers.

Live demo: https://dune-two.vercel.app
Contract (BNB Smart Chain testnet, chain 97):
`0x505c12C3140202C8B9362a22C7D19eDF604aa05c`
Source verified on Sourcify (exact match).

## Judge quickstart (5 minutes)

Testnet only. Test money only. You need a small amount of tBNB for gas
for two transactions. The quote and buy steps need it. Decrypting your
premium is a free signature, not a transaction.

1. Open https://dune-two.vercel.app and press **Get started**. Log in
   with email or wallet (Privy). An embedded wallet is created if you
   have none. The app is on BNB Smart Chain testnet.
2. Press **Get cover**. Answer the five questions. Enter the demo proof
   code shown on the page: `DUNE-DEMO-7F3K`. A wrong code is rejected
   and nothing is signed.
3. Set cover to **100**. Press **Encrypt answers & get my price**.
   Approve the quote transaction.
4. Press reveal / decrypt when asked and sign the free message. Only
   your wallet can read the premium. On the recorded run, cover 100
   priced at **2 cUSD**. Your price depends on your answers: 2% to 8%
   of cover, so 100 cover prices between 2 and 8 cUSD.
5. Press **Buy this policy**. Approve one transaction. A relayer loads
   free test dollars and finalises the paid-in-full proof, so there are
   no extra signatures. Three signatures in total: quote, free decrypt,
   buy.
6. Open **My policy**. The policy should show as active. Open **Pool**
   to see the solvency yes-or-no.
7. Claim, if you test it: open **File a claim** and submit. A 2-of-3
   jury must approve before payout. The jury keys are held by the team
   in this demo, so a claim you file will wait for jury approval. The
   recorded claim run is in `deployments/`: approved, payout decrypted
   by the claimant at 100 cUSD.

If a step stalls, check tBNB balance first, then reload and check
**My policy** before retrying a buy.

## The problem

A freelancer bills clients project by project. A designer takes contracts
month to month. A developer, a driver, a courier, a creator, a tutor: the
work is real, but nobody pays them when they cannot do it. When they stop,
the income stops the same day. There is no employer sick pay. There is no
salary at the end of the month. Two weeks off work can mean rent is not paid.

Insurance is built for exactly this risk. But insurance has a second problem:
to price a policy, an insurer asks for the most private data a person has.
Age. Income. Health. How risky the work is. Past claims. In the normal
system you hand that data to a company and trust it to keep the data safe and
use it fairly.

Putting insurance on a public blockchain makes that problem worse, not
better. Everything written to a public chain is public forever. If your
answers are on-chain in plain form, anyone can read them: other insurers,
employers, lenders, strangers. If your premium is public, anyone who knows
the pricing table can work backwards to your risk. If your payout is public,
anyone can see when you claimed and how much you got.

So on-chain insurance has been stuck between two bad options:

1. Keep the data off-chain with a company, and trust the company. Then the
   chain adds little.
2. Put the data on-chain, and give up privacy to get cover.

Dune is built to remove that choice. The contract prices you, takes your
payment, holds the pool, checks it can pay, and pays claims — and at no
point does it, or anyone else, see your answers, your risk score, or your
amounts.

## What Dune is

Dune is a mutual cover pool for income interruption, built for people who
work for themselves — freelance, contract, or app work. Members pay premiums into one pool. When a member cannot
work and a claim is approved, the pool pays the cover amount the member
bought.

Cover runs for 30 days. You choose cover from 10 to 5,000 test dollars.
Your premium is 2% to 8% of the cover amount, depending on your risk tier.

It runs on BNB Smart Chain testnet with Zama FHE (fully homomorphic
encryption). FHE lets a contract compute on encrypted values and produce an
encrypted result, without decrypting the inputs. That one property is what
the whole design stands on.

## A walkthrough

Say you work for yourself — freelance, contract, or app work — and you want
500 of cover for the next 30 days.

1. **You answer five questions.** Age band, income steadiness, work risk,
   health flag, past claims. The questions ask for bands, not exact values:
   "25–34", not your date of birth. "Uneven", not your income. One health
   flag, not your medical records.
2. **Your browser encrypts the answers.** Encryption happens on your device,
   before anything is sent. What leaves your browser is ciphertext. The
   answers themselves never leave your device in readable form.
3. **The contract prices the ciphertext.** Inside the contract, the
   encrypted answers are combined into an encrypted risk score, and the
   score is mapped to an encrypted premium. The contract does this maths
   without decrypting anything. It does not learn your answers. It does not
   learn your score. It does not learn your premium.
4. **Only you read your price.** The premium is encrypted to your wallet.
   You sign a free message — not a payment — and your premium decrypts on
   your device. If it is, say, 20 for 500 of cover, you are the only person
   who knows that number. Someone watching the chain sees that a quote
   happened. They do not see the price, and they cannot work backwards from
   the price to your answers, because they never get the price.
5. **You pay in one transaction.** The premium moves in cUSD, a confidential
   token (ERC-7984) where balances and transfer amounts are encrypted. The
   contract checks, on ciphertext, that the amount you paid equals the
   premium it quoted. The only thing that becomes public is one yes-or-no:
   paid in full, or not. If you pay short, the policy is void and the money
   is refunded. A short payment is never quietly accepted.
6. **Your policy is active.** What the public can see: a policy exists, its
   status, and when it started. What the public cannot see: your cover
   amount, your premium, your answers, your score.
7. **If you cannot work, you file a claim.** A jury checks that the trigger
   happened — that you actually could not work. The jury does not see your
   answers or your amounts; it is checking an event, not your private data.
   Two of three jurors must approve. On approval, the pool pays your full
   cover amount in confidential token. The payout amount stays encrypted.

That is the whole flow. Three signatures from you: the quote transaction,
the free signature that decrypts your premium, and the one payment
transaction. Everything else — funding test dollars, finalising the
paid-in-full proof — is handled for you.

## The part most insurance cannot show: proof the pool can pay

A cover pool is only worth buying from if it can pay when claims come. In
normal insurance you trust the company's reports. On-chain, the usual way to
prove solvency is to publish the reserves and the total cover owed — but
publishing those numbers would leak the size of the pool and, over time,
information about members' policies.

Dune does it differently. The pool's reserves and its total liabilities are
kept encrypted. Anyone can ask the contract to check, on ciphertext,
whether reserves cover liabilities. The contract publishes exactly one bit:
solvent, yes or no. The reserves stay hidden. The liabilities stay hidden.
The answer is still verifiable by anyone, at any time, without trusting us.

The same pattern runs through the design: wherever the public needs an
answer, the contract reveals the answer and nothing behind it.

- Paid in full? Yes or no. The amount stays encrypted.
- Can the pool pay? Yes or no. The reserves stay encrypted.
- What is my premium? Only the buyer can decrypt it.
- What were my answers? Nobody can decrypt them. Not the pool, not the
  jury, not us, not the contract itself.

## What is public and what is not

Public:

- That a quote, policy, or claim exists, and its status and timing.
- Wallet addresses taking part.
- The paid-in-full yes-or-no for each policy.
- The pool solvency yes-or-no.

Never public:

- Your five answers.
- Your risk score.
- Your premium.
- Your cover amount.
- Your payout amount.
- The pool's reserves and total liabilities.

Addresses and timing are public, as on any public chain. Dune does not hide
that you use it. It hides what you told it and what you paid and received.

## How the pieces fit

- **CoverPool contract** (`contracts/CoverPool.sol`) holds the encrypted
  quotes, policies, claims, reserves, and liabilities. It computes risk
  scores and premiums on ciphertext, verifies payment in full on ciphertext,
  runs the solvency check, and pays approved claims.
- **cUSD confidential token** (ERC-7984, Zama's cUSDCMock on BSC testnet)
  carries premiums and payouts with encrypted amounts. Payment uses
  `confidentialTransferAndCall`, so buying is one transaction: the transfer
  and the policy creation happen together, and if anything about the quote
  is invalid the whole transaction reverts and no money moves.
- **Attestor.** FHE hides answers, but something still has to check the
  answers are true. In this demo the attestor first checks a demo
  credential proof code and refuses to sign without it (wrong code, no
  signature), then signs the encrypted answers. In production this role belongs to whoever already
  knows the facts: a clinic for the health flag, a platform for income
  steadiness, an employer or licensing body for work type. The attestor
  signs the encrypted answers. It does not need to publish them, and the
  contract only checks the signature.
- **Jury.** Claims are approved by a 2-of-3 jury in this demo. The jury
  verifies the trigger event. It never sees answers or amounts.
- **Relayer.** Two steps are permissionless and reveal nothing private:
  funding a buyer with a fixed amount of test dollars, and finalising the
  paid-in-full proof. A relayer does both, so the buyer does not sign extra
  transactions for them. The funding amount is fixed, so it cannot leak the
  premium.
- **Frontend** (`frontend/`) encrypts answers in the browser, decrypts the
  premium for the buyer, and shows pool status. Wallet login uses Privy:
  email or wallet, with an embedded wallet created if you have none, on BNB
  Smart Chain testnet.

## Proof it runs

A full run is already on-chain on BSC testnet, through the live site:

- Quote created from encrypted answers.
- Premium decrypted by the buyer only: 2 cUSD on 100 cover.
- One payment transaction via `confidentialTransferAndCall`.
- Paid-in-full verified, policy active.
- Claim approved by the jury, payout decrypted by the claimant: 100 cUSD.

Transaction hashes are in `deployments/`. The contract source is verified on
Sourcify with an exact match, so what you read in `contracts/` is what is
deployed.

## Honest limits

- This is a mutual cover pool on testnet, with test money. It is not a
  licensed insurer, and no real funds are involved.
- Answer checking uses a demo credential gate in this demo: the attestor
  verifies a proof code before signing and rejects wrong codes. The
  encryption and pricing are real; the checking of answers is not yet
  connected to a real clinic, platform, or employer.
- The pool is seeded with 20,500 test cUSD, cover per policy is capped at
  5,000, and if a solvency proof ever says no, the app pauses new quotes
  and buys until the pool is topped up and re-proven. Enforcing that gate
  inside the contract is the production step.
- Claims are approved by a small jury in this demo. A production version
  needs a wider, accountable way to verify triggers.
- Addresses and timing are public. Dune protects answers and amounts, not
  participation.
- Premium tiers are simple bands (2%–8%). Real pricing needs real loss data,
  which a testnet demo does not have.

## Where this goes

The design does not depend on gig work specifically. Any cover where the
pricing inputs are private and the payout should stay private fits the same
shape: health cover priced on encrypted health bands, crop cover priced on
encrypted farm data, device cover, travel cover. The pattern is the same
each time — encrypt the inputs, price on ciphertext, reveal only the
yes-or-no answers the public actually needs, and let the buyer be the only
person who ever sees their own price.

## Docs and API

Design notes:

- [Architecture](docs/ARCHITECTURE.md) — contract, token, attestor, jury,
  relayer, and how they fit.
- [Frontend integration](docs/FRONTEND_INTEGRATION.md) — encryption,
  decryption, and wallet flow in the browser.
- [Research](docs/RESEARCH.md) — what was checked before building.
- [Review](docs/REVIEW.md) — known weak points, stated plainly.
- [UI review](docs/UI_REVIEW.md) — interface checks.

Serverless API (`frontend/api/`). Keys stay server-side. None of these
endpoints receives a readable answer or amount.

- `POST /api/attest` — body: `user`, `answers` (five encrypted handles),
  `cover` (encrypted handle), `expiry`, `proofCode`. Checks the demo
  proof code first. Wrong code: `403`, no signature. Right code: signs
  the digest the contract verifies, bound to user, handles, nonce, and
  expiry. Returns `signature` and `expiry`.
- `POST /api/fund` — body: `user`, `quoteId`. Checks the quote belongs
  to the user, is unused, and has not expired. Wraps a fixed 500 test
  dollars to the user. The amount is fixed so it cannot leak the
  premium. Returns `funded` and the transaction hash.
- `POST /api/finalize` — body: `policyId`. Reads the public
  paid-in-full boolean with its KMS proof and calls `finalizeBuy`.
  Anyone can call this. It learns the yes-or-no and nothing else.
  Returns policy `status` and the transaction hash.

## Run it

```bash
npm install
npx hardhat test
```

21 tests cover quoting, one-transaction buying, short-payment refund,
wrong-payer revert, claim approval and payout, and the solvency check.

Contracts in `contracts/`, tests in `test/`, design notes in `docs/`,
deployment records in `deployments/`.

Built for the BNB Chain Privacy Hackathon, Zama Season 6 track.
