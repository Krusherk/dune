import React, { useEffect, useRef, useState } from 'react'
import { BrowserProvider, Contract, JsonRpcProvider, formatUnits } from 'ethers'

export const POOL = '0x505c12C3140202C8B9362a22C7D19eDF604aa05c'
export const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78'
export const UNDERLYING = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC'
export const RPC = 'https://bsc-testnet-dataseed.bnbchain.org'
const U = 1000000n
export const ABI = [
  'function lastSolvent() view returns (bool)',
  'function solvencyKnown() view returns (bool)',
  'function lastSolvencyAt() view returns (uint64)',
  'function nextPolicyId() view returns (uint256)',
  'function nextQuoteId() view returns (uint256)',
  'function nextClaimId() view returns (uint256)',
  'function attestationNonce(address) view returns (uint256)',
  'function quote(bytes32[5],bytes32,bytes,uint64,bytes) returns (uint256)',
  'function getQuote(uint256) view returns (address,bytes32,bytes32,uint64,bool)',
  'function buyPolicy(uint256) returns (uint256)',
  'function finalizeBuy(uint256,bytes32[],bytes,bytes)',
  'function fileClaim(uint256) returns (uint256)',
  'function approveClaim(uint256)',
  'function isJuror(address) view returns (bool)',
  'function requestSolvencyCheck() returns (bytes32)',
  'function pendingSolvencyHandle() view returns (bytes32)',
  'function finalizeSolvency(bytes32[],bytes,bytes)',
  'function getPolicy(uint256) view returns (address,uint256,bytes32,bytes32,bytes32,uint64,uint64,uint8)',
  'function getClaim(uint256) view returns (uint256,address,bool,uint8,bool,bytes32)',
  'event QuoteCreated(uint256 indexed quoteId, address indexed user)',
  'event PolicyPending(uint256 indexed policyId, address indexed holder, uint256 indexed quoteId)',
  'event ClaimFiled(uint256 indexed claimId, uint256 indexed policyId, address indexed claimant)',
]
const TOKEN_ABI = [
  'function confidentialTransferAndCall(address,bytes32,bytes,bytes) returns (bytes32)',
  'function confidentialBalanceOf(address) view returns (bytes32)',
]
const UNDER_ABI = [
  'function mint(address,uint256)',
  'function approve(address,uint256) returns (bool)',
  'function balanceOf(address) view returns (uint256)',
]
// Must match CoverPool.PolicyStatus enum order exactly:
// None, PendingPayment, Active, ClaimPending, Paid, Void
export const POLICY_STATUS = ['Does not exist', 'Pending payment', 'Active — you are covered', 'Claim pending — jury deciding', 'Claimed / paid', 'Void — refunded']
export const short = a => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '')
export const readPool = () => new Contract(POOL, ABI, new JsonRpcProvider(RPC))

