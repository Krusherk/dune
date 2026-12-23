// Finalize relayer (Vercel serverless). finalizeBuy is permissionless and
// the paid-in-full boolean is publicly decryptable with a KMS proof that
// cannot be forged, so a relayer can activate/void the policy and the user
// never signs it. Relayer learns only the public boolean, never amounts.
import { Contract, JsonRpcProvider, Wallet } from 'ethers'

const POOL = process.env.POOL_ADDRESS || '0x505c12C3140202C8B9362a22C7D19eDF604aa05c'
const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet-dataseed.bnbchain.org'
const ABI = [
  'function getPolicy(uint256) view returns (address,uint256,bytes32,bytes32,bytes32,uint64,uint64,uint8)',
  'function finalizeBuy(uint256,bytes32[],bytes,bytes)',
]

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const key = process.env.ATTESTOR_PRIVATE_KEY
  if (!key) return res.status(503).json({ error: 'Relayer not configured' })
  const { policyId } = req.body || {}
  if (!Number.isInteger(policyId) || policyId < 1) {
    return res.status(400).json({ error: 'Bad finalize request' })
  }
  try {
    const provider = new JsonRpcProvider(RPC, 97)
    const relayer = new Wallet(key, provider)
    const pool = new Contract(POOL, ABI, relayer)
    const policy = await pool.getPolicy(policyId)
    if (Number(policy[7]) !== 1) return res.status(200).json({ status: Number(policy[7]), already: true })

    const sdk = await import('@fhevm/sdk/ethers')
    const chains = await import('@fhevm/sdk/chains')
    sdk.setFhevmRuntimeConfig({})
    await sdk.initFhevmRuntime()
    const sepoliaProvider = new JsonRpcProvider('https://ethereum-sepolia-rpc.publicnode.com', 11155111)
    const fhevm = sdk.createFhevmClient({
      provider, chain: chains.bscTestnet,
      options: { keyVerification: { chain: chains.sepolia, client: sepoliaProvider } },
    })
    const paid = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [policy[4]] })
    const tx = await pool.finalizeBuy(
      policyId,
      paid.checkSignaturesArgs.handlesList,
      paid.checkSignaturesArgs.abiEncodedCleartexts,
      paid.checkSignaturesArgs.decryptionProof,
    )
    await tx.wait()
    const after = await pool.getPolicy(policyId)
    return res.status(200).json({ status: Number(after[7]), tx: tx.hash })
  } catch (e) {
    return res.status(502).json({ error: 'Finalize relayer could not run right now' })
  }
}
