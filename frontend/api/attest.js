// Mock attestor signer (Vercel serverless). Holds ATTESTOR_PRIVATE_KEY server-side
// only — never in the client bundle. Signs the exact digest CoverPool verifies,
// bound to user + encrypted handles + nonce + expiry, so signatures cannot replay.
// Demo honesty: this checks a demo credential code before signing (wrong code
// is rejected, no signature issued), then signs the encrypted answers.
// Production replaces the code with a real verifier of the underlying facts
// (clinic / platform / employer attesting bands) — the code is a labelled
// stand-in so the check is visible and fail-closed, not theatre that signs
// anything. The code carries no answer data; answers stay encrypted.
import { Contract, JsonRpcProvider, Wallet, getBytes, isAddress } from 'ethers'

const POOL = '0x505c12C3140202C8B9362a22C7D19eDF604aa05c'
const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet-dataseed.bnbchain.org'
const ABI = [
  'function attestationNonce(address) view returns (uint256)',
  'function attestationDigest(address,bytes32[5],bytes32,uint256,uint64) view returns (bytes32)',
]
const HANDLE = /^0x[0-9a-fA-F]{64}$/
// Demo credential issued by the (mock) verifier. Shown in the UI so judges can
// pass the gate; overridable server-side. A wrong/missing code gets no signature.
const DEMO_PROOF_CODE = process.env.DEMO_PROOF_CODE || 'DUNE-DEMO-7F3K'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const key = process.env.ATTESTOR_PRIVATE_KEY
  if (!key) return res.status(503).json({ error: 'Attestor not configured' })
  const { user, answers, cover, expiry, proofCode } = req.body || {}
  if (typeof proofCode !== 'string' || proofCode.trim().toUpperCase() !== DEMO_PROOF_CODE) {
    return res.status(403).json({ error: 'Demo credential check failed — wrong proof code, attestor will not sign.' })
  }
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
