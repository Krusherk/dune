# Frontend Integration (v3 Live Implementation)

This document reflects the live v3 frontend deployed at https://dune-two.vercel.app (`frontend/`).

## Chain, Wallet & SDK

- **Network:** BNB Smart Chain Testnet (`chainId: 97`), RPC `https://bsc-testnet-dataseed.bnbchain.org`, explorer `https://testnet.bscscan.com`.
- **Wallet:** Privy (`@privy-io/react-auth`) with `embeddedWallets.showWalletUIs: true` so every user transaction and decryption signature shows an explicit confirmation popup.
- **FHE SDK:** `@fhevm/sdk` (`0.14.10`), `@fhevm/sdk/ethers` + `@fhevm/sdk/chains` (`bscTestnet` preset + Sepolia key verification).
- **Contracts (`deployments/v3-proof.json`):**
  - `CoverPool v3`: `0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5` (previous v2 deployment: `0x505c12C3140202C8B9362a22C7D19eDF604aa05c`)
  - `Confidential cUSD (ERC-7984)`: `0xbD875FBC6048461f703691793049Da082CeF9e78`
  - `Underlying Mock USD`: `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`

## Serverless API routes (`frontend/api/`)

| Route | Method | Purpose | Env var |
|---|---|---|---|
| `/api/faucet` | `POST` | Drips `0.0025 tBNB` gas when connected wallet balance is `< 0.002 tBNB` (rate-limited per address & IP, graceful fallback if unconfigured/low). | `RELAYER_PRIVATE_KEY` (fallback: `ATTESTOR_PRIVATE_KEY`) |
| `/api/attest` | `POST` | Verifies demo credential code (`DUNE-DEMO-7F3K`) and signs `pool.attestationDigest(...)`. | `ATTESTOR_PRIVATE_KEY` |
| `/api/fund` | `POST` | Wraps fixed `500 cUSD` to a wallet with an active unused quote so wrapping never leaks the premium. | `ATTESTOR_PRIVATE_KEY` |
| `/api/finalize` | `POST` | Fetches KMS public-decrypt proof for `paidInFull` and calls permissionless `CoverPool.finalizeBuy`. | `ATTESTOR_PRIVATE_KEY` |
| `/api/auto-jury` | `POST` | Demo stand-in jury: verifies an eligible pending claim on-chain and casts 2-of-3 approvals so demo claims pay out automatically. | `JUROR1_PRIVATE_KEY`, `JUROR2_PRIVATE_KEY` |

## Call sequence (v3)

1. **Gas check (`GasBanner`):** Whenever a wallet connects, the frontend checks its BSC testnet tBNB balance. If `< 0.002 tBNB`, an inline banner offers **Get test gas (tBNB)** (`POST /api/faucet`), one-click address copy, and a direct link to the BNB Chain testnet faucet.
2. **Get cover (quote):**
   - Encrypt 5 banded answers (`euint8`) + cover (`euint64`) via `fhevm.encryptValues`.
   - `POST /api/attest` with handles + proof code -> receive EIP-191 attestation signature.
   - Call `CoverPool.quote(answers, cover, inputProof, expiry, signature)`.
   - User signs one free EIP-712 decryption permit to decrypt `premium` via `userDecrypt`.
3. **Buy policy (1 buyer transaction):**
   - `POST /api/fund` with `{ user, quoteId }` loads fixed `500 cUSD`.
   - Encrypt the decrypted premium and call `cUSD.confidentialTransferAndCall(POOL, encryptedPremium, inputProof, encodedQuoteId)` — **1 buyer tx**, no `setOperator` needed.
   - `POST /api/finalize` with `{ policyId }` verifies the KMS-signed `paidInFull` proof and activates (or voids + refunds) the policy.
4. **Read-only Live Proof (`/#/proof` & `Claim` page):**
   - Zero wallet, zero gas. Displays verified v3 **Claim #1 / Policy #1** lifecycle (including auto-jury payout) with clickable BscScan testnet links and Sourcify exact-match verification.
