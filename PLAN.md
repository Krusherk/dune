# Dune — Implementation Plan & Status (v3)

**Target:** Zama Developer Program Season 6 — Confidential Finance on BNB Chain (deadline 15 Jan 2027 23:59 UTC).
**One line:** Get an insurance price without telling the insurer your private answers.

## Product scope

Confidential mutual income-interruption cover for **people who work for themselves** (freelancers, independent contractors, developers, designers, creators, tutors, drivers). Honestly framed as a mutual cover pool on BNB Smart Chain testnet, not a licensed insurer.

## Completed milestones

- **Smart contract (locked & verified):** `CoverPool v3` deployed at `0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5` (chain 97) with Sourcify exact-match verification (identical frozen source to previous v2 `0x505c12C3140202C8B9362a22C7D19eDF604aa05c`, redeployed with live auto-jury wallets). Contract files under `contracts/` are frozen to preserve exact-match verification.
- **Single-tx v2 checkout:** `confidentialTransferAndCall` removes `setOperator`, paired with fixed-amount `/api/fund` (`500 cUSD`) and permissionless `/api/finalize` KMS activation.
- **Judge gas-wall fix:** Inline tBNB balance check (`< 0.002 tBNB`) + `/api/faucet` (`0.0025 tBNB` drip) + copy-address & BNB faucet fallback.
- **Read-only live proof (`/#/proof`):** Full verified BscScan proof trail for **Claim #1 / Policy #1** (Quote #1 -> 1-tx Buy -> Activation -> Claim Filed -> 2-of-3 Auto-Jury Approvals -> Payout Executed) plus `SOLVENT = true` and Sourcify verification, usable with zero wallet connection and zero gas.
- **Monad-aligned UI overhaul:** Clean geometric typography (`Plus Jakarta Sans` / `Inter` / `Roboto Mono`), exact `#FAFAFC` / `#F4F4F8` / `#E9E9F5` / `#6E54FF` palette, structured two-part cards, above-the-fold mobile hero + 2×2 stats strip, and zero non-functional UI chrome.
- **Repo hygiene:** `LICENSE` (`BSD-3-Clause-Clear`), `deployments/v3-proof.json` (plus archived `deployments/v2-proof.json`), legacy v1 label on `deployments/browser-proof.json`, and updated Mermaid architecture/sequence diagrams.
