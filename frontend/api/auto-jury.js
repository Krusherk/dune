// Auto-jury (Vercel serverless). DEMO STAND-IN for an independent 2-of-3 jury.
// After a claimant files a claim, the site calls this endpoint. It checks the
// claim on-chain and, if it is a real pending eligible claim, casts the juror
// approvals needed to reach the 2-of-3 threshold, so the payout executes
// without anyone on the team voting by hand.
//
// Keys: JUROR1_PRIVATE_KEY (deployer/juror1) and JUROR2_PRIVATE_KEY, server-side
// only (Vercel env, encrypted). Never in the client bundle or git.
//
// Privacy: approveClaim takes only the claim id. Jurors see the public claim
// metadata (claimant, policy, eligible flag) and never any amount — the payout
// stays an encrypted handle that only the claimant can decrypt.
import { Contract, JsonRpcProvider, Wallet, parseEther, keccak256, AbiCoder } from 'ethers'

const POOL = process.env.POOL_ADDRESS || '0x505c12C3140202C8B9362a22C7D19eDF604aa05c'
const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet-dataseed.bnbchain.org'
const LOG_RPC = process.env.BSC_TESTNET_LOG_RPC_URL || 'https://bsc-testnet-rpc.publicnode.com'
const DEPLOY_BLOCK = 150_560_000 // v2 deployed 23 Dec 2026 (before block 150,599,250)
const JUROR_VOTED_SLOT = 11n     // mapping(uint256 => mapping(address => bool)) _jurorVoted
const LOG_SPAN = 10_000
const ABI = [
  'function getClaim(uint256) view returns (uint256,address,bool,uint8,bool,bytes32)',
  'function getPolicy(uint256) view returns (address,uint256,bytes32,bytes32,bytes32,uint64,uint64,uint8)',
  'function jurors(uint256) view returns (address)',
  'function approveClaim(uint256)',
  'event ClaimApproved(uint256 indexed claimId, address indexed juror, uint8 approvals)',
]
const MIN_JUROR_GAS = parseEther('0.0003')

// In-memory guards per warm serverless instance (same approach as /api/faucet).
const ipHits = new Map()
const claimantHits = new Map()
const claimAttempts = new Map()
const inFlight = new Map()
const globalHits = []
const HOUR = 60 * 60 * 1000
const IP_MAX = 8
const CLAIMANT_MAX = 3
const CLAIM_MAX_ATTEMPTS = 4
const CLAIM_RETRY_GAP_MS = 15 * 1000
const GLOBAL_MAX_PER_HOUR = 40

