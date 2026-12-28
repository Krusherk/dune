// Verified BSC testnet (chain 97) v2 CoverPool proof records.
// Every hash below was queried directly from BSC testnet RPC for CoverPool 0x505c...aa05c.

export const BSCSCAN_TX = hash => `https://testnet.bscscan.com/tx/${hash}`
export const BSCSCAN_ADDR = addr => `https://testnet.bscscan.com/address/${addr}`
export const SOURCIFY_URL = 'https://sourcify.dev/#/lookup/0x505c12C3140202C8B9362a22C7D19eDF604aa05c'
export const BNB_FAUCET_URL = 'https://www.bnbchain.org/en/testnet-faucet'

export const V2_CONTRACTS = {
  chainId: 97,
  coverPool: '0x505c12C3140202C8B9362a22C7D19eDF604aa05c',
  token: '0xbD875FBC6048461f703691793049Da082CeF9e78',
  underlying: '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC',
  relayer: '0x5EF770010B50B002d89B408144370D312097129e',
}

export const CLAIM_ONE_PROOF = {
  claimId: 1,
  policyId: 3,
  quoteId: 3,
  holder: '0xa0BA8eBa4E63Ca4DD7551cFC5991216b32AFC0A2',
  status: 'Paid',
  quorum: '2 of 3 jurors approved',
  jurors: [
    '0x3626AF1d681225ddd0C876727F8fA9f3E10b1f31',
    '0x8d9D9c9fCEAE00858eC7DAB301f0102c7C33038e',
  ],
  steps: [
    {
      step: '01',
      label: 'Quote #3 priced on ciphertext',
      detail: '5 banded answers + cover encrypted in browser; risk score computed with zero ACL grants.',
      block: 150599250,
      time: '2026-12-25 20:29 UTC',
      tx: '0xc63590334a0786123e6f32c81418fc1e06c54dabea266ed853b9b4ddb934c7ec',
    },
    {
      step: '02',
      label: 'Policy #3 bought in 1 transaction',
      detail: 'Confidential cUSD premium pulled via single-tx buy; policy enters PendingPayment.',
      block: 150599376,
      time: '2026-12-25 20:30 UTC',
      tx: '0x33aee2b69240bc9376398d3ad654ad07242653c3bf1df0e064e795d37ad3aaef',
    },
    {
      step: '03',
      label: 'Policy #3 activated (paid-in-full proof)',
      detail: 'Relayer verified KMS-signed paidInFull = true boolean; guards against ERC-7984 zero/short transfers.',
      block: 150599409,
      time: '2026-12-25 20:31 UTC',
      tx: '0xc127fa075ab7b363a0b0542c3255e06e6369ee02f5aa21f08ca45a3ac3fdb597',
    },
    {
      step: '04',
      label: 'Claim #1 filed on Policy #3',
      detail: 'Holder submitted trigger claim on active policy without exposing answers, premium, or cover.',
      block: 150599468,
      time: '2026-12-25 20:31 UTC',
      tx: '0x6961f334bab96d45389bcbfc33739ef10f4c9b45cd1b3826e3febf47cdc67adf',
    },
    {
      step: '05',
      label: 'Juror #1 approved (1 / 2 quorum)',
      detail: 'Juror 0x3626…1f31 verified trigger event without seeing encrypted amounts.',
      block: 150617649,
      time: '2026-12-25 22:48 UTC',
      tx: '0x5432bcdd503a347fa95b3c8dfed38951e32732999eb4b1ccf5b00480357fb5d1',
    },
    {
      step: '06',
      label: 'Juror #2 approved (2 / 2) & payout executed',
      detail: 'Juror 0x8d9D…038e met quorum; encrypted cover transferred to claimant in the same tx.',
      block: 150617664,
      time: '2026-12-25 22:48 UTC',
      tx: '0xd17fc189bc438d87905623d13158ca32f6028d39ebc16da0f8d715012fc2ef13',
    },
  ],
}

export const POOL_PROOF_TXS = [
  {
    label: 'CoverPool v2 deployed',
    note: 'Sourcify exact-match verified on BSC testnet (chain 97)',
    tx: '0x8c4933cfd4f09e28242c35cdbbf4d85b041ca43bc065d99a1cb4fdb2854bd718',
  },
  {
    label: 'Pool reserve seeded (20,000 cUSD)',
    note: 'Topped up on top of initial 500 cUSD reserve',
    tx: '0x17d7282e113b461cd8e5f1080d6b3c0110ca7127606f78c21d108a838c80461e',
  },
  {
    label: 'Solvency proof finalized (SOLVENT = true)',
    note: 'Encrypted balance >= encrypted liabilities verified via KMS checkSignatures',
    tx: '0xf39b10ec51820ba1029f3822dd47d069e420ace1669d954a88ed5b97029cb3b5',
  },
]
