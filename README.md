# Dune

Get an insurance price without telling the insurer your private answers.

Insurance needs your most private data. Age, income, health, how risky your
work is. On a public chain that data is public forever, so onchain insurance
does not work.

Dune fixes that with Zama FHE on BNB Smart Chain testnet. You answer
five questions and pick a cover amount. Everything is encrypted in your
browser. The contract works out your risk score and your premium on the
encrypted answers. Only you can decrypt your premium. Nobody can decrypt your
answers or your score. Not us, not the pool, not the contract itself.

Premiums and payouts move in a confidential token, so amounts stay hidden.
Anyone can check the pool can pay its claims. The contract reveals one
yes-or-no answer and nothing else.

Built for gig workers and freelancers who lose income when they cannot work.

Live on BNB Smart Chain testnet:
`0x4500F031E1c6f9e8979d60bCd851be14C3d8Fe94`
(deploy tx `0x411a42cdb158a160d21a4b5fadc60e4de61402fa54f168707cd7bb0db82a3c6b`).
A full run is already on-chain: quote, premium decrypted by the user (2 cUSD
on 100 cover), policy activated, pool solvency proven, claim paid out
(100 cUSD, decrypted by the claimant). Tx hashes in `deployments/`.

## How it works

1. Answer five banded questions and pick a cover amount. Encrypted locally.
2. The contract prices you on ciphertext. You decrypt your premium.
3. Pay the premium in confidential token. Your policy is active once the
   payment is verified in full. Short payments are refunded, never accepted.
4. If you cannot work, file a claim. A 2-of-3 jury approves the trigger.
   The payout lands confidentially.

## Honest limits

- Answer checking uses a mock attestor in this demo. In production a clinic,
  employer or platform would attest the bands. FHE hides answers. Attestation
  proves them.
- Claims are approved by a small jury in this demo.
- This is a mutual cover pool on testnet. It is not a licensed insurer.
- Addresses and timing are public. Amounts, answers and scores never are.

## Run it

```bash
npm install
npx hardhat test
```

Contracts in `contracts/`, tests in `test/`, design notes in `docs/`.

Wallet login uses Privy (email or wallet, embedded wallet if you have none)
on BNB Smart Chain testnet.

Built for the BNB Chain Privacy Hackathon, Zama Season 6 track.