function getIp(req) {
  const fwd = req.headers?.['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim()
  return req.socket?.remoteAddress || 'unknown'
}
const recent = (list, now) => (list || []).filter(t => now - t < HOUR)

async function hasVoted(provider, claimId, juror) {
  const inner = keccak256(AbiCoder.defaultAbiCoder().encode(['uint256', 'uint256'], [claimId, JUROR_VOTED_SLOT]))
  const slot = keccak256(AbiCoder.defaultAbiCoder().encode(['address', 'bytes32'], [juror, inner]))
  const v = await provider.getStorage(POOL, slot)
  return BigInt(v) !== 0n
}

async function readClaim(pool, claimId) {
  const c = await pool.getClaim(claimId)
  return { policyId: Number(c[0]), claimant: c[1], eligible: c[2], approvals: Number(c[3]), executed: c[4] }
}

// Approval tx hashes, scanned backwards in 10k-block windows (recent claims are found first).
async function approvalLogs(claimId, want) {
  if (!want) return []
  try {
    const p = new JsonRpcProvider(LOG_RPC, 97, { staticNetwork: true })
    const c = new Contract(POOL, ABI, p)
    const latest = await p.getBlockNumber()
    const found = []
    for (let end = latest; end >= DEPLOY_BLOCK && found.length < want; end -= LOG_SPAN) {
      const start = Math.max(DEPLOY_BLOCK, end - LOG_SPAN + 1)
      const logs = await c.queryFilter(c.filters.ClaimApproved(claimId), start, end)
      found.unshift(...logs)
    }
    return found.map(l => ({ juror: l.args.juror, approvals: Number(l.args.approvals), tx: l.transactionHash }))
  } catch { return [] }
}

async function runJury(claimId) {
  const provider = new JsonRpcProvider(RPC, 97, { staticNetwork: true })
  const pool = new Contract(POOL, ABI, provider)
  const keys = [process.env.JUROR1_PRIVATE_KEY || process.env.BSC_TESTNET_PRIVATE_KEY, process.env.JUROR2_PRIVATE_KEY, process.env.JUROR3_PRIVATE_KEY].filter(Boolean)
  const wallets = new Map()
  for (const k of keys) { try { const w = new Wallet(k, provider); wallets.set(w.address.toLowerCase(), w) } catch {} }
  const jurors = []
  for (let i = 0; i < 3; i++) jurors.push((await pool.jurors(i)).toLowerCase())
  const usable = jurors.filter(j => wallets.has(j))
  const configured = usable.length >= 2

  let claim = await readClaim(pool, claimId)
  if (claim.claimant === '0x0000000000000000000000000000000000000000') return { code: 404, body: { error: 'Claim not found.' } }
  const base = () => ({ claimId, ...claim, configured })

  if (claim.executed) {
    const votes = await approvalLogs(claimId, claim.approvals)
    return { code: 200, body: { ...base(), already: true, votes, payoutTx: votes.find(v => v.approvals >= 2)?.tx || null } }
  }
  if (!claim.eligible) {
    return { code: 400, body: { ...base(), error: 'This claim was not eligible when filed (policy not active, expired, or filed by another wallet). The auto-jury does not vote on it.' } }
  }
  const policy = await pool.getPolicy(claim.policyId)
  if (policy[0].toLowerCase() !== claim.claimant.toLowerCase()) return { code: 400, body: { ...base(), error: 'Claimant is not the policy holder.' } }
  if (!configured && claim.approvals + usable.length < 2) {
    return { code: 503, body: { ...base(), error: 'Auto-jury is not configured on this deployment.' } }
  }

  const now = Date.now()
  const ck = claim.claimant.toLowerCase()
  const ch = recent(claimantHits.get(ck), now)
  if (ch.length >= CLAIMANT_MAX) return { code: 429, body: { ...base(), error: 'Too many auto-jury requests for this wallet. Try again later.' } }
  const att = claimAttempts.get(claimId) || { count: 0, last: 0 }
  if (att.count >= CLAIM_MAX_ATTEMPTS) return { code: 429, body: { ...base(), error: 'Auto-jury already tried this claim several times.' } }
  if (now - att.last < CLAIM_RETRY_GAP_MS) return { code: 202, body: { ...base(), busy: true } }
  const gh = recent(globalHits, now)
  if (gh.length >= GLOBAL_MAX_PER_HOUR) return { code: 429, body: { ...base(), error: 'Auto-jury is busy. Try again later.' } }
  claimAttempts.set(claimId, { count: att.count + 1, last: now })
  ch.push(now); claimantHits.set(ck, ch)
  gh.push(now); globalHits.splice(0, globalHits.length, ...gh)

  const sent = []
  for (const j of usable) {
    claim = await readClaim(pool, claimId)
    if (claim.executed || claim.approvals >= 2) break
    if (await hasVoted(provider, claimId, j)) continue
    const w = wallets.get(j)
    if ((await provider.getBalance(j)) < MIN_JUROR_GAS) continue
    try {
      const tx = await new Contract(POOL, ABI, w).approveClaim(claimId)
      await tx.wait(1)
      sent.push({ juror: w.address, tx: tx.hash })
    } catch {
      // Another instance may have voted first; the re-read below decides.
    }
  }
  claim = await readClaim(pool, claimId)
  let votes = await approvalLogs(claimId, claim.approvals)
  if (!votes.length && sent.length) votes = sent.map(s => ({ ...s }))
  const payoutTx = claim.executed ? (votes.find(v => v.approvals >= 2)?.tx || sent.at(-1)?.tx || null) : null
  return {
    code: claim.executed ? 200 : 502,
    body: { ...base(), votes, sent, payoutTx, ...(claim.executed ? {} : { error: 'Auto-jury could not finish the approvals yet.' }) },
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const configured = [process.env.JUROR1_PRIVATE_KEY || process.env.BSC_TESTNET_PRIVATE_KEY, process.env.JUROR2_PRIVATE_KEY, process.env.JUROR3_PRIVATE_KEY].filter(Boolean).length >= 2
    return res.status(200).json({ configured })
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const claimId = Number(req.body?.claimId)
  if (!Number.isInteger(claimId) || claimId < 1 || claimId > 1_000_000) return res.status(400).json({ error: 'Bad claim id' })

  const now = Date.now()
  const ip = getIp(req)
  const hits = recent(ipHits.get(ip), now)
  if (hits.length >= IP_MAX) return res.status(429).json({ error: 'Too many auto-jury requests from this connection. Try again later.' })
  hits.push(now); ipHits.set(ip, hits)

  try {
    let p = inFlight.get(claimId)
    if (!p) { p = runJury(claimId).finally(() => inFlight.delete(claimId)); inFlight.set(claimId, p) }
    const { code, body } = await p
    return res.status(code).json(body)
  } catch {
    return res.status(502).json({ error: 'Auto-jury could not run right now.' })
  }
}
