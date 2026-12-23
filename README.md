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
`0x505c12C3140202C8B9362a22C7D19eDF604aa05c`
(deploy tx `0x8c4933cfd4f09e28242c35cdbbf4d85b041ca43bc065d99a1cb4fdb2854bd718`).
Buying cover takes three signatures: the quote, a free signature to decrypt
your premium, and one payment transaction. A live run is already on-chain:
quote, premium decrypted by the user (2 cUSD on 100 cover), one payment
transaction, policy active. Tx hashes in `deployments/`.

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
