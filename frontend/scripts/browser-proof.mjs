// Browser proof: drive the real Dune UI end-to-end on BSC testnet.
// - Serves the production build (dist/) + /api/attest (attestor key server-side
//   only, read from ../.env, never sent to the browser or printed).
// - Headless Chromium in this sandbox cannot reach BSC RPC / Zama relayer
//   directly (proxy blocks it), so external requests are forwarded through a
//   local allowlisted proxy endpoint in this server (Node fetch upstream).
//   That is a harness network workaround only; responses are real upstream data.
// - Injected EIP-1193 wallet: signing happens in this Node process with test
//   keys from ../.env (auto-approve, like a user clicking confirm). Keys never
//   enter the page. Account switching mimics switching accounts in MetaMask.
// Everything else is UI-driven: connect, wizard, quote, buy, policy decrypt,
// claim, juror approvals, payout decrypt.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { Wallet, JsonRpcProvider, Contract, formatEther, getBytes } from 'ethers'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const FRONT = path.join(ROOT, '..')
const PROJ = path.join(FRONT, '..')
const SHOTS = path.join(FRONT, 'screenshots', 'browser-proof')
fs.mkdirSync(SHOTS, { recursive: true })

const env = {}
for (const l of fs.readFileSync(path.join(PROJ, '.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z0-9_]+)=(.+)$/)
  if (m) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '')
}
const norm = k => (k.startsWith('0x') ? k : '0x' + k)
process.env.ATTESTOR_PRIVATE_KEY = norm(env.ATTESTOR_PRIVATE_KEY)

const RPC = 'https://bsc-testnet-dataseed.bnbchain.org'
const POOL = '0x4500F031E1c6f9e8979d60bCd851be14C3d8Fe94'
const provider = new JsonRpcProvider(RPC, 97)
const wallets = {
  user: new Wallet(norm(env.SMOKE_USER_PRIVATE_KEY), provider),
  juror1: new Wallet(norm(env.BSC_TESTNET_PRIVATE_KEY), provider), // deployer is juror 1
  juror2: new Wallet(norm(env.JUROR2_PRIVATE_KEY), provider),
}
let current = 'user'
const sentTxs = []
const SELECTORS = {}
for (const sig of ['quote(bytes32[5],bytes32,bytes,uint64,bytes)', 'buyPolicy(uint256)', 'finalizeBuy(uint256,bytes32[],bytes,bytes)',
  'fileClaim(uint256)', 'approveClaim(uint256)', 'mint(address,uint256)', 'approve(address,uint256)',
  'wrap(address,uint256)', 'setOperator(address,uint48)', 'requestSolvencyCheck()', 'finalizeSolvency(bytes32[],bytes,bytes)']) {
  const { id } = await import('ethers')
  SELECTORS[id(sig).slice(0, 10)] = sig.split('(')[0]
}

const proof = {
  startedAt: new Date().toISOString(), chainId: 97, coverPool: POOL,
  user: wallets.user.address, jurors: [wallets.juror1.address, wallets.juror2.address],
  answers: [1, 1, 0, 0, 0], coverCusd: 100,
  expected: { score: 9, tierBps: 200, premiumCusd: 2, payoutCusd: 100 },
  stages: {}, txs: [], screenshots: [], consoleErrors: [], proxyHosts: {},
  harnessNotes: [
    'Injected EIP-1193 wallet auto-approves; signing in Node harness, keys never in page.',
    'External browser requests forwarded via local allowlisted proxy (sandbox blocks Chromium egress); upstream responses real.',
    'Juror approvals driven through the Claim UI after harness account switch (MetaMask account-switch equivalent).',
  ],
}
const log = (stage, msg) => { console.log(`[${new Date().toISOString()}] ${stage}: ${msg}`); proof.stages[stage] = msg }
const shot = async (page, name) => {
  const p = path.join(SHOTS, name + '.png')
  await page.screenshot({ path: p })
  proof.screenshots.push('frontend/screenshots/browser-proof/' + name + '.png')
  log('screenshot', name)
}

// ---- local server: dist + attest + forwarding proxy ----
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.wasm': 'application/wasm' }
const ALLOW = new Set(['bsc-testnet-dataseed.bnbchain.org', 'ethereum-sepolia-rpc.publicnode.com', 'relayer.testnet.zama.org'])
// Zama SDK fetches FHE public/CRS keys from its public S3 bucket.
const ALLOW_RE = /^zama-mpc-testnet-public-[a-z0-9]+\.s3\.eu-west-1\.amazonaws\.com$/
const { default: attestHandler } = await import('../api/attest.js')
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  const body = await new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))) })
  if (url.pathname === '/api/attest') {
    const fakeRes = {
      status(code) { res.statusCode = code; return this },
      json(obj) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(obj)) },
    }
    let parsed = {}
    try { parsed = JSON.parse(body.toString() || '{}') } catch {}
    return attestHandler({ method: req.method, body: parsed }, fakeRes)
  }
  if (url.pathname === '/__proxy') {
    const target = url.searchParams.get('url') || ''
    let host
    try { host = new URL(target).hostname } catch { res.statusCode = 400; return res.end('bad url') }
    if (!ALLOW.has(host) && !ALLOW_RE.test(host)) { res.statusCode = 403; return res.end('host not allowlisted: ' + host) }
    proof.proxyHosts[host] = (proof.proxyHosts[host] || 0) + 1
    try {
      const headers = {}
      for (const [k, v] of Object.entries(req.headers)) {
        if (!['host', 'content-length', 'connection', 'origin', 'referer'].includes(k)) headers[k] = v
      }
      const up = await fetch(target, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body })
      const buf = Buffer.from(await up.arrayBuffer())
      res.statusCode = up.status
      const ct = up.headers.get('content-type')
      if (ct) res.setHeader('content-type', ct)
      res.end(buf)
    } catch (e) { res.statusCode = 502; res.end('proxy upstream failed: ' + e.message) }
    return
  }
  let file = path.join(FRONT, 'dist', url.pathname === '/' ? 'index.html' : url.pathname)
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(FRONT, 'dist', 'index.html')
  res.setHeader('content-type', MIME[path.extname(file)] || 'application/octet-stream')
  res.end(fs.readFileSync(file))
})
await new Promise(r => server.listen(4179, '127.0.0.1', r))
log('server', 'listening 127.0.0.1:4179')

