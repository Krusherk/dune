// Verified BSC testnet (chain 97) v3 CoverPool proof records.
// Every hash below was queried directly from BSC testnet RPC for CoverPool 0x9E3a...E8a5.
// Previous deployment (v2, identical source): 0x505c12C3140202C8B9362a22C7D19eDF604aa05c (deployments/v2-proof.json).

export const BSCSCAN_TX = hash => `https://testnet.bscscan.com/tx/${hash}`
export const BSCSCAN_ADDR = addr => `https://testnet.bscscan.com/address/${addr}`
export const SOURCIFY_URL = 'https://sourcify.dev/#/lookup/0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5'
export const BNB_FAUCET_URL = 'https://www.bnbchain.org/en/testnet-faucet'

export const V3_CONTRACTS = {
  chainId: 97,
  coverPool: '0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5',
  token: '0xbD875FBC6048461f703691793049Da082CeF9e78',
  underlying: '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC',
  relayer: '0x5EF770010B50B002d89B408144370D312097129e',
  previousV2: '0x505c12C3140202C8B9362a22C7D19eDF604aa05c',
}

// Kept as alias for backwards compatibility with existing imports.
export const V2_CONTRACTS = V3_CONTRACTS

export const CLAIM_ONE_PROOF = {
  claimId: 1,
  policyId: 1,
  quoteId: 1,
  holder: '0x7Bd5756152098302787c3aA58AE116ed2A7B0920',
  status: 'Paid',
  quorum: '2 of 3 jurors approved (auto-jury)',
  jurors: [
    '0x8Ce5CD76c532Df93a22E40bB3b7Fd0A0b5e49CcF',
    '0x65ACe908ECed4304e547D1EaCAfC44584FBe7AB2',
  ],
  steps: [
    {
      step: '01',
      label: 'Quote #1 priced on ciphertext',
      detail: '5 banded answers + cover encrypted in browser; risk score computed with zero ACL grants.',
      block: 151270047,
      time: '2026-12-29 08:30 UTC',
      tx: '0xdbeab31137f40f6f8f203f091c3c5c46619c623f6906cae7b06e82d4332b6908',
    },
    {
      step: '02',
      label: 'Policy #1 bought in 1 transaction',
      detail: 'Confidential cUSD premium pulled via single-tx buy; policy enters PendingPayment.',
      block: 151270111,
      time: '2026-12-29 08:31 UTC',
      tx: '0xf519b7f88ca9ee9f0406ae1061182f998fa22c310a655ed38ea46e829f225afe',
    },
    {
      step: '03',
      label: 'Policy #1 activated (paid-in-full proof)',
      detail: 'Relayer verified KMS-signed paidInFull = true boolean; guards against ERC-7984 zero/short transfers.',
      block: 151270142,
      time: '2026-12-29 08:31 UTC',
      tx: '0xc1072f5a1787fc39d0c74e78cd2a0f65b891bdf724f3c2ed5132699726b5838e',
    },
    {
      step: '04',
      label: 'Claim #1 filed on Policy #1',
      detail: 'Holder submitted trigger claim on active policy without exposing answers, premium, or cover.',
      block: 151270155,
      time: '2026-12-29 08:31 UTC',
      tx: '0x210c35bf452c8586a5f7ea57d0dd0c4f3ef41716786c874fbb7f253e21848244',
    },
    {
      step: '05',
      label: 'Juror #1 approved (1 / 2 quorum)',
      detail: 'Auto-jury wallet 0x8Ce5…9CcF verified trigger event without seeing encrypted amounts.',
      block: 151270169,
      time: '2026-12-29 08:31 UTC',
      tx: '0xb26edbe3301e9a28e498e4a0ca42d20228bd7f95514b7ee66f05c4366c09091e',
    },
    {
      step: '06',
      label: 'Juror #2 approved (2 / 2) & payout executed',
      detail: 'Auto-jury wallet 0x65AC…7AB2 met quorum; encrypted cover transferred to claimant in the same tx.',
      block: 151270178,
      time: '2026-12-29 08:31 UTC',
      tx: '0xc11a30cd343dfb1da0bf1af0047276a914f74e99d6c78314562ce4307448d9c2',
    },
  ],
}

export const POOL_PROOF_TXS = [
  {
    label: 'CoverPool v3 deployed',
    note: 'Identical CoverPool.sol bytecode, Sourcify exact-match verified on BSC testnet (chain 97)',
    tx: '0xea707b7db36783d65b0bd98836dc1519d073457df5093eb5a039bcc49275dd32',
  },
  {
    label: 'Pool reserve seeded (20,000 cUSD)',
    note: 'Confidential ERC-7984 reserve wrapped to CoverPool v3',
    tx: '0xf1561da01612f72dda9eef3d59e869cc4ccd54f44a2ef04a5c232de015c191d1',
  },
  {
    label: 'Solvency proof finalized (SOLVENT = true)',
    note: 'Encrypted balance >= encrypted liabilities verified via KMS checkSignatures',
    tx: '0xd77f7b187a4b8d75611551f090890dd6e40237dafc39998c7cef77a0b0ddbfb4',
  },
]
