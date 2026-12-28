// Testnet tBNB gas drip (Vercel serverless).
// Gives judges a small amount of BSC testnet gas (0.0025 tBNB) when their
// connected wallet has < 0.002 tBNB so they never hit an insufficient-funds wall.
// Uses RELAYER_PRIVATE_KEY (or falls back to ATTESTOR_PRIVATE_KEY already on Vercel).
import { JsonRpcProvider, Wallet, formatEther, isAddress, parseEther } from 'ethers'

const RPC = process.env.BSC_TESTNET_RPC_URL || 'https://bsc-testnet-dataseed.bnbchain.org'
const MIN_BALANCE = parseEther('0.002')
const DRIP_AMOUNT = parseEther('0.0025')
const MIN_RELAYER_RESERVE = parseEther('0.003')

// Simple in-memory rate limits per warm serverless instance.
const addrCooldown = new Map() // address -> timestamp ms
const ipHits = new Map()       // ip -> timestamp[]
const ADDR_TTL_MS = 6 * 60 * 60 * 1000
const IP_WINDOW_MS = 60 * 60 * 1000
const IP_MAX_HITS = 3

function getIp(req) {
  const fwd = req.headers?.['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim()
  return req.socket?.remoteAddress || 'unknown'
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })

  const key = process.env.RELAYER_PRIVATE_KEY || process.env.ATTESTOR_PRIVATE_KEY
  if (!key) {
    return res.status(200).json({
      configured: false,
      funded: false,
      error: 'Gas faucet relayer is not configured on this deployment yet. Use the BNB Chain testnet faucet link below.',
    })
  }

  const address = req.body?.address
  if (!isAddress(address)) {
    return res.status(400).json({ configured: true, funded: false, error: 'Invalid wallet address.' })
  }

  const now = Date.now()
  const lower = address.toLowerCase()
  const lastAddr = addrCooldown.get(lower) || 0
  if (now - lastAddr < ADDR_TTL_MS) {
    return res.status(429).json({
      configured: true,
      funded: false,
      error: 'This wallet already received test gas recently. Wait a bit or use the BNB Chain testnet faucet.',
    })
  }

  const ip = getIp(req)
  const hits = (ipHits.get(ip) || []).filter(t => now - t < IP_WINDOW_MS)
  if (hits.length >= IP_MAX_HITS) {
    return res.status(429).json({
      configured: true,
      funded: false,
      error: 'Too many gas requests from this connection. Use the BNB Chain testnet faucet below.',
    })
  }

  try {
    const provider = new JsonRpcProvider(RPC, 97)
    const userBal = await provider.getBalance(address)
    if (userBal >= MIN_BALANCE) {
      return res.status(200).json({
        configured: true,
        funded: false,
        alreadyFunded: true,
        balance: Number(formatEther(userBal)).toFixed(4),
      })
    }

    const relayer = new Wallet(key, provider)
    const relayerBal = await provider.getBalance(relayer.address)
    if (relayerBal < MIN_RELAYER_RESERVE) {
      return res.status(503).json({
        configured: true,
        funded: false,
        lowRelayerBalance: true,
        relayer: relayer.address,
        error: 'The demo gas relayer is low on tBNB right now. Use the BNB Chain testnet faucet link below.',
      })
    }

    const tx = await relayer.sendTransaction({ to: address, value: DRIP_AMOUNT })
    addrCooldown.set(lower, now)
    hits.push(now)
    ipHits.set(ip, hits)
    await tx.wait(1)

    return res.status(200).json({
      configured: true,
      funded: true,
      amount: '0.0025',
      tx: tx.hash,
      explorer: `https://testnet.bscscan.com/tx/${tx.hash}`,
    })
  } catch (e) {
    return res.status(502).json({
      configured: true,
      funded: false,
      error: 'Could not send test gas right now. Use the BNB Chain testnet faucet link below.',
    })
  }
}
