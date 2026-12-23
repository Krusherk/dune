// Testnet faucet relayer (Vercel serverless). Wraps a FIXED amount of free
// test dollars to the buyer so the user never signs mint/approve/wrap.
// Fixed amount on purpose: wrapping exactly the premium would leak it.
// Bound to a real unused quote belonging to the caller to limit abuse;
// this is permissionless mock money on testnet, not real funds.
import { Contract, JsonRpcProvider, Wallet, isAddress } from 'ethers'

const POOL = process.env.POOL_ADDRESS || '0x505c12C3140202C8B9362a22C7D19eDF604aa05c'
const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78'
const UNDERLYING = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC'
const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet-dataseed.bnbchain.org'
const AMOUNT = 500n * 1_000_000n // max premium is 8% of 5,000 cover = 400

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const key = process.env.ATTESTOR_PRIVATE_KEY
  if (!key) return res.status(503).json({ error: 'Relayer not configured' })
  const { user, quoteId } = req.body || {}
  if (!isAddress(user) || !Number.isInteger(quoteId) || quoteId < 1) {
    return res.status(400).json({ error: 'Bad fund request' })
  }
  try {
    const provider = new JsonRpcProvider(RPC, 97)
    const pool = new Contract(POOL, [
      'function getQuote(uint256) view returns (address,bytes32,bytes32,uint64,bool)',
    ], provider)
    const [quoteUser, , , expiry, used] = await pool.getQuote(quoteId)
    if (quoteUser.toLowerCase() !== user.toLowerCase() || used || Number(expiry) < Math.floor(Date.now() / 1000)) {
      return res.status(400).json({ error: 'Quote not fundable' })
    }
    const relayer = new Wallet(key, provider)
    const under = new Contract(UNDERLYING, [
      'function mint(address,uint256)',
      'function approve(address,uint256) returns (bool)',
      'function allowance(address,address) view returns (uint256)',
    ], relayer)
    const token = new Contract(TOKEN, ['function wrap(address,uint256) returns (bytes32)'], relayer)
    await (await under.mint(relayer.address, AMOUNT)).wait()
    if ((await under.allowance(relayer.address, TOKEN)) < AMOUNT) {
      await (await under.approve(TOKEN, AMOUNT * 20n)).wait()
    }
    const tx = await token.wrap(user, AMOUNT)
    await tx.wait()
    return res.status(200).json({ funded: true, tx: tx.hash })
  } catch (e) {
    return res.status(502).json({ error: 'Faucet could not fund right now' })
  }
}
