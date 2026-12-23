// Mock attestor signer (Vercel serverless). Holds ATTESTOR_PRIVATE_KEY server-side
// only — never in the client bundle. Signs the exact digest CoverPool verifies,
// bound to user + encrypted handles + nonce + expiry, so signatures cannot replay.
// Demo honesty: this signs well-formed encrypted answers; production replaces it
// with a real verifier of the underlying facts.
import { Contract, JsonRpcProvider, Wallet, getBytes, isAddress } from 'ethers'

const POOL = '0x4500F031E1c6f9e8979d60bCd851be14C3d8Fe94'
const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet-dataseed.bnbchain.org'
const ABI = [
  'function attestationNonce(address) view returns (uint256)',
  'function attestationDigest(address,bytes32[5],bytes32,uint256,uint64) view returns (bytes32)',
]
const HANDLE = /^0x[0-9a-fA-F]{64}$/

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const key = process.env.ATTESTOR_PRIVATE_KEY
  if (!key) return res.status(503).json({ error: 'Attestor not configured' })
  const { user, answers, cover, expiry } = req.body || {}
  if (!isAddress(user) || !Array.isArray(answers) || answers.length !== 5
    || !answers.every(h => HANDLE.test(h)) || !HANDLE.test(cover || '')
    || !Number.isInteger(expiry) || expiry < Math.floor(Date.now() / 1000)
    || expiry > Math.floor(Date.now() / 1000) + 7200) {
    return res.status(400).json({ error: 'Bad attestation request' })
  }
  try {
    const pool = new Contract(POOL, ABI, new JsonRpcProvider(RPC, 97))
    const nonce = await pool.attestationNonce(user)
    const digest = await pool.attestationDigest(user, answers, cover, nonce, expiry)
    const signature = await new Wallet(key).signMessage(getBytes(digest))
    return res.status(200).json({ signature, expiry })
  } catch (e) {
    return res.status(502).json({ error: 'Attestor could not sign right now' })
  }
}