// ---- top up gas (script-assisted, documented) ----
for (const [name, amt] of [['user', '0.002'], ['juror2', '0.001']]) {
  const bal = await provider.getBalance(wallets[name].address)
  log('balance', `${name} ${wallets[name].address} ${formatEther(bal)} tBNB`)
  const tx = await wallets.juror1.sendTransaction({ to: wallets[name].address, value: BigInt(Math.round(Number(amt) * 1e18)) })
  await tx.wait()
  proof.txs.push({ label: `topUpGas:${name}`, hash: tx.hash, from: wallets.juror1.address, scriptAssisted: true })
  log('topup', `${name} +${amt} tBNB ${tx.hash}`)
}

// ---- browser + injected wallet ----
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
page.on('console', m => { if (m.type() === 'error') proof.consoleErrors.push(m.text().slice(0, 300)) })
page.on('pageerror', e => proof.consoleErrors.push('pageerror: ' + String(e).slice(0, 300)))

await page.route('**/*', async route => {
  const req = route.request()
  const u = req.url()
  if (u.startsWith('http://127.0.0.1:4179') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue()
  if (req.method() === 'OPTIONS') {
    return route.fulfill({ status: 204, headers: {
      'access-control-allow-origin': '*', 'access-control-allow-methods': '*',
      'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*',
    } })
  }
  try {
    const headers = { ...req.headers() }
    delete headers.host; delete headers['content-length']
    const r = await fetch('http://127.0.0.1:4179/__proxy?url=' + encodeURIComponent(u), {
      method: req.method(), headers, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer(),
    })
    const buf = Buffer.from(await r.arrayBuffer())
    await route.fulfill({ status: r.status, headers: {
      'content-type': r.headers.get('content-type') || 'application/octet-stream',
      'access-control-allow-origin': '*',
    }, body: buf })
  } catch (e) {
    proof.consoleErrors.push('proxy route failed ' + u.slice(0, 80) + ': ' + e.message)
    await route.abort()
  }
})

await page.exposeFunction('__duneRequest', async ({ method, params }) => {
  const signer = wallets[current]
  switch (method) {
    case 'eth_requestAccounts': case 'eth_accounts': return [signer.address]
    case 'eth_chainId': return '0x61'
    case 'net_version': return '97'
    case 'wallet_switchEthereumChain': case 'wallet_addEthereumChain': return null
    case 'personal_sign': {
      const data = params[0]
      return signer.signMessage(typeof data === 'string' && data.startsWith('0x') ? getBytes(data) : data)
    }
    case 'eth_sign': return signer.signMessage(getBytes(params[1]))
    case 'eth_signTypedData_v4': case 'eth_signTypedData_v3': case 'eth_signTypedData': {
      const td = typeof params[1] === 'string' ? JSON.parse(params[1]) : params[1]
      const types = { ...td.types }; delete types.EIP712Domain
      return signer.signTypedData(td.domain, types, td.message)
    }
    case 'eth_sendTransaction': {
      const t = params[0]
      const tx = await signer.sendTransaction({
        to: t.to, data: t.data || '0x',
        value: t.value ? BigInt(t.value) : 0n,
        gasLimit: t.gas ? BigInt(t.gas) : undefined,
      })
      const label = SELECTORS[(t.data || '').slice(0, 10)] || 'unknown'
      sentTxs.push({ label, hash: tx.hash, from: signer.address, to: t.to })
      log('tx-sent', `${label} from ${current} ${tx.hash}`)
      return tx.hash
    }
    default: return provider.send(method, params || [])
  }
})
await page.addInitScript(() => {
  window.__duneListeners = {}
  window.ethereum = {
    isMetaMask: true,
    request: ({ method, params }) => window.__duneRequest({ method, params: params || [] }),
    on: (ev, cb) => { (window.__duneListeners[ev] ||= []).push(cb) },
    removeListener: (ev, cb) => { window.__duneListeners[ev] = (window.__duneListeners[ev] || []).filter(f => f !== cb) },
  }
})

const switchAccount = async name => {
  current = name
  await page.evaluate(addr => { (window.__duneListeners?.accountsChanged || []).forEach(cb => cb([addr])) }, wallets[name].address)
  await page.waitForTimeout(600)
  log('wallet', `switched to ${name} ${wallets[name].address}`)
}
const connect = async () => {
  await page.getByRole('button', { name: 'Connect wallet', exact: true }).first().click()
  const shortAddr = wallets[current].address.slice(0, 6)
  await page.waitForFunction(s => document.body.innerText.includes(s), shortAddr, { timeout: 30000 })
  log('connect', `${current} connected in UI`)
}
const waitText = (text, timeout = 180000) =>
  page.waitForFunction(t => document.body.innerText.toLowerCase().includes(t.toLowerCase()), text, { timeout })
// Fail fast if the UI surfaces an error status instead of the expected text.
const waitStage = async (text, timeout = 300000) => {
  await page.waitForFunction(t => {
    const body = document.body.innerText
    return body.toLowerCase().includes(t.toLowerCase()) || /HTTP error|failed|Could not|not switched on|rejected/i.test(
      document.querySelector('.status')?.innerText || '')
  }, text, { timeout })
  const body = await page.locator('body').innerText()
  if (!body.toLowerCase().includes(text.toLowerCase())) throw new Error(`Stage "${text}" failed; UI status: ${await page.locator('.status').innerText().catch(() => body.slice(0, 400))}`)
}

let failure = null
try {
  await page.goto('http://127.0.0.1:4179/', { waitUntil: 'domcontentloaded' })
  await waitText('Live pool:', 60000).catch(() => waitText('Pool data temporarily unavailable', 10000))
  log('home-pool-note', (await page.locator('.hero-note').innerText()).slice(0, 200))
  await shot(page, '01-home')
  await connect()
  await shot(page, '02-connected')

  // Get cover wizard
  await page.evaluate(() => { window.location.hash = '/cover' })
  const choices = ['25–34', 'Mostly steady', 'Desk', 'No ongoing issues', 'None']
  for (const c of choices) {
    await page.getByRole('radio', { name: new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await page.waitForTimeout(300)
  }
  await page.getByRole('button', { name: '100', exact: true }).click()
  await shot(page, '03-cover-amount')
  log('wizard', 'answers [1,1,0,0,0], cover 100 selected in UI')
  await page.getByRole('button', { name: /Encrypt answers/ }).click()
  await waitStage('Buy this policy', 300000)
  const reviewText = await page.locator('body').innerText()
  const premMatch = reviewText.match(/your premium\s*\n?\s*([\d,.]+)\s*cUSD/i)
  proof.premiumUi = premMatch ? Number(premMatch[1].replace(/,/g, '')) : null
  const quoteMatch = reviewText.match(/quote #(\d+)/i)
  proof.quoteId = quoteMatch ? Number(quoteMatch[1]) : null
  log('quote', `quoteId=${proof.quoteId} premiumUi=${proof.premiumUi} cUSD`)
  await shot(page, '04-premium-reveal')

  // Buy
  await page.getByRole('button', { name: 'Buy this policy', exact: true }).click()
  await waitStage('Active — you are covered', 300000)
  const doneText = await page.locator('body').innerText()
  const polMatch = doneText.match(/policy #(\d+)/i)
  proof.policyId = polMatch ? Number(polMatch[1]) : null
  log('buy', `policyId=${proof.policyId} Active in UI`)
  await shot(page, '05-policy-active')

  // My policy + decrypt
  await page.getByRole('button', { name: 'View my policy', exact: true }).click()
  await waitText('Active — you are covered', 60000)
  await page.getByRole('button', { name: /Decrypt my amounts/ }).click()
  await page.waitForFunction(() => /cover\s*\n?\s*100 cUSD/i.test(document.body.innerText), null, { timeout: 180000 })
  log('policy-decrypt', 'cover 100 cUSD decrypted in UI')
  await shot(page, '06-policy-decrypted')

  // Claim
  await page.evaluate(() => { window.location.hash = '/claim' })
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'File claim', exact: true }).click()
  await waitStage('jury approvals', 180000)
  const claimText = await page.locator('body').innerText()
  const claimMatch = claimText.match(/claim #(\d+) filed/i) || claimText.match(/dune claim\s*\n?\s*#(\d+)/i)
  proof.claimId = claimMatch ? Number(claimMatch[1]) : null
  log('claim', `claimId=${proof.claimId} filed in UI`)
  await shot(page, '07-claim-filed')

  // Juror approvals through UI
  for (const [juror, n] of [['juror1', 1], ['juror2', 2]]) {
    await switchAccount(juror)
    await connect()
    await page.evaluate(() => { window.location.hash = '/claim' })
    await page.waitForTimeout(500)
    await page.locator('#claim-id').fill(String(proof.claimId))
    await page.getByRole('button', { name: 'Check status', exact: true }).click()
    await page.getByRole('button', { name: 'Approve as juror', exact: true }).waitFor({ timeout: 60000 })
    await page.getByRole('button', { name: 'Approve as juror', exact: true }).click()
    if (n === 1) await waitText('1 of 2 jury approvals', 180000)
    else await page.waitForFunction(() => /Executed|Paid/.test(document.body.innerText), null, { timeout: 180000 })
    log('juror-approve', `${juror} approved via UI (${n}/2)`)
    await shot(page, `0${7 + n}-juror${n}-approved`)
  }

  // Payout decrypt as claimant
  await switchAccount('user')
  await connect()
  await page.evaluate(() => { window.location.hash = '/claim' })
  await page.waitForTimeout(500)
  await page.locator('#claim-id').fill(String(proof.claimId))
  await page.getByRole('button', { name: 'Check status', exact: true }).click()
  await page.getByRole('button', { name: 'Decrypt my payout', exact: true }).waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: 'Decrypt my payout', exact: true }).click()
  await page.waitForFunction(() => /payout\s*\n?\s*100 cUSD/i.test(document.body.innerText), null, { timeout: 180000 })
  proof.payoutUi = 100
  log('payout-decrypt', 'payout 100 cUSD decrypted in UI')
  await shot(page, '10-payout-decrypted')

  // Pool page live read in UI
  await page.evaluate(() => { window.location.hash = '/pool' })
  await page.waitForTimeout(3000)
  await shot(page, '11-pool')
  log('pool-page', (await page.locator('body').innerText()).slice(0, 300).replace(/\n+/g, ' | '))
} catch (e) {
  failure = String(e).slice(0, 1000)
  proof.failure = failure
  log('FAILURE', failure)
  try { await shot(page, '99-failure'); log('failure-body', (await page.locator('body').innerText()).slice(0, 1500)) } catch {}
}

// ---- onchain verification ----
proof.txs.push(...sentTxs)
for (const t of proof.txs) {
  try {
    const r = await provider.getTransactionReceipt(t.hash)
    t.status = r ? r.status : null
    t.gasUsed = r ? String(r.gasUsed) : null
    t.blockNumber = r ? r.blockNumber : null
  } catch { t.status = 'receipt-read-failed' }
}
try {
  const pool = new Contract(POOL, [
    'function getQuote(uint256) view returns (address,bytes32,bytes32,uint64,bool)',
    'function getPolicy(uint256) view returns (address,uint256,bytes32,bytes32,bytes32,uint64,uint64,uint8)',
    'function getClaim(uint256) view returns (uint256,address,bool,uint8,bool,bytes32)',
    'function nextQuoteId() view returns (uint256)', 'function nextPolicyId() view returns (uint256)',
    'function nextClaimId() view returns (uint256)', 'function lastSolvent() view returns (bool)',
  ], provider)
  proof.onchain = {
    nextQuoteId: String(await pool.nextQuoteId()), nextPolicyId: String(await pool.nextPolicyId()),
    nextClaimId: String(await pool.nextClaimId()), lastSolvent: await pool.lastSolvent(),
  }
  if (proof.quoteId) { const q = await pool.getQuote(proof.quoteId); proof.onchain.quote = { user: q[0], used: q[4] } }
  if (proof.policyId) { const p = await pool.getPolicy(proof.policyId); proof.onchain.policy = { holder: p[0], status: Number(p[7]), statusLabel: ['None', 'PendingPayment', 'Active', 'ClaimPending', 'Paid', 'Void'][Number(p[7])] || String(p[7]) } }
  if (proof.claimId) { const c = await pool.getClaim(proof.claimId); proof.onchain.claim = { policyId: String(c[0]), claimant: c[1], eligible: c[2], approvals: Number(c[3]), executed: c[4] } }
} catch (e) { proof.onchainError = String(e).slice(0, 500) }
proof.finishedAt = new Date().toISOString()
proof.pass = !failure && proof.premiumUi === 2 && proof.payoutUi === 100 &&
  proof.onchain?.claim?.executed === true && proof.txs.every(t => t.status === 1)
fs.writeFileSync(path.join(PROJ, 'deployments', 'browser-proof.json'), JSON.stringify(proof, null, 2))
console.log(JSON.stringify({ pass: proof.pass, quoteId: proof.quoteId, policyId: proof.policyId, claimId: proof.claimId, premiumUi: proof.premiumUi, payoutUi: proof.payoutUi, onchain: proof.onchain, txs: proof.txs.map(t => [t.label, t.hash, t.status]), proxyHosts: proof.proxyHosts, consoleErrors: proof.consoleErrors.slice(0, 10), failure }, null, 2))
await browser.close()
server.close()
process.exit(proof.pass ? 0 : 1)