export function usePool() {
  const [pool, setPool] = useState(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const load = async () => {
    setLoading(true)
    try {
      const c = readPool()
      const [known, solvent, at, policies, quotes, claims] = await Promise.all([
        c.solvencyKnown(), c.lastSolvent(), c.lastSolvencyAt(),
        c.nextPolicyId(), c.nextQuoteId(), c.nextClaimId(),
      ])
      // Contract stores next IDs (starting at 1); totals are next - 1.
      setPool({ known, solvent, at: Number(at), policies: Number(policies) - 1, quotes: Number(quotes) - 1, claims: Number(claims) - 1, readAt: Date.now() })
      setErr('')
    } catch { setErr('The contract could not be read just now. This display issue does not change anything on-chain — your policy and coverage are unaffected by it.') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  return { pool, err, loading, reload: load }
}

export const friendlyError = (e, fallback) => {
  const m = e?.shortMessage || e?.message || ''
  if (/user rejected|rejected the request|ACTION_REJECTED/i.test(m)) return 'You cancelled that in your wallet. Nothing was sent and nothing was charged.'
  if (/HTTP error|Failed to fetch|NetworkError|relayer/i.test(m)) return 'The encryption service could not be reached just now. Nothing was sent on-chain and nothing was charged — check your connection and try again.'
  return m || fallback
}

let fhevmPromise = null
export async function getFhevm(signer) {
  if (!fhevmPromise) {
    fhevmPromise = (async () => {
      const sdk = await import('@fhevm/sdk/ethers')
      const chains = await import('@fhevm/sdk/chains')
      sdk.setFhevmRuntimeConfig({})
      await sdk.initFhevmRuntime()
      const provider = new JsonRpcProvider(RPC, 97)
      const sepoliaProvider = new JsonRpcProvider('https://ethereum-sepolia-rpc.publicnode.com', 11155111)
      return sdk.createFhevmClient({
        provider, chain: chains.bscTestnet,
        options: { keyVerification: { chain: chains.sepolia, client: sepoliaProvider } },
      })
    })()
  }
  return fhevmPromise
}

export async function userDecrypt(handle, signer) {
  const fhevm = await getFhevm(signer)
  const transportKeyPair = await fhevm.generateTransportKeyPair()
  const signedPermit = await fhevm.signDecryptionPermit({
    contractAddresses: [POOL],
    startTimestamp: Math.floor(Date.now() / 1000),
    durationSeconds: 24 * 3600,
    signerAddress: await signer.getAddress(),
    transportKeyPair, signer,
  })
  const [value] = await fhevm.decryptValues({
    encryptedValues: [handle], contractAddress: POOL, transportKeyPair, signedPermit,
  })
  return value.value
}

export function Btn({ children, onClick, kind = 'main', disabled, busy, className = '' }) {
  return (
    <button className={`btn btn-${kind} ${busy ? 'is-busy' : ''} ${className}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  )
}

export function Status({ msg, tone }) {
  if (!msg) return null
  return <p className={`status ${tone || ''}`} role="status">{msg}</p>
}



const COLLAGE = {
  app: [
    ['card.png','float-a', {left:'-4%',bottom:'1%',width:'205px','--r':'-5deg'}],
    ['keychain.png','float-swing', {right:'1%',top:'96px',width:'168px','--r':'5deg'}],
    ['butterfly.png','float-flutter hide-mobile', {right:'16%',top:'300px',width:'110px','--r':'6deg'}],
    ['star.png','float-b hide-mobile', {right:'-2%',bottom:'1%',width:'150px','--r':'-6deg'}],
  ],
  cover: [
    ['sticker.png','float-b hide-mobile', {right:'3%',bottom:'2%',width:'130px','--r':'-8deg'}],
    ['umbrella.png','float-a', {right:'-1%',top:'110px',width:'190px','--r':'4deg'}],
    ['keychain.png','float-swing hide-mobile', {left:'2%',bottom:'6%',width:'150px','--r':'6deg'}],
    ['butterfly.png','float-flutter hide-mobile', {right:'8%',bottom:'14%',width:'105px','--r':'-5deg'}],
  ],
  policy: [
    ['card.png','float-a', {right:'-2%',top:'104px',width:'260px','--r':'5deg'}],
    ['star.png','float-b hide-mobile', {left:'-2%',bottom:'2%',width:'150px','--r':'-7deg'}],
    ['ticket.png','float-a hide-mobile', {left:'-2%',bottom:'5%',width:'240px','--r':'-4deg'}],
  ],
  pool: [
    ['oasis.png','float-a', {right:'-1%',top:'100px',width:'270px','--r':'2deg'}],
    ['coins.png','float-b hide-mobile', {left:'-3%',bottom:'2%',width:'145px','--r':'-4deg'}],
    ['orbit-coin.png','float-a hide-mobile', {left:'3%',bottom:'5%',width:'150px','--r':'0deg'}],
    ['butterfly.png','float-flutter hide-mobile', {right:'18%',bottom:'16%',width:'100px','--r':'7deg'}],
  ],
  claim: [
    ['ticket.png','float-a', {right:'-3%',top:'112px',width:'245px','--r':'5deg'}],
    ['star.png','float-swing hide-mobile', {left:'-2%',bottom:'2%',width:'150px','--r':'-6deg'}],
    ['coins.png','float-b hide-mobile', {right:'2%',bottom:'5%',width:'170px','--r':'4deg'}],
  ],
  how: [
    ['keychain.png','float-swing', {right:'1%',top:'100px',width:'160px','--r':'6deg'}],
    ['sticker.png','float-b hide-mobile', {right:'2%',bottom:'2%',width:'130px','--r':'-8deg'}],
    ['butterfly.png','float-flutter hide-mobile', {left:'4%',bottom:'8%',width:'105px','--r':'5deg'}],
  ],
}
export function Collage({ route }) {
  const items = COLLAGE[route]
  if (!items) return null
  return (
    <div className="collage" aria-hidden="true">
      {items.map(([src, cls, style]) => (
        <img key={src + cls} src={`/assets/${src}`} alt="" className={cls} style={style} />
      ))}
    </div>
  )
}

const NAV = [
  ['app', 'Home'], ['cover', 'Get cover'], ['policy', 'My policy'],
  ['pool', 'Pool'], ['claim', 'Claim'], ['how', 'How it works'],
]
const BOTTOM = [['app', 'Home'], ['cover', 'Get cover'], ['policy', 'Policy'], ['pool', 'Pool']]

export function Shell({ route, go, account, connect, walletMsg, connectButton, children, bare }) {
  const [menu, setMenu] = useState(false)
  const nav = r => { setMenu(false); go(r) }
  return (
    <div className={`frame route-${route}`}>
      <Collage route={route} />
      {bare ? connectButton : <>
      <header className="appbar">
        <button className="wordmark" onClick={() => nav('home')} aria-label="Dune home">
          <span className="logo-mark" aria-hidden="true" />dune
        </button>
        <div className="appbar-actions">
          <span className="net-pill"><span className="net-dot" aria-hidden="true" />BNB Testnet</span>
          {connectButton || <button className="connect" onClick={connect}>{account ? short(account) : 'Connect wallet'}</button>}
        </div>
      </header>
      </>}
      {walletMsg && <div className="wallet-toast" role="status">{walletMsg}</div>}
      <main className={bare ? 'shell-bare' : 'shell-main'}>{children}</main>
      {!bare && menu && (
        <div className="menu-sheet" role="menu" aria-label="More">
          {[['claim', 'Claim'], ['how', 'How it works'], ['home', 'About Dune']].map(([r, label]) => (
            <button key={r} role="menuitem" className={route === r ? 'on' : ''} onClick={() => nav(r)}>{label}</button>
          ))}
          <button role="menuitem" onClick={() => setMenu(false)}>Close</button>
        </div>
      )}
      {!bare && <nav className="bottomnav" aria-label="Primary mobile">
        {BOTTOM.map(([r, label]) => (
          <button key={r} className={route === r ? 'on' : ''} aria-current={route === r ? 'page' : undefined}
            onClick={() => nav(r)}>{label}</button>
        ))}
        <button className={menu || route === 'claim' || route === 'how' ? 'on' : ''} aria-expanded={menu}
          onClick={() => setMenu(m => !m)}>More</button>
      </nav>}
    </div>
  )
}

export function AppNav({ route, go }) {
  return (
    <nav className="appnav" aria-label="Primary">
      {NAV.map(([r, label]) => (
        <button key={r} className={route === r ? 'on' : ''} aria-current={route === r ? 'page' : undefined}
          onClick={() => go(r)}>{label === 'Home' ? 'Dashboard' : label}</button>
      ))}
    </nav>
  )
}

export function PageHead({ kicker, title, lede }) {
  const words = title.split(' ')
  const last = words.pop()
  return (
    <div className="pagehead">
      <div className="kicker">{kicker}</div>
      <h1>{words.join(' ')} <span className="hl">{last}</span></h1>
      <p>{lede}</p>
    </div>
  )
}

export function PoolStatus({ pool, err, loading, reload, go, compact }) {
  return (
    <section className={`pool-status ${compact ? 'compact' : ''}`} aria-label="Pool status">
      <div className="pool-status-head">
        <h2>Pool status</h2>
        <span className={`live-dot ${err ? 'down' : pool ? 'live' : ''}`}>
          {err ? 'Unavailable' : pool ? 'Live · BNB testnet' : 'Reading contract'}
        </span>
      </div>
      {err ? (
        <div className="state-box error" role="alert">
          <strong>Pool data temporarily unavailable</strong>
          <p>{err}</p>
          <Btn kind="second" onClick={reload} busy={loading}>{loading ? 'Retrying…' : 'Try again'}</Btn>
        </div>
      ) : !pool ? (
        <div className="state-box" role="status"><span className="spinner dark" aria-hidden="true" /> Reading the CoverPool contract…</div>
      ) : (
        <>
          <div className="pool-answer">
            <span className={`solvency ${pool.known && pool.solvent ? 'yes' : 'no'}`}>
              {pool.known ? (pool.solvent ? 'Solvent' : 'Not solvent') : 'Not checked yet'}
            </span>
            <p>{pool.known
              ? 'The pool proved it can cover every active policy. The proof reveals only this yes or no — reserves and total cover stay encrypted.'
              : 'No solvency proof has been recorded yet. Anyone can run the first check.'}</p>
          </div>
          <dl className="stat-rows">
            <div><dt>Policies created</dt><dd>{pool.policies}</dd></div>
            <div><dt>Quotes priced</dt><dd>{pool.quotes}</dd></div>
            <div><dt>Claims filed</dt><dd>{pool.claims}</dd></div>
            <div><dt>Last solvency proof</dt><dd>{pool.at ? new Date(pool.at * 1000).toLocaleString() : '—'}</dd></div>
            <div><dt>Data read</dt><dd>{new Date(pool.readAt).toLocaleTimeString()}</dd></div>
          </dl>
        </>
      )}
      {go && <button className="text-link" onClick={() => go('pool')}>How solvency works →</button>}
    </section>
  )
}

export function Dashboard({ pool, err, loading, reload, go, account, connect, route }) {
  const solvent = pool ? (pool.known ? (pool.solvent ? 'Yes' : 'No') : 'Not checked') : '—'
  return (
    <>
      <PageHead kicker="Dune app · BNB testnet" title={account ? 'Welcome back.' : 'Cover, without telling.'}
        lede="Income-interruption cover for people who work for themselves — freelance, contract, or app work — priced on encrypted answers. Explore everything without a wallet — you only need one to get a quote, buy, claim, or decrypt your own amounts." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
        <div className="dash-grid">
          <section className="col" aria-label="Your cover">
            <h2 className="col-head">Your cover</h2>
            <p className="col-lede">Priced on encrypted answers. Your amounts stay hidden until you reveal them.</p>
            <div className="panel outline">
              <div className="panel-row">
                <div>
                  <div className="plabel">Cover amount</div>
                  <div className="pbig">••••</div>
                  <div className="psub">Encrypted · only you can read it</div>
                </div>
                <div className="token-pill"><span className="coin" aria-hidden="true">$</span>cUSD<span className="chev" aria-hidden="true">⌄</span></div>
              </div>
              <div className="reveal-row"><span className="masked">•••• cUSD</span>
                <button className="btn-reveal" onClick={() => go('policy')}>Reveal</button></div>
            </div>
            <div className="fee-row"><span>Wallet</span><b className={account ? 'yes' : ''}>{account ? short(account) : 'Not connected'}</b></div>
            <div className="fee-row"><span>Cover period</span><span>30 days</span></div>
            <div className="fee-row"><span>Premium</span><span>•••• cUSD</span></div>
            <Btn onClick={() => go('cover')} className="wide">Get cover</Btn>
            <Btn kind="second" onClick={() => go('claim')} className="wide">File a claim</Btn>
            {!account && <button className="text-link" onClick={connect}>Connect wallet now</button>}
          </section>
          <section className="col" aria-label="Pool">
            <div className="poolhead">
              <div className="poolicon" aria-hidden="true">$</div>
              <div>
                <h2>Dune Cover Pool</h2>
                <div className="poolmeta"><span className="zbadge" aria-hidden="true">Z</span> via Zama FHE · BNB Chain testnet · cUSD
                  <span className={`live-dot ${err ? 'down' : pool ? 'live' : ''}`}>{err ? 'Unavailable' : pool ? 'Live' : 'Reading'}</span></div>
              </div>
            </div>
            {err ? (
              <div className="state-box error" role="alert">
                <strong>Pool data temporarily unavailable</strong><p>{err}</p>
                <Btn kind="second" onClick={reload} busy={loading}>{loading ? 'Retrying…' : 'Try again'}</Btn>
              </div>
            ) : !pool ? (
              <div className="state-box" role="status"><span className="spinner dark" aria-hidden="true" /> Reading the CoverPool contract…</div>
            ) : (
              <>
                <div className="stats-panel">
                  <div className="stat"><div className="plabel">Pool solvent</div>
                    <div className={`stat-v ${solvent === 'Yes' ? 'yes' : ''}`}>{solvent}</div>
                    <div className="stat-s">Reserves cover claims</div></div>
                  <div className="stat"><div className="plabel">Premium range</div>
                    <div className="stat-v">2–8%</div><div className="stat-s">Of cover, by risk tier</div></div>
                  <div className="stat"><div className="plabel">Cover period</div>
                    <div className="stat-v">30 days</div><div className="stat-s">10 – 5,000 cUSD</div></div>
                </div>
                <div className="stats-panel">
                  <div className="stat"><div className="plabel">Policies created</div>
                    <div className="stat-v">{pool.policies}</div><div className="stat-s">On-chain, live</div></div>
                  <div className="stat"><div className="plabel">Quotes priced</div>
                    <div className="stat-v">{pool.quotes}</div><div className="stat-s">On ciphertext</div></div>
                  <div className="stat"><div className="plabel">Claims filed</div>
                    <div className="stat-v">{pool.claims}</div><div className="stat-s">Jury decides trigger</div></div>
                </div>
                <div className="fee-row"><span>Last solvency proof</span>
                  <span>{pool.at ? new Date(pool.at * 1000).toLocaleString() : '—'}</span></div>
                <button className="text-link" onClick={() => go('pool')}>How solvency works →</button>
              </>
            )}
            <div className="how-block">
              <h3>How it works, in plain words</h3>
              <div className="steps">
                {[
                  ['Answer five questions', 'Bands, not exact values. Encrypted in your browser before anything is sent.'],
                  ['The contract prices the ciphertext', 'Your score and premium are worked out without decrypting your answers.'],
                  ['Only you read your price', 'Reveal your premium with a free signature. Nobody else can see it.'],
                  ['Pay once, policy active', 'One payment transaction. Paid-in-full is checked on ciphertext.'],
                  ['Claim if income stops', 'A jury checks the trigger, never your amounts. Approved claims pay full cover.'],
                ].map(([t, d], i) => (
                  <div className="step" key={t}><div className="step-num2" aria-hidden="true">{i + 1}</div>
                    <div><b>{t}</b><p>{d}</p></div></div>
                ))}
              </div>
              <p className="psub">Your wallet address is at the top right: tap it to copy it. Disconnect is in the small ▾ menu next to it.</p>
            </div>
          </section>
        </div>
        <p className="shell-foot">Mutual cover pool on testnet — not a licensed insurer. Answer checking uses a mock attestor in this demo; the encryption and pricing are real. Amounts, answers and scores stay encrypted; addresses and timing are public.</p>
      </div>
    </>
  )
}

const QUESTIONS = [
  ['How old are you?', 'We only need your age band to price the quote. Your exact date of birth is never asked, and the band itself stays encrypted.', ['18–24', '25–34', '35–44', '45–54', '55+']],
  ['How steady is your income?', 'Income from your own work is uneven. This band helps price interruption risk — it stays encrypted.', ['Steady', 'Mostly steady', 'Uneven', 'Very uneven', 'Seasonal']],
  ['How risky is your work?', 'From desk work to high-risk work, in bands. Encrypted like every other answer.', ['Desk', 'Light physical', 'On the road', 'Heavy physical', 'High risk']],
  ['Any ongoing health issues?', 'One flag only. No records, no details, nothing that identifies a condition.', ['No ongoing issues', 'Managed condition', 'Ongoing treatment']],
  ['Claims in the past?', 'Roughly how many. Encrypted before it leaves your browser.', ['None', 'One', 'Two', 'Three or more']],
]

export function GetCover({ account, connect, signerRef, go, route }) {
  const [answers, setAnswers] = useState([null, null, null, null, null])
  const [cover, setCover] = useState(500)
  const [stepIdx, setStepIdx] = useState(0) // 0-4 questions, 5 cover
  const [step, setStep] = useState('')
  const [busy, setBusy] = useState(false)
  const [quote, setQuote] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dune-quote') || 'null') } catch { return null }
  })
  const [phase, setPhase] = useState(quote ? 'review' : 'form') // form | review | done
  const [bought, setBought] = useState(null)
  const answered = answers.every(a => a !== null)
  const totalSteps = 6

  async function getQuote() {
    if (!account) { connect(); setStep('Connect your wallet, then press the button again. Your answers stay on this screen — nothing has been sent anywhere yet.'); return }
    setBusy(true); setBought(null)
    try {
      const signer = signerRef.current
      setStep('Encrypting your answers in this browser… (Zama relayer, can take up to ~30 seconds)')
      const fhevm = await getFhevm(signer)
      const { encryptedValues, inputProof } = await fhevm.encryptValues({
        values: [...answers.map(value => ({ type: 'euint8', value })), { type: 'euint64', value: BigInt(cover) * U }],
        contractAddress: POOL, userAddress: account,
      })
      setStep('Asking the mock attestor to sign your encrypted answers…')
      const expiry = Math.floor(Date.now() / 1000) + 3600
      const res = await fetch('/api/attest', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: account, answers: encryptedValues.slice(0, 5), cover: encryptedValues[5], expiry }),
      })
      if (!res.ok) throw new Error('The attestor endpoint is not switched on for this deployment yet. Your answers were encrypted, but nothing was sent on-chain and nothing was charged.')
      const { signature } = await res.json()
      setStep('Pricing you on ciphertext — confirm the quote transaction in your wallet. This is a transaction and needs a little tBNB for gas.')
      const pool = new Contract(POOL, ABI, signer)
      const tx = await pool.quote(encryptedValues.slice(0, 5), encryptedValues[5], inputProof, expiry, signature)
      setStep(`Quote transaction sent. Waiting for it to land… ${tx.hash.slice(0, 10)}…`)
      const receipt = await tx.wait()
      let quoteId = null
      for (const log of receipt.logs) {
        try { const p = pool.interface.parseLog(log); if (p?.name === 'QuoteCreated') quoteId = Number(p.args.quoteId) } catch {}
      }
      if (quoteId === null) quoteId = Number(await pool.nextQuoteId()) - 1
      setStep('Quote priced. Sign the decryption permit to read your premium — a free signature, not a payment. Only you can read it.')
      const q = await pool.getQuote(quoteId)
      const premium = await userDecrypt(q[1], signer)
      const result = { quoteId, premium: formatUnits(premium, 6), cover, tx: tx.hash }
      setQuote(result); localStorage.setItem('dune-quote', JSON.stringify(result))
      setPhase('review'); setStep('')
    } catch (e) {
      setStep(friendlyError(e, 'Quote failed. Nothing was charged; try again.'))
    } finally { setBusy(false) }
  }

  async function buy() {
    if (!quote) return
    if (!account) { connect(); setStep('Reconnect the wallet that got this quote, then press Buy again.'); return }
    setBusy(true)
    try {
      const signer = signerRef.current
      const premiumUnits = BigInt(Math.round(Number(quote.premium) * 1e6))
      const token = new Contract(TOKEN, TOKEN_ABI, signer)
      const pool = new Contract(POOL, ABI, signer)
      // Relayer faucet wraps free test dollars to you — you sign nothing here.
      setStep('Loading free test dollars into your wallet (relayer, no signature from you)…')
      const fundRes = await fetch('/api/fund', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: account, quoteId: quote.quoteId }),
      })
      if (!fundRes.ok) throw new Error('The test-dollar faucet is not responding. Nothing was charged; try again in a minute.')
      // Encrypt the premium amount for the token contract; amount stays hidden.
      setStep('Encrypting your premium amount…')
      const fhevm = await getFhevm(signer)
      const { encryptedValues, inputProof } = await fhevm.encryptValues({
        values: [{ type: 'euint64', value: premiumUnits }],
        contractAddress: TOKEN, userAddress: account,
      })
      // ONE user transaction: push payment + policy creation via callback.
      setStep('One transaction: paying your premium and creating your policy. Confirm in your wallet.')
      const data = '0x' + BigInt(quote.quoteId).toString(16).padStart(64, '0')
      const tx = await token['confidentialTransferAndCall(address,bytes32,bytes,bytes)'](
        POOL, encryptedValues[0], inputProof, data)
      const receipt = await tx.wait()
      let policyId = null
      for (const log of receipt.logs) {
        try { const parsed = pool.interface.parseLog(log); if (parsed?.name === 'PolicyPending') policyId = Number(parsed.args.policyId) } catch {}
      }
      if (policyId === null) policyId = Number(await pool.nextPolicyId()) - 1
      localStorage.setItem('dune-policy', String(policyId))
      // Relayer proves paid-in-full and activates — you sign nothing here.
      setStep('Paid. Activating your policy (relayer proves paid-in-full; only that yes-or-no becomes public)…')
      let status = null
      try {
        const finRes = await fetch('/api/finalize', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ policyId }),
        })
        if (finRes.ok) status = (await finRes.json()).status
      } catch {}
      if (status === null || status === undefined) {
        const after = await pool.getPolicy(policyId)
        status = Number(after[7])
      }
      setBought({ policyId, status: POLICY_STATUS[status] })
      setPhase('done'); setStep('')
    } catch (e) {
      setStep(friendlyError(e, 'Buy stopped partway. Check My policy before retrying — you may already have a pending policy, and paying twice helps nobody.'))
    } finally { setBusy(false) }
  }

  const startAgain = () => { setQuote(null); localStorage.removeItem('dune-quote'); setPhase('form'); setStepIdx(0); setStep('') }

  return (
    <>
      <PageHead kicker="Get cover" title="Get your quote. Keep your answers private."
        lede="Six short steps. Your answers are encrypted in your browser; the contract prices the ciphertext, and only you can decrypt the premium." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
      <div className="form-column">
        {phase === 'form' && (
          <section className="surface form-card" aria-label="Quote form">
            <div className="progress-head">
              <span>Step {stepIdx + 1} of {totalSteps}</span>
              <span>{stepIdx < 5 ? 'Your answers' : 'Cover amount'}</span>
            </div>
            <div className="progress" role="progressbar" aria-valuenow={stepIdx + 1} aria-valuemin="1" aria-valuemax={totalSteps}
              aria-label={`Step ${stepIdx + 1} of ${totalSteps}`}>
              <span style={{ width: `${((stepIdx + 1) / totalSteps) * 100}%` }} />
            </div>
            {stepIdx < 5 ? (
              <>
                <h2 className="question">{QUESTIONS[stepIdx][0]}</h2>
                <p className="hint">{QUESTIONS[stepIdx][1]}</p>
                <div className="answergrid" role="radiogroup" aria-label={QUESTIONS[stepIdx][0]}>
                  {QUESTIONS[stepIdx][2].map((opt, oi) => (
                    <button key={opt} role="radio" aria-checked={answers[stepIdx] === oi}
                      className={answers[stepIdx] === oi ? 'answer on' : 'answer'}
                      onClick={() => setAnswers(a => a.map((v, i) => (i === stepIdx ? oi : v)))}>
                      <span>{opt}</span>
                      <span className="answer-mark" aria-hidden="true">{answers[stepIdx] === oi ? '✓' : ''}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2 className="question">How much cover do you want?</h2>
                <p className="hint">Paid if you cannot work and a claim is approved. Cover lasts 30 days. The amount itself is encrypted too.</p>
                <div className="cover-amount">{cover.toLocaleString()} <span>cUSD</span></div>
                <input type="range" min="10" max="5000" step="10" value={cover}
                  onChange={e => setCover(Number(e.target.value))} aria-label="Cover amount in cUSD" />
                <div className="stepper" role="group" aria-label="Cover presets">
                  {[100, 500, 1000, 2500].map(v => (
                    <button key={v} className={cover === v ? 'chip on' : 'chip'} aria-pressed={cover === v}
                      onClick={() => setCover(v)}>{v.toLocaleString()}</button>
                  ))}
                </div>
                <p className="hint">Premium tiers run 2%–8% of cover, so roughly {(cover * 0.02).toFixed(0)}–{(cover * 0.08).toFixed(0)} cUSD here.
                  That range is an estimate — your real premium is computed on-chain from your encrypted answers.</p>
              </>
            )}
            <Status msg={step} />
            <div className="form-nav">
              <Btn kind="ghost" disabled={stepIdx === 0 || busy} onClick={() => setStepIdx(i => i - 1)}>Back</Btn>
              {stepIdx < 5 ? (
                <Btn disabled={answers[stepIdx] === null} onClick={() => setStepIdx(i => i + 1)}>
                  {answers[stepIdx] === null ? 'Choose an answer to continue' : 'Continue'}
                </Btn>
              ) : (
                <Btn kind="accent" onClick={getQuote} busy={busy} disabled={!answered}>
                  {busy ? 'Working — keep this tab open' : account ? 'Encrypt answers & get my price' : 'Connect wallet to get your quote'}
                </Btn>
              )}
            </div>
            <p className="fineprint">No wallet needed until the last step. Answer checking uses a mock attestor in this demo:
              it signs that your encrypted answers are well-formed. In production that signature comes from a real verifier.</p>
          </section>
        )}

        {phase === 'review' && quote && (
          <section className="surface form-card" aria-label="Review your quote">
            <div className="progress-head"><span>Review</span><span>Quote #{quote.quoteId}</span></div>
            <div className="progress" aria-hidden="true"><span style={{ width: '100%' }} /></div>
            <h2 className="question">Your premium</h2>
            <div className="cover-amount">{Number(quote.premium).toLocaleString()} <span>cUSD</span></div>
            <p className="hint">Only you can see this number. On-chain it is a ciphertext handle.
              <a href={`https://testnet.bscscan.com/tx/${quote.tx}`} target="_blank" rel="noreferrer"> See the quote transaction</a> — the amount is not in it.</p>
            <dl className="stat-rows">
              <div><dt>Cover</dt><dd>{Number(quote.cover).toLocaleString()} cUSD</dd></div>
              <div><dt>Term</dt><dd>30 days from purchase</dd></div>
              <div><dt>Covers</dt><dd>Income interruption: you cannot work, jury approves the trigger</dd></div>
              <div><dt>Does not cover</dt><dd>Anything outside that trigger; one claim per policy; duplicate claims pay zero</dd></div>
              <div><dt>How you pay</dt><dd>Confidential cUSD. Paying short voids the policy and auto-refunds</dd></div>
            </dl>
            <p className="hint">Buying is one transaction. A relayer loads free test dollars and activates
              your policy afterwards — you only confirm the payment itself.</p>
            <Status msg={step} />
            <div className="form-nav">
              <Btn kind="ghost" disabled={busy} onClick={startAgain}>Start a new quote</Btn>
              <Btn kind="accent" onClick={buy} busy={busy}>{busy ? 'Working — keep this tab open' : 'Buy this policy'}</Btn>
            </div>
          </section>
        )}

        {phase === 'done' && bought && (
          <section className="surface form-card" aria-label="Policy confirmation">
            <div className="kicker">Policy #{bought.policyId}</div>
            <h2 className="question">{bought.status}</h2>
            <p className="hint">Your cover and premium stay encrypted. The policy status is public; the amounts are yours.
              If you need to claim, a 2-of-3 jury checks the trigger without seeing any amounts.</p>
            <div className="btnrow">
              <Btn onClick={() => go('policy')}>View my policy</Btn>
              <Btn kind="second" onClick={() => go('claim')}>How claiming works</Btn>
            </div>
          </section>
        )}
      </div>
      </div>
    </>
  )
}

export function MyPolicy({ account, connect, signerRef, go, route }) {
  const [id, setId] = useState(() => localStorage.getItem('dune-policy') || '')
  const [info, setInfo] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [decrypted, setDecrypted] = useState(null)

  // If we already know the holder's policy number, show it without a click.
  useEffect(() => { if (id) lookup(id) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function lookup(target) {
    const pid = parseInt(target ?? id, 10)
    if (Number.isNaN(pid) || pid < 1) { setMsg('Enter a policy number, for example 1.'); return }
    setBusy(true); setDecrypted(null)
    try {
      const p = await readPool().getPolicy(pid)
      if (p[0] === '0x0000000000000000000000000000000000000000') {
        setInfo(null); setMsg(`Policy ${pid} does not exist yet. Policy numbers start at 1.`); return
      }
      setInfo({ id: pid, holder: p[0], coverHandle: p[2], premiumHandle: p[3],
        start: Number(p[5]), expiry: Number(p[6]), status: POLICY_STATUS[Number(p[7])] })
      setMsg('')
    } catch { setMsg('That policy could not be read. Check the number and your connection, then try again.') }
    finally { setBusy(false) }
  }

  async function decryptMine() {
    if (!account) { connect(); setMsg('Connect the holder wallet, then press decrypt again. Decrypting is a free signature, not a payment.'); return }
    if (info.holder.toLowerCase() !== account.toLowerCase()) {
      setMsg('This policy belongs to a different wallet. Only its holder can decrypt the amounts — that is the product working as designed.'); return
    }
    setBusy(true); setMsg('Sign the decryption permit in your wallet — a free signature, not a payment…')
    try {
      const cover = await userDecrypt(info.coverHandle, signerRef.current)
      const premium = await userDecrypt(info.premiumHandle, signerRef.current)
      setDecrypted({ cover: formatUnits(cover, 6), premium: formatUnits(premium, 6) })
      setMsg('')
    } catch (e) { setMsg(friendlyError(e, 'Decryption failed. Try again.')) }
    finally { setBusy(false) }
  }

  return (
    <>
      <PageHead kicker="My policy" title="Your cover, your numbers."
        lede="Anyone can look up a policy status. The cover and premium decrypt only for the holder's wallet." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
      <div className="form-column">
        <section className="surface form-card" aria-label="Policy lookup">
          <h2 className="question">Find a policy</h2>
          <label className="field-label" htmlFor="policy-id">Policy number</label>
          <div className="lookup">
            <input id="policy-id" inputMode="numeric" placeholder="e.g. 1" value={id}
              onChange={e => setId(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && lookup()} />
            <Btn onClick={() => lookup()} busy={busy}>{busy ? 'Reading…' : 'Look up'}</Btn>
          </div>
          <Status msg={msg} />
          {info && (
            <div className="record-card">
              <div className="record-top"><span>Dune policy</span><strong>#{info.id}</strong></div>
              <div className="record-status">{info.status}</div>
              <dl className="stat-rows">
                <div><dt>Holder</dt><dd>{short(info.holder)}</dd></div>
                <div><dt>Started</dt><dd>{info.start ? new Date(info.start * 1000).toLocaleDateString() : '—'}</dd></div>
                <div><dt>Ends</dt><dd>{info.expiry ? new Date(info.expiry * 1000).toLocaleDateString() : '—'}</dd></div>
                <div><dt>Cover</dt><dd>{decrypted ? `${Number(decrypted.cover).toLocaleString()} cUSD` : 'Encrypted'}</dd></div>
                <div><dt>Premium paid</dt><dd>{decrypted ? `${Number(decrypted.premium).toLocaleString()} cUSD` : 'Encrypted'}</dd></div>
              </dl>
              {!decrypted && <Btn onClick={decryptMine} busy={busy} className="wide">
                {account ? 'Decrypt my amounts' : 'Connect holder wallet to decrypt'}</Btn>}
              <div className="btnrow">
                <Btn kind="second" onClick={() => go('claim')}>File a claim</Btn>
                <a className="btn btn-second" href={`https://testnet.bscscan.com/address/${POOL}`} target="_blank" rel="noreferrer">Contract on BscScan</a>
              </div>
            </div>
          )}
        </section>
        <section className="surface form-card">
          <h2 className="question">No policy yet?</h2>
          <p className="hint">Five private questions and a cover amount. A price nobody else can see.</p>
          <Btn onClick={() => go('cover')} className="wide">Get cover</Btn>
        </section>
      </div>
      </div>
    </>
  )
}

export function Pool({ pool, err, loading, reload, account, connect, signerRef, go, route }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function runCheck() {
    if (!account) { connect(); setMsg('Connect a wallet to run the check — it is a transaction, so it needs a little tBNB for gas. Reading the result above needs no wallet.'); return }
    setBusy(true)
    try {
      const signer = signerRef.current
      const c = new Contract(POOL, ABI, signer)
      setMsg('Asking the contract to compare pool funds against total cover — confirm in your wallet…')
      await (await c.requestSolvencyCheck()).wait()
      setMsg('Decrypting the single yes-or-no answer with KMS signatures…')
      const fhevm = await getFhevm(signer)
      const handle = await c.pendingSolvencyHandle()
      const res = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [handle] })
      setMsg('Recording the proof on-chain…')
      await (await c.finalizeSolvency(res.checkSignaturesArgs.handlesList,
        res.checkSignaturesArgs.abiEncodedCleartexts, res.checkSignaturesArgs.decryptionProof)).wait()
      await reload()
      setMsg('Done. The status above is fresh from the contract.')
    } catch (e) { setMsg(friendlyError(e, 'Solvency check failed. The previous proof above still stands; try again.')) }
    finally { setBusy(false) }
  }
  return (
    <>
      <PageHead kicker="The pool" title="Can the pool pay?"
        lede="One mutual pool holds every premium. Solvency is proven on encrypted totals and reveals exactly one bit: yes or no." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
      <div className="pool-grid">
        <PoolStatus pool={pool} err={err} loading={loading} reload={reload} />
        <section className="surface" aria-label="Run a solvency check">
          <h2>Verify it yourself</h2>
          <p>Anyone can re-run the solvency check — including you, right now. The contract compares encrypted
            pool funds against encrypted total cover; KMS signatures verify the single yes-or-no before it is recorded.</p>
          <p>Reserves and total cover are never published, by design: publishing them would leak how much
            cover members hold. Solvency is reported, not enforced — a short pool would show here in public.</p>
          <Btn onClick={runCheck} busy={busy} className="wide">
            {busy ? 'Proving…' : account ? 'Run a fresh solvency check' : 'Connect wallet to run the check'}</Btn>
          <Status msg={msg} />
          <div className="btnrow">
            <a className="btn btn-second" href={`https://testnet.bscscan.com/address/${POOL}`} target="_blank" rel="noreferrer">CoverPool on BscScan</a>
            <a className="btn btn-second" href={`https://sourcify.dev/#/lookup/${POOL}`} target="_blank" rel="noreferrer">Verified source</a>
          </div>
        </section>
      </div>
      </div>
    </>
  )
}

export function Claim({ account, connect, signerRef, go, route }) {
  const [policyId, setPolicyId] = useState(() => localStorage.getItem('dune-policy') || '')
  const [claimId, setClaimId] = useState('')
  const [info, setInfo] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [payout, setPayout] = useState(null)

  async function file() {
    if (!account) { connect(); setMsg('Connect the policy holder wallet, then press File claim again. Tracking a claim below needs no wallet.'); return }
    const pid = parseInt(policyId, 10)
    if (Number.isNaN(pid) || pid < 1) { setMsg('Enter your policy number first.'); return }
    setBusy(true)
    try {
      setMsg('Filing your claim — confirm in your wallet…')
      const c = new Contract(POOL, ABI, signerRef.current)
      const tx = await c.fileClaim(pid)
      const receipt = await tx.wait()
      let cid = null
      for (const log of receipt.logs) {
        try { const p = c.interface.parseLog(log); if (p?.name === 'ClaimFiled') cid = Number(p.args.claimId) } catch {}
      }
      if (cid === null) cid = Number(await c.nextClaimId()) - 1
      setClaimId(String(cid))
      setMsg(`Claim #${cid} filed. It now needs 2 of 3 jury approvals. Jurors see the trigger, never your amounts.`)
      await check(cid)
    } catch (e) { setMsg(friendlyError(e, 'Filing failed. Is the policy active, unexpired, and held by this wallet?')) }
    finally { setBusy(false) }
  }

  async function check(target) {
    const cid = parseInt(target ?? claimId, 10)
    if (Number.isNaN(cid) || cid < 1) { setMsg('Enter a claim number to check it. Claim numbers start at 1.'); return }
    setBusy(true)
    try {
      const cl = await readPool().getClaim(cid)
      setInfo({ id: cid, policyId: Number(cl[0]), claimant: cl[1], eligible: cl[2],
        approvals: Number(cl[3]), executed: cl[4], payoutHandle: cl[5] })
    } catch { setMsg('That claim could not be read. Check the number and try again.') }
    finally { setBusy(false) }
  }

  async function approve() {
    if (!account) { connect(); setMsg('Connect a juror wallet, then press approve again.'); return }
    setBusy(true)
    try {
      const c = new Contract(POOL, ABI, signerRef.current)
      if (!(await c.isJuror(account))) { setMsg('This wallet is not a juror. Jury approval needs a juror wallet — that separation is the point.'); return }
      setMsg('Approving as juror — confirm in your wallet…')
      await (await c.approveClaim(info.id)).wait()
      await check(info.id)
      setMsg('Approval recorded.')
    } catch (e) { setMsg(friendlyError(e, 'Approval failed.')) }
    finally { setBusy(false) }
  }

  async function decryptPayout() {
    if (!account) { connect(); setMsg('Connect the claimant wallet, then press decrypt again. It is a free signature, not a payment.'); return }
    setBusy(true)
    try {
      const v = await userDecrypt(info.payoutHandle, signerRef.current)
      setPayout(formatUnits(v, 6))
    } catch (e) { setMsg(friendlyError(e, 'Only the claimant can decrypt the payout.')) }
    finally { setBusy(false) }
  }

  return (
    <>
      <PageHead kicker="Claim" title="Claim without exposing your cover."
        lede="A 2-of-3 jury approves the trigger without seeing any amounts. The payout stays encrypted; only you can decrypt it." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
      <div className="form-column">
        <section className="surface form-card" aria-label="File a claim">
          <h2 className="question">File a claim</h2>
          <label className="field-label" htmlFor="claim-policy-id">Your policy number</label>
          <div className="lookup">
            <input id="claim-policy-id" inputMode="numeric" placeholder="e.g. 1" value={policyId}
              onChange={e => setPolicyId(e.target.value)} />
            <Btn onClick={file} busy={busy}>{busy ? 'Working…' : account ? 'File claim' : 'Connect wallet to claim'}</Btn>
          </div>
          <p className="hint">One claim per policy. Filing is public; your cover and payout are not.
            Ineligible or duplicate claims pay exactly zero, enforced by the contract.</p>
        </section>
        <section className="surface form-card" aria-label="Track a claim">
          <h2 className="question">Track a claim</h2>
          <label className="field-label" htmlFor="claim-id">Claim number</label>
          <div className="lookup">
            <input id="claim-id" inputMode="numeric" placeholder="e.g. 1" value={claimId}
              onChange={e => setClaimId(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && check()} />
            <Btn kind="second" onClick={() => check()} busy={busy}>Check status</Btn>
          </div>
          {info && (
            <div className="record-card">
              <div className="record-top"><span>Dune claim</span><strong>#{info.id}</strong></div>
              <div className="record-status">
                {info.executed ? (payout !== null && Number(payout) > 0 ? 'Paid' : 'Executed') : `${info.approvals} of 2 jury approvals`}
              </div>
              <dl className="stat-rows">
                <div><dt>Policy</dt><dd>#{info.policyId}</dd></div>
                <div><dt>Claimant</dt><dd>{short(info.claimant)}</dd></div>
                <div><dt>Eligible</dt><dd>{info.eligible ? 'Yes' : 'No — pays zero'}</dd></div>
                <div><dt>Payout</dt><dd>{payout !== null ? `${Number(payout).toLocaleString()} cUSD` : 'Encrypted'}</dd></div>
              </dl>
              <div className="btnrow">
                {!info.executed && <Btn onClick={approve} busy={busy}>Approve as juror</Btn>}
                {info.executed && payout === null && <Btn onClick={decryptPayout} busy={busy}>Decrypt my payout</Btn>}
                <Btn kind="second" onClick={() => go('policy')}>My policy</Btn>
              </div>
            </div>
          )}
          <Status msg={msg} />
        </section>
        <p className="fineprint">Demo honesty: the jury is three wallets we control and the trigger check is mocked.
          Payout privacy, eligibility maths and the zero-pay path are enforced by the contract itself.</p>
      </div>
      </div>
    </>
  )
}

export function How({ go, route }) {
  const rows = [
    ['Your answers', 'You', 'No', 'No', 'No'],
    ['Risk score', 'No one', 'No', 'No', 'No'],
    ['Premium', 'You', 'Pulls it', 'No', 'No'],
    ['Cover amount', 'You', 'Yes', 'No', 'No'],
    ['Claim payout', 'You', 'No', 'No', 'No'],
    ['Solvent: yes or no', 'Yes', 'Yes', 'Yes', 'Yes'],
  ]
  return (
    <>
      <PageHead kicker="How it works" title="Priced on answers nobody can read."
        lede="Normal insurance takes your data and keeps it. Dune encrypts five banded answers in your browser and prices the ciphertext with Zama FHE." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
      <ol className="steps-list">
        {[
          ['Answer privately', 'Five banded questions — age, income steadiness, work risk, health flag, past claims — encrypted in your browser before anything leaves it. A mock attestor signs that the encrypted answers are well-formed; production needs a real verifier.', 'keychain.png'],
          ['Priced on ciphertext', 'The contract computes a weighted risk score and a premium tier (2%–8% of cover) on encrypted values. Nobody can decrypt the score — not us, not you. Only you can decrypt your premium.', 'sticker.png'],
          ['Pay confidentially', 'The premium moves in confidential cUSD into one mutual pool. Paying short voids the policy and auto-refunds; the paid-in-full proof reveals one yes-or-no, never the amount.', 'coins.png'],
          ['The pool proves itself', 'Anyone can run the solvency check. Encrypted funds are compared with encrypted total cover, and one KMS-verified yes-or-no is recorded in public.', 'oasis.png'],
          ['Claim quietly', 'A 2-of-3 jury approves the trigger without seeing amounts. The payout is your encrypted cover; ineligible or duplicate claims pay exactly zero.', 'ticket.png'],
        ].map(([title, text, asset], i) => (
          <li key={title} className="step-row">
            <span className="step-num" aria-hidden="true">{i + 1}</span>
            <div><h2>{title}</h2><p>{text}</p></div>
            <img src={`/assets/${asset}`} alt="" aria-hidden="true" />
          </li>
        ))}
      </ol>
      <section className="surface" aria-label="Who can decrypt what">
        <h2>Who can decrypt what</h2>
        <div className="decrypt-rows" role="table" aria-label="Decryption access by value">
          <div className="decrypt-row head" role="row">
            <span role="columnheader">Value</span><span role="columnheader">You</span>
            <span role="columnheader">Pool</span><span role="columnheader">Jury</span><span role="columnheader">Public</span>
          </div>
          {rows.map(r => (
            <div className="decrypt-row" role="row" key={r[0]}>
              <span role="cell">{r[0]}</span>{r.slice(1).map((c, i) => <span role="cell" key={i}>{c}</span>)}
            </div>
          ))}
        </div>
        <p className="hint">Addresses, timing and policy existence are public. Amounts, answers and scores are not.
          Your premium tier can hint at a risk band — that limit is real and stated plainly.</p>
      </section>
      <section className="surface" aria-label="Honest limits">
        <h2>Honest limits</h2>
        <ul className="limits">
          <li><strong>Mock attestor.</strong> Answer checking is a demo signer today; production needs a real verifier so people cannot lie about their bands.</li>
          <li><strong>Jury claims.</strong> Three wallets we control approve triggers in this demo.</li>
          <li><strong>Simple risk model.</strong> Weighted bands and four premium tiers, invented for the demo.</li>
          <li><strong>Solvency reported, not enforced.</strong> The proof is public; topping up a short pool is governance, not code, for now.</li>
          <li><strong>Testnet mutual pool.</strong> Not a licensed insurer, no real money.</li>
        </ul>
        <div className="btnrow">
          <Btn onClick={() => go('cover')}>Get cover</Btn>
          <a className="btn btn-second" href={`https://sourcify.dev/#/lookup/${POOL}`} target="_blank" rel="noreferrer">Read the verified contract</a>
        </div>
      </section>
      </div>
    </>
  )
}
