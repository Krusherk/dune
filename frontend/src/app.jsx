import React, { useEffect, useRef, useState } from 'react'
import { BrowserProvider, Contract, JsonRpcProvider, formatEther, formatUnits } from 'ethers'
import { BSCSCAN_ADDR, BSCSCAN_TX, BNB_FAUCET_URL, CLAIM_ONE_PROOF, POOL_PROOF_TXS, SOURCIFY_URL, V2_CONTRACTS } from './proof.js'

export const POOL = '0x9E3ae4F753330dB6f872E1e427A4D882d2C6E8a5'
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
  if (/insufficient funds|insufficient balance|gas required exceeds/i.test(m)) return 'Not enough tBNB for gas. This is testnet money only — top up this wallet from a BNB testnet faucet, then try again. Nothing was charged.'
  if (/nonce|replacement transaction|already known/i.test(m)) return 'Your wallet has a stuck or duplicate transaction. Wait a minute, check My policy, then try once more. Do not keep pressing the button.'
  if (/timeout|timed out|deadline/i.test(m)) return 'That took too long and may still land. Wait a minute and check My policy / claim status before retrying — retrying blind can duplicate it.'
  if (/execution reverted|CALL_EXCEPTION|revert/i.test(m)) return 'The contract refused that. Common causes: quote expired, wrong wallet, policy not active, or claim already filed. Nothing was charged for a reverted transaction beyond gas.'
  if (/HTTP error|Failed to fetch|NetworkError|relayer/i.test(m)) return 'The encryption service could not be reached just now. Nothing was sent on-chain and nothing was charged — check your connection and try again.'
  // Never dump raw RPC / hex errors on a first-time phone user.
  if (m.length > 180 || /0x[0-9a-f]{40,}/i.test(m)) return fallback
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

export async function userDecryptMany(handles, signer) {
  const fhevm = await getFhevm(signer)
  const transportKeyPair = await fhevm.generateTransportKeyPair()
  // ONE free signature covers every handle — never make the user sign per value.
  const signedPermit = await fhevm.signDecryptionPermit({
    contractAddresses: [POOL],
    startTimestamp: Math.floor(Date.now() / 1000),
    durationSeconds: 24 * 3600,
    signerAddress: await signer.getAddress(),
    transportKeyPair, signer,
  })
  const values = await fhevm.decryptValues({
    encryptedValues: handles, contractAddress: POOL, transportKeyPair, signedPermit,
  })
  return values.map(v => v.value)
}
export async function userDecrypt(handle, signer) {
  return (await userDecryptMany([handle], signer))[0]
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
  const bad = /failed|cancelled|not enough|refused|wrong|paused|unavailable|stuck/i.test(msg)
  return <p className={`status ${tone || (bad ? 'bad' : '')}`} role={bad ? 'alert' : 'status'} aria-live="polite">{msg}</p>
}




export function GasBanner({ account }) {
  const [bal, setBal] = useState(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [resMsg, setResMsg] = useState('')
  const [txHash, setTxHash] = useState('')

  const checkBal = async addr => {
    if (!addr) { setBal(null); return }
    try {
      const b = await new JsonRpcProvider(RPC, 97).getBalance(addr)
      setBal(Number(formatEther(b)))
    } catch {
      setBal(null)
    }
  }

  useEffect(() => {
    setResMsg(''); setTxHash('')
    checkBal(account)
  }, [account])

  if (!account || bal === null || bal >= 0.002) return null

  async function requestGas() {
    setBusy(true); setResMsg(''); setTxHash('')
    try {
      const res = await fetch('/api/faucet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: account }),
      })
      const data = await res.json().catch(() => ({}))
      if (data.funded) {
        setTxHash(data.tx || '')
        setResMsg(`Sent ${data.amount || '0.0025'} tBNB test gas. Refreshing balance…`)
        await checkBal(account)
      } else if (data.alreadyFunded) {
        setResMsg(`Your wallet already has ${data.balance} tBNB.`)
        await checkBal(account)
      } else {
        setResMsg(data.error || 'Could not drip test gas right now. Use the BNB Chain testnet faucet link below.')
      }
    } catch {
      setResMsg('Could not reach the gas faucet endpoint. Use the BNB Chain testnet faucet link below.')
    } finally {
      setBusy(false)
    }
  }

  async function copyAddr() {
    try { await navigator.clipboard.writeText(account) } catch {
      const t = document.createElement('textarea'); t.value = account; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="gas-banner" aria-label="Testnet gas check">
      <div className="gas-banner-top">
        <div>
          <h3>Your wallet needs a little tBNB for gas</h3>
          <p>
            Quote and buy transactions run on BNB Smart Chain testnet (chain 97). Grab a free 0.0025 tBNB test-gas drip below, or top up directly from the BNB Chain faucet.
          </p>
        </div>
        <span className="gas-bal-pill">{bal.toFixed(4)} tBNB</span>
      </div>
      <div className="gas-actions">
        <Btn onClick={requestGas} busy={busy}>{busy ? 'Sending test gas…' : 'Get test gas (tBNB)'}</Btn>
        <Btn kind="second" onClick={copyAddr}>{copied ? 'Address copied ✓' : 'Copy address'}</Btn>
        <a className="btn btn-second" href={BNB_FAUCET_URL} target="_blank" rel="noreferrer">BNB testnet faucet ↗</a>
      </div>
      {resMsg && (
        <p className="gas-msg" role="status">
          {resMsg}{' '}
          {txHash && <a href={BSCSCAN_TX(txHash)} target="_blank" rel="noreferrer">View tx on BscScan ↗</a>}
        </p>
      )}
    </section>
  )
}

export function ClaimOneProofCard({ compact, go }) {
  return (
    <div className="proof-card" aria-label="Verified Claim 1 on Policy 1">
      <div className="proof-summary">
        <div className="proof-kpi ok"><label>Claim #1 / Policy #1</label><b>Paid</b></div>
        <div className="proof-kpi"><label>Jury quorum</label><b>2 of 3 approved</b></div>
        <div className="proof-kpi"><label>Risk score ACL</label><b>Nobody (0 grants)</b></div>
        <div className="proof-kpi ok"><label>Pool solvency</label><b>SOLVENT = Yes</b></div>
      </div>
      <ol className="proof-steps">
        {CLAIM_ONE_PROOF.steps.map(s => (
          <li className="proof-step" key={s.step}>
            <span className="proof-step-num">{s.step}</span>
            <div className="proof-step-body">
              <b>{s.label}</b>
              <span>{s.detail}</span>
            </div>
            <div className="proof-step-meta">
              <small>Block {s.block.toLocaleString()}</small>
              <a className="tx-pill" href={BSCSCAN_TX(s.tx)} target="_blank" rel="noreferrer">
                {s.tx.slice(0, 8)}…{s.tx.slice(-4)} ↗
              </a>
            </div>
          </li>
        ))}
      </ol>
      {compact && go && (
        <div className="btnrow">
          <Btn kind="second" onClick={() => go('proof')}>Open full proof view</Btn>
          <a className="btn btn-second" href={SOURCIFY_URL} target="_blank" rel="noreferrer">Verify source on Sourcify ↗</a>
        </div>
      )}
    </div>
  )
}

export function LiveProof({ pool, err, go, route }) {
  const solvent = err ? 'Unavailable' : !pool ? 'Reading…' : pool.known ? (pool.solvent ? 'Yes' : 'No') : 'Not checked'
  return (
    <>
      <PageHead
        kicker="Live on-chain proof"
        title="Completed Claim #1 on CoverPool v3."
        lede="Read-only verification with zero wallet connection and zero gas. Every link below opens the real BSC testnet (chain 97) transaction on BscScan."
      />
      <div className="app-shell">
        <AppNav route={route} go={go} />
        <ClaimOneProofCard go={go} />

        <section className="surface" style={{ marginTop: 16 }} aria-label="Contract and solvency proofs">
          <h2>Contract, reserve, and solvency proofs</h2>
          <p>
            CoverPool v3 (<code>{V2_CONTRACTS.coverPool}</code>) is Sourcify exact-match verified (superseding previous v2 deployment <code>0x505c…aa05c</code> to enable live auto-jury voting). Current on-chain solvency check: <strong>{solvent}</strong>.
          </p>
          <ol className="proof-steps">
            {POOL_PROOF_TXS.map((item, idx) => (
              <li className="proof-step" key={item.tx}>
                <span className="proof-step-num">0{idx + 1}</span>
                <div className="proof-step-body">
                  <b>{item.label}</b>
                  <span>{item.note}</span>
                </div>
                <div className="proof-step-meta">
                  <a className="tx-pill" href={BSCSCAN_TX(item.tx)} target="_blank" rel="noreferrer">
                    {item.tx.slice(0, 8)}…{item.tx.slice(-4)} ↗
                  </a>
                </div>
              </li>
            ))}
          </ol>
          <div className="btnrow">
            <a className="btn" href={SOURCIFY_URL} target="_blank" rel="noreferrer">Sourcify exact match ↗</a>
            <a className="btn btn-second" href={BSCSCAN_ADDR(V2_CONTRACTS.coverPool)} target="_blank" rel="noreferrer">CoverPool on BscScan ↗</a>
            <Btn kind="second" onClick={() => go('cover')}>Try Get Cover yourself</Btn>
          </div>
        </section>
      </div>
    </>
  )
}

const NAV = [
  ['app', 'Home'], ['cover', 'Get cover'], ['policy', 'My policy'],
  ['pool', 'Pool'], ['claim', 'Claim'], ['proof', 'Proof'], ['docs', 'Docs'],
]
const BOTTOM = [['app', 'Home'], ['cover', 'Get cover'], ['policy', 'Policy'], ['pool', 'Pool']]

export function Shell({ route, go, account, connect, walletMsg, connectButton, children, bare }) {
  const [menu, setMenu] = useState(false)
  const nav = r => { setMenu(false); go(r) }
  if (bare) return (
    <div className={`frame route-${route}`}>
      {connectButton}
      {walletMsg && <div className="wallet-toast" role="status">{walletMsg}</div>}
      <main className="shell-bare">{children}</main>
    </div>
  )
  return (
    <div className={`frame route-${route}`}>
      <header className="appbar">
        <button className="wordmark" onClick={() => nav('home')} aria-label="Dune home">
          <img className="logo-mark" src="/logo.svg" alt="" aria-hidden="true" /><span className="word">DUNE</span>
        </button>
        <nav className="appnav" aria-label="Primary">
          {NAV.map(([r, label]) => (
            <button key={r} className={route === r ? 'on' : ''} aria-current={route === r ? 'page' : undefined}
              onClick={() => nav(r)}>{label === 'Home' ? 'Dashboard' : label}</button>
          ))}
        </nav>
        <div className="appbar-actions">
          <span className="net-pill"><span className="net-dot" aria-hidden="true" />BNB Testnet</span>
          {connectButton || <button className="connect" onClick={connect}>{account ? short(account) : 'Connect wallet'}</button>}
          <button className="burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
          </button>
        </div>
      </header>
      {walletMsg && <div className="wallet-toast" role="status">{walletMsg}</div>}
      <main className="shell-main">{children}</main>
      {menu && (
        <div className="menu-sheet" role="menu" aria-label="Menu">
          {[...NAV, ['how', 'How it works'], ['home', 'About Dune']].map(([r, label]) => (
            <button key={r} role="menuitem" className={route === r ? 'on' : ''} onClick={() => nav(r)}>{label === 'Home' ? 'Dashboard' : label}</button>
          ))}
          <button role="menuitem" onClick={() => setMenu(false)}>Close</button>
        </div>
      )}
      <nav className="bottomnav" aria-label="Primary mobile">
        {BOTTOM.map(([r, label]) => (
          <button key={r} className={route === r ? 'on' : ''} aria-current={route === r ? 'page' : undefined}
            onClick={() => nav(r)}>{label}</button>
        ))}
        <button className={menu || route === 'claim' || route === 'proof' || route === 'how' || route === 'docs' ? 'on' : ''} aria-expanded={menu}
          onClick={() => setMenu(m => !m)}>More</button>
      </nav>
      <footer className="app-footer"><span>© 2026 Dune · Testnet only</span><span>BNB Testnet · Zama FHE · ERC-7984</span></footer>
    </div>
  )
}

export function AppNav() { return null }

export function PageHead({ kicker, title, lede }) {
  return (
    <div className="pagehead">
      <div className="kicker"><span className="br">{'{'}</span> {kicker} <span className="br">{'}'}</span></div>
      <h1>{title}</h1>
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
  const solvent = err ? 'Unavailable' : pool ? (pool.known ? (pool.solvent ? 'Yes' : 'No') : 'Not checked') : 'Reading…'
  const cards = [
    ['+', 'Get cover', 'Five encrypted answers, one price', 'Quote', 'cover'],
    ['◉', 'Reveal premium', 'One free signature, only you', 'Decrypt', 'policy'],
    ['✓', 'Check solvency', 'One public boolean, nothing more', 'Pool', 'pool'],
  ]
  return (
    <>
      <GasBanner account={account} />
      <div className="app-hero">
        <span className="app-chip">New on Dune</span>
        <h1>Confidential Cover</h1>
        <p>Income cover is now onchain without the disclosure. Answer five encrypted questions and discover your price — only you can read it.</p>
        <div className="app-herofoot">
          <button className="cta" onClick={() => go('cover')}>Get cover <span className="cta-arrow" aria-hidden="true">→</span></button>
          <div className="app-meta"><label>Premium</label><b>2–8%</b></div>
          <div className="app-meta"><label>Period</label><b>30 days</b></div>
          <div className="app-meta"><label>Pool solvent</label><b>{solvent}</b></div>
        </div>
      </div>

      <section className="app-section" aria-label="Featured actions">
        <div className="app-shead">
          <div><h2>Featured Actions</h2><p className="app-sub">The three things you can do with your cover.</p></div>
          <div className="app-view">
            <small>{pool ? `Live · read ${new Date(pool.readAt).toLocaleTimeString()}` : err ? 'Pool unavailable' : 'Reading contract'}</small>
            <button onClick={() => go('how')}>View all →</button>
          </div>
        </div>
        <div className="feat">
          {cards.map(([icon, title, desc, tag, r]) => (
            <button key={title} className="feat-card" onClick={() => go(r)}>
              <span className="rank">NEW</span>
              <span className="corner" aria-hidden="true"><i /><i /><i /><i /></span>
              <span className="cardfoot"><span className="avatar" aria-hidden="true">{icon}</span>
                <span><b>{title}</b><span className="desc">{desc}</span><span className="tag">{tag}</span></span></span>
            </button>
          ))}
        </div>
      </section>

      <section className="app-section" aria-label="Pool activity">
        <div className="monohead">Pool activity</div>
        {err ? (
          <div className="state-box error" role="alert">
            <strong>Pool data temporarily unavailable</strong><p>{err}</p>
            <Btn kind="second" onClick={reload} busy={loading}>{loading ? 'Retrying…' : 'Try again'}</Btn>
          </div>
        ) : !pool ? (
          <div className="state-box" role="status"><span className="spinner dark" aria-hidden="true" /> Reading the CoverPool contract…</div>
        ) : (
          <div className="app-table" role="table" aria-label="Live pool numbers">
            <div className="app-row app-row-head" role="row"><span>Item</span><span>Count</span><span>Detail</span><span>Status</span></div>
            <div className="app-row" role="row"><b>Policies created</b><span>{pool.policies}</span><span>Cover encrypted</span><span><span className="badge">Live</span></span></div>
            <div className="app-row" role="row"><b>Quotes priced</b><span>{pool.quotes}</span><span>On ciphertext</span><span><span className="badge">Live</span></span></div>
            <div className="app-row" role="row"><b>Claims filed</b><span>{pool.claims}</span><span>Jury decides trigger</span><span>{pool.claims ? 'Filed' : 'None'}</span></div>
            <div className="app-row" role="row"><b>Pool solvency</b><span>{solvent}</span><span>Public boolean</span><span>{pool.known ? <span className="badge">{pool.solvent ? 'Solvent' : 'Not solvent'}</span> : 'Not checked'}</span></div>
          </div>
        )}
        <div className="btnrow">
          <Btn kind="second" onClick={() => go('claim')}>File a claim</Btn>
          {!account && <Btn kind="second" onClick={connect}>Connect wallet</Btn>}
          <button className="text-link" onClick={() => go('pool')}>How solvency works →</button>
        </div>
      </section>

      <section className="app-section" aria-label="How it works">
        <div className="monohead">How it works, in plain words</div>
        <div className="app-table">
          {[
            ['Answer five questions', 'Bands, not exact values. Encrypted in your browser before anything is sent.'],
            ['The contract prices the ciphertext', 'Your score and premium are worked out without decrypting your answers.'],
            ['Only you read your price', 'Reveal your premium with a free signature. Nobody else can see it.'],
            ['Pay once, policy active', 'One payment transaction. Paid-in-full is checked on ciphertext.'],
            ['Claim if income stops', 'A jury checks the trigger, never your amounts. Approved claims pay full cover.'],
          ].map(([t, d], i) => (
            <div className="app-row how-row" key={t}><b>{String(i + 1).padStart(2, '0')} · {t}</b><span>{d}</span></div>
          ))}
        </div>
        <p className="psub">Your wallet address is at the top right: tap it to copy it. Disconnect is in the small ▾ menu next to it.
          Mutual cover pool on testnet — not a licensed insurer. Answer checking uses a mock attestor in this demo;
          the encryption and pricing are real. Amounts, answers and scores stay encrypted; addresses and timing are public.</p>
      </section>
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


// Public transaction hashes only, kept per v2 policy/claim so links survive navigation.
const TX_STORE = 'dune-v3-transactions'
let txMemory = {}
function allTxs() {
  try { return { ...txMemory, ...JSON.parse(localStorage.getItem(TX_STORE) || '{}') } } catch { return txMemory }
}
function loadTx(kind, id) {
  const saved = allTxs()[kind + '-' + id]
  if (saved) return saved
  if (kind === 'policy' && Number(id) === CLAIM_ONE_PROOF.policyId) {
    return { buy: CLAIM_ONE_PROOF.steps[1].tx, activation: CLAIM_ONE_PROOF.steps[2].tx }
  }
  if (kind === 'claim' && Number(id) === CLAIM_ONE_PROOF.claimId) {
    return { claim: CLAIM_ONE_PROOF.steps[3].tx, approvals: [CLAIM_ONE_PROOF.steps[4].tx, CLAIM_ONE_PROOF.steps[5].tx] }
  }
  return {}
}
function saveTx(kind, id, field, hash) {
  const all = allTxs()
  const key = kind + '-' + id
  const prev = loadTx(kind, id)
  const next = field === 'approvals'
    ? { ...prev, approvals: [...new Set([...(prev.approvals || []), hash])] }
    : { ...prev, [field]: hash }
  all[key] = next
  txMemory = all
  try { localStorage.setItem(TX_STORE, JSON.stringify(all)) } catch {}
  return next
}
const policyLinks = t => [
  ...(t.buy ? [{ hash: t.buy, label: 'View buy tx on BscScan ↗' }] : []),
  ...(t.activation ? [{ hash: t.activation, label: 'View activation tx on BscScan ↗' }] : []),
]
const claimLinks = t => [
  ...(t.claim ? [{ hash: t.claim, label: 'View claim tx on BscScan ↗' }] : []),
  ...(t.approvals || []).map(hash => ({ hash, label: 'View approval tx on BscScan ↗' })),
]
const solvencyLinks = t => [
  ...(t.request ? [{ hash: t.request, label: 'View solvency check tx on BscScan ↗' }] : []),
  ...(t.finalize ? [{ hash: t.finalize, label: 'View solvency finalization tx on BscScan ↗' }] : []),
]
function TxLinks({ links }) {
  const valid = (links || []).filter(l => /^0x[0-9a-fA-F]{64}$/.test(l.hash || ''))
  if (!valid.length) return null
  return (
    <div className="tx-links" aria-label="Transaction links">
      {valid.map(l => <a key={l.hash + l.label} className="tx-pill" href={BSCSCAN_TX(l.hash)} target="_blank" rel="noreferrer">{l.label}</a>)}
    </div>
  )
}

export function GetCover({ account, connect, signerRef, go, route, pool }) {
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
  const [buyTxs, setBuyTxs] = useState([])
  const [proofCode, setProofCode] = useState('')
  const insolvent = Boolean(pool?.known && !pool.solvent)
  const answered = answers.every(a => a !== null)
  const totalSteps = 6

  async function getQuote() {
    if (!account) { connect(); setStep('Connect your wallet, then press the button again. Your answers stay on this screen — nothing has been sent anywhere yet.'); return }
    if (insolvent) { setStep('Pool solvency proof says No — new quotes are paused until the pool is topped up and re-proven. Nothing was sent.'); return }
    setBusy(true); setBought(null)
    try {
      const signer = signerRef.current
      setStep('Encrypting your answers in this browser… (Zama relayer, can take up to ~30 seconds)')
      const fhevm = await getFhevm(signer)
      const { encryptedValues, inputProof } = await fhevm.encryptValues({
        values: [...answers.map(value => ({ type: 'euint8', value })), { type: 'euint64', value: BigInt(cover) * U }],
        contractAddress: POOL, userAddress: account,
      })
      setStep('Checking your demo credential, then asking the attestor to sign your encrypted answers…')
      const expiry = Math.floor(Date.now() / 1000) + 3600
      const res = await fetch('/api/attest', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user: account, answers: encryptedValues.slice(0, 5), cover: encryptedValues[5], expiry, proofCode }),
      })
      if (res.status === 403) throw new Error('Demo credential check failed — the attestor refused to sign. Check the proof code and try again. Nothing was sent on-chain.')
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
    try { const c = readPool(); if ((await c.solvencyKnown()) && !(await c.lastSolvent())) { setStep('Pool solvency proof says No — buying is paused until the pool is topped up and re-proven. Nothing was charged.'); return } } catch {}
    setBusy(true)
    setBuyTxs([])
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
      setBuyTxs(policyLinks({ buy: tx.hash }))
      const receipt = await tx.wait()
      let policyId = null
      for (const log of receipt.logs) {
        try { const parsed = pool.interface.parseLog(log); if (parsed?.name === 'PolicyPending') policyId = Number(parsed.args.policyId) } catch {}
      }
      if (policyId === null) policyId = Number(await pool.nextPolicyId()) - 1
      localStorage.setItem('dune-policy', String(policyId))
      saveTx('policy', policyId, 'buy', tx.hash)
      // Relayer proves paid-in-full and activates — you sign nothing here.
      setStep('Paid. Activating your policy (relayer proves paid-in-full; only that yes-or-no becomes public)…')
      let status = null
      let activationTx = null
      try {
        const finRes = await fetch('/api/finalize', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ policyId }),
        })
        if (finRes.ok) {
          const fin = await finRes.json()
          status = fin.status
          if (fin.tx) {
            activationTx = fin.tx
            const saved = saveTx('policy', policyId, 'activation', fin.tx)
            setBuyTxs(policyLinks(saved))
          }
        }
      } catch {}
      if (status === null || status === undefined) {
        const after = await pool.getPolicy(policyId)
        status = Number(after[7])
      }
      setBought({ policyId, status: POLICY_STATUS[status], buyTx: tx.hash, activationTx })
      setPhase('done'); setStep('')
    } catch (e) {
      setStep(friendlyError(e, 'Buy stopped partway. Check My policy before retrying — you may already have a pending policy, and paying twice helps nobody.'))
    } finally { setBusy(false) }
  }

  const startAgain = () => { setBuyTxs([]); setQuote(null); localStorage.removeItem('dune-quote'); setPhase('form'); setStepIdx(0); setStep('') }

  return (
    <>
      <PageHead kicker="Get cover" title="Get your quote. Keep your answers private."
        lede="Six short steps. Your answers are encrypted in your browser; the contract prices the ciphertext, and only you can decrypt the premium." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
      <div className="form-column">
        <GasBanner account={account} />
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
                  That range is an estimate — your real premium is computed on-chain from your encrypted answers.
                  Cover is capped at 5,000 cUSD, a quarter of the 20,000 cUSD seeded into the pool.</p>
                <label className="proof-label" htmlFor="proof-code">Demo credential proof code</label>
                <div className="proof-row">
                  <input id="proof-code" className="proof-input" value={proofCode} autoComplete="off"
                    onChange={e => setProofCode(e.target.value)} placeholder="Tap Fill demo code →" />
                  <button type="button" className="chip" onClick={() => setProofCode('DUNE-DEMO-7F3K')}>Fill demo code</button>
                </div>
                <p className="hint">The attestor checks this code before signing — a wrong code is rejected and no quote is priced.
                  In production this is a real verifier (clinic, platform or employer) attesting your bands.</p>
                <div className="warn-box" role="note">
                  <strong>Before you press quote: you need a little tBNB.</strong>
                  <span>Quote and buy are BNB testnet transactions (gas only, test money). Decrypting your price is free.
                  No tBNB yet? <a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer">Get testnet tBNB ↗</a> to the wallet shown top-right (tap it to copy).</span>
                </div>
                {insolvent && <p className="hint" role="alert"><strong>Pool not solvent on the last proof — new quotes are paused</strong> until it is topped up and re-proven.</p>}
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
                <Btn kind="accent" onClick={getQuote} busy={busy} disabled={!answered || !proofCode.trim() || insolvent}>
                  {busy ? 'Working — keep this tab open' : insolvent ? 'Paused — pool not solvent' : !proofCode.trim() ? 'Enter the demo proof code' : account ? 'Encrypt answers & get my price' : 'Connect wallet to get your quote'}
                </Btn>
              )}
            </div>
            <p className="fineprint">No wallet needed until the last step. Answer checking uses a demo credential gate:
              the attestor verifies your proof code first and refuses to sign without it. In production that check is a real verifier of the facts.</p>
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
            <p className="hint">Buying is one transaction and needs a little tBNB for gas. A relayer loads free test dollars and activates
              your policy afterwards — you only confirm the payment itself. Keep this tab open until it says Active.</p>
            <Status msg={step} />
            <TxLinks links={buyTxs} />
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
            <TxLinks links={policyLinks({ buy: bought.buyTx, activation: bought.activationTx })} />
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
    setBusy(true); setMsg('One free signature decrypts both cover and premium — not a payment, no tBNB needed…')
    try {
      const [cover, premium] = await userDecryptMany([info.coverHandle, info.premiumHandle], signerRef.current)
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
              <TxLinks links={policyLinks(loadTx('policy', info.id))} />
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
  const [solvencyTxs, setSolvencyTxs] = useState(() => solvencyLinks(loadTx('solvency', 'latest')))
  async function runCheck() {
    if (!account) { connect(); setMsg('Connect a wallet to run the check — it is a transaction, so it needs a little tBNB for gas. Reading the result above needs no wallet.'); return }
    setBusy(true)
    try {
      const signer = signerRef.current
      const c = new Contract(POOL, ABI, signer)
      setMsg('Asking the contract to compare pool funds against total cover — confirm in your wallet…')
      const requestTx = await c.requestSolvencyCheck()
      txMemory = { ...allTxs(), 'solvency-latest': { request: requestTx.hash } }
      try { localStorage.setItem(TX_STORE, JSON.stringify(txMemory)) } catch {}
      setSolvencyTxs(solvencyLinks(loadTx('solvency', 'latest')))
      await requestTx.wait()
      setMsg('Decrypting the single yes-or-no answer with KMS signatures…')
      const fhevm = await getFhevm(signer)
      const handle = await c.pendingSolvencyHandle()
      const res = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [handle] })
      setMsg('Recording the proof on-chain…')
      const finalizeTx = await c.finalizeSolvency(res.checkSignaturesArgs.handlesList,
        res.checkSignaturesArgs.abiEncodedCleartexts, res.checkSignaturesArgs.decryptionProof)
      setSolvencyTxs(solvencyLinks(saveTx('solvency', 'latest', 'finalize', finalizeTx.hash)))
      await finalizeTx.wait()
      await reload()
      setMsg('Done. The status above is fresh from the contract.')
    } catch (e) { setMsg(friendlyError(e, 'Solvency check failed. The previous proof above still stands; try again.')) }
    finally { setBusy(false) }
  }
  return (
    <>
      <GasBanner account={account} />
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
            cover members hold. If a proof ever says No, the app pauses new quotes and buys until the pool is topped up and re-proven. The contract records the proof; the gate is enforced in the app today.</p>
          <Btn onClick={runCheck} busy={busy} className="wide">
            {busy ? 'Proving…' : account ? 'Run a fresh solvency check' : 'Connect wallet to run the check'}</Btn>
          <Status msg={msg} />
          <TxLinks links={solvencyTxs} />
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
  const [claimId, setClaimId] = useState(() => localStorage.getItem('dune-claim') || '')
  const [checkedAt, setCheckedAt] = useState(null)
  const [info, setInfo] = useState(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [payout, setPayout] = useState(null)
  const [claimTxs, setClaimTxs] = useState([])
  const [jury, setJury] = useState(null) // null | 'reviewing' | 'approved' | 'unavailable' | 'failed'
  const juryTried = useRef(new Set())
  useEffect(() => { if (claimId) check(claimId) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function file() {
    if (!account) { connect(); setMsg('Connect the policy holder wallet, then press File claim again. Tracking a claim below needs no wallet.'); return }
    const pid = parseInt(policyId, 10)
    if (Number.isNaN(pid) || pid < 1) { setMsg('Enter your policy number first.'); return }
    setBusy(true)
    try {
      setMsg('Filing your claim — confirm in your wallet…')
      const c = new Contract(POOL, ABI, signerRef.current)
      const tx = await c.fileClaim(pid)
      setClaimTxs(claimLinks({ claim: tx.hash }))
      const receipt = await tx.wait()
      let cid = null
      for (const log of receipt.logs) {
        try { const p = c.interface.parseLog(log); if (p?.name === 'ClaimFiled') cid = Number(p.args.claimId) } catch {}
      }
      if (cid === null) cid = Number(await c.nextClaimId()) - 1
      saveTx('claim', cid, 'claim', tx.hash)
      setClaimId(String(cid)); localStorage.setItem('dune-claim', String(cid))
      setMsg(`Claim #${cid} filed. Jurors see the trigger, never your amounts.`)
      const info1 = await check(cid)
      if (info1 && !info1.executed && info1.eligible) runAutoJury(cid)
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
      setClaimTxs(claimLinks(loadTx('claim', cid)))
      setCheckedAt(new Date())
      if (cl[4]) setJury(j => (j === 'reviewing' ? 'approved' : j))
      else if (cl[2] && !juryTried.current.has(cid)) runAutoJury(cid)
      return { id: cid, executed: cl[4], eligible: cl[2] }
    } catch { setMsg('That claim could not be read. Check the number and try again.'); return null }
    finally { setBusy(false) }
  }

  // Demo auto-jury: a server stand-in for the 2-of-3 jury approves pending eligible claims.
  async function runAutoJury(cid) {
    juryTried.current.add(cid)
    setJury('reviewing')
    const started = Date.now()
    let outcome = 'failed'
    while (Date.now() - started < 90_000) {
      try {
        const res = await fetch('/api/auto-jury', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ claimId: cid }) })
        const data = await res.json().catch(() => ({}))
        for (const v of data.votes || []) saveTx('claim', cid, 'approvals', v.tx)
        if (data.executed) { outcome = 'approved'; break }
        if (res.status === 503 || data.configured === false) { outcome = 'unavailable'; break }
        if (res.status === 400 || res.status === 404 || res.status === 429) { outcome = 'failed'; break }
      } catch {}
      try {
        const cl = await readPool().getClaim(cid)
        if (cl[4]) { outcome = 'approved'; break }
      } catch {}
      await new Promise(r => setTimeout(r, 4000))
    }
    setJury(outcome)
    try {
      const cl = await readPool().getClaim(cid)
      setInfo({ id: cid, policyId: Number(cl[0]), claimant: cl[1], eligible: cl[2],
        approvals: Number(cl[3]), executed: cl[4], payoutHandle: cl[5] })
      setClaimTxs(claimLinks(loadTx('claim', cid)))
      setCheckedAt(new Date())
    } catch {}
    if (outcome === 'approved') setMsg(`Claim #${cid} approved by the jury (2 of 3) and paid. The payout is encrypted; only the claimant can decrypt it.`)
  }

  async function approve() {
    if (!account) { connect(); setMsg('Connect a juror wallet, then press approve again.'); return }
    setBusy(true)
    try {
      const c = new Contract(POOL, ABI, signerRef.current)
      if (!(await c.isJuror(account))) { setMsg('This wallet is not a juror. Jury approval needs a juror wallet — that separation is the point.'); return }
      setMsg('Approving as juror — confirm in your wallet…')
      const approvalTx = await c.approveClaim(info.id)
      const saved = saveTx('claim', info.id, 'approvals', approvalTx.hash)
      setClaimTxs(claimLinks(saved))
      await approvalTx.wait()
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
      <GasBanner account={account} />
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
              {info.executed && jury === 'approved' && (
                <p className="hint" role="status"><strong>Jury approved (2 of 3).</strong> The payout ran in the second approval transaction.</p>
              )}
              <dl className="stat-rows">
                <div><dt>Policy</dt><dd>#{info.policyId}</dd></div>
                <div><dt>Claimant</dt><dd>{short(info.claimant)}</dd></div>
                <div><dt>Eligible</dt><dd>{info.eligible ? 'Yes' : 'No — pays zero'}</dd></div>
                <div><dt>Payout</dt><dd>{payout !== null ? `${Number(payout).toLocaleString()} cUSD` : 'Encrypted'}</dd></div>
              </dl>
              {!info.executed && (
                <div className="wait-box" role="status">
                  <div className="wait-dots" aria-hidden="true"><span className={info.approvals >= 1 ? 'on' : ''} /><span className={info.approvals >= 2 ? 'on' : ''} /></div>
                  {jury === 'reviewing' ? (
                    <p><strong>Jury reviewing…</strong> The demo auto-jury is checking the trigger and casting the 2-of-3 approvals. This usually takes under a minute. Jurors never see your amounts.</p>
                  ) : (
                    <p><strong>Waiting for the jury.</strong> {info.approvals} of 2 approvals in.
                    {info.approvals === 0 ? ' No juror has voted yet. Your claim is safely on-chain; you do not need to file again.' : ' One more approval pays the claim automatically.'}
                    {checkedAt ? ` Last checked ${checkedAt.toLocaleTimeString()}.` : ''}</p>
                  )}
                  <Btn kind="second" onClick={() => check(info.id)} busy={busy}>{busy ? 'Checking…' : 'Refresh status'}</Btn>
                </div>
              )}
              <div className="btnrow">
                {!info.executed && <Btn onClick={approve} busy={busy}>Approve as juror</Btn>}
                {info.executed && payout === null && <Btn onClick={decryptPayout} busy={busy}>Decrypt my payout</Btn>}
                <Btn kind="second" onClick={() => go('policy')}>My policy</Btn>
              </div>
            </div>
          )}
          <Status msg={msg} />
          <TxLinks links={claimTxs} />
        </section>
        <section className="surface" aria-label="See a completed claim">
          <div className="kicker">Read-only live example · zero gas</div>
          <h2 className="question" style={{ marginTop: 8 }}>See a completed claim (Claim #1 / Policy #1)</h2>
          <p className="hint">
            To see a finished payout without filing, you can inspect the full completed lifecycle of Claim #1 right here — filed, approved by 2 of 3 jurors, and paid on BSC testnet.
          </p>
          <ClaimOneProofCard go={go} />
        </section>
        <p className="fineprint">Demo honesty: the jury is three wallets we control, a demo auto-jury casts their approvals for eligible claims, and the trigger check is mocked.
          Payout privacy, eligibility maths and the zero-pay path are enforced by the contract itself.</p>
      </div>
      </div>
    </>
  )
}

export function How({ go, route }) {
  return (
    <>
      <PageHead kicker="How it works" title="Priced on answers nobody can read."
        lede="Five encrypted answers. One encrypted price. One payment. Cover for 30 days." />
      <div className="app-shell">
        <AppNav route={route} go={go} />
        <ol className="steps-list">
          {[
            ['Answer privately', 'Five banded answers are encrypted in your browser.'],
            ['Get your price', 'The contract scores the ciphertext. Only you decrypt the premium.'],
            ['Pay once', 'Confidential cUSD moves in one transaction. Paid-in-full becomes one public yes-or-no.'],
            ['Claim quietly', 'A jury checks that work stopped, never your answers or amounts.'],
          ].map(([title, text], i) => (
            <li key={title} className="step-row">
              <span className="step-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <div><h2>{title}</h2><p>{text}</p></div>
            </li>
          ))}
        </ol>
        <div className="btnrow">
          <Btn onClick={() => go('cover')}>Get cover</Btn>
          <Btn kind="second" onClick={() => go('docs')}>Read the docs</Btn>
        </div>
      </div>
    </>
  )
}

const DOC_SECTIONS = [
  ['quickstart', 'Judge quickstart'],
  ['fhe', 'How FHE works'],
  ['privacy', 'Who can decrypt'],
  ['trust', 'Attestor + jury'],
  ['threats', 'Threat model'],
  ['contract', 'Contract'],
  ['api', 'API'],
  ['limits', 'Honest limits'],
  ['repo', 'Repo'],
]

function DocSection({ id, label, title, children }) {
  return (
    <section className="doc-section" id={`doc-${id}`} aria-labelledby={`doc-${id}-title`}>
      <div className="doc-label"><span className="br">{'{'}</span> {label} <span className="br">{'}'}</span></div>
      <h2 id={`doc-${id}-title`}>{title}</h2>
      {children}
    </section>
  )
}

export function Docs({ go, route }) {
  const [copied, setCopied] = useState('')
  const jump = id => document.getElementById(`doc-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const copy = async (label, value) => {
    try {
      await Promise.race([
        navigator.clipboard.writeText(value),
        new Promise((_, reject) => setTimeout(reject, 800)),
      ])
    } catch {
      const el = document.createElement('textarea')
      el.value = value; document.body.appendChild(el); el.select()
      document.execCommand('copy'); el.remove()
    }
    setCopied(label)
    setTimeout(() => setCopied(''), 2200)
  }
  const privacyRows = [
    ['Your answers', 'You know them', 'Never public'],
    ['Risk score', 'No one can decrypt it', 'Never public'],
    ['Premium', 'Only your wallet', 'Never public'],
    ['Cover + payout', 'Only your wallet', 'Never public'],
    ['Pool reserves + liabilities', 'Contract, encrypted', 'Never public'],
    ['Paid in full?', 'Contract proof', 'Public yes / no'],
    ['Pool solvent?', 'Contract proof', 'Public yes / no'],
    ['Address + timing', 'Anyone', 'Public'],
  ]
  return (
    <>
      <PageHead kicker="Docs" title="Everything a judge needs."
        lede="Run Dune in five minutes, see what FHE actually does, and check the limits we state plainly." />
      <div className="docs-layout">
        <aside className="docs-toc" aria-label="Docs contents">
          <div className="docs-toc-brand">
            <img className="logo-mark" src="/logo.svg" alt="" aria-hidden="true" />
            <span>DUNE DOCS</span>
          </div>
          <nav>
            {DOC_SECTIONS.map(([id, label], i) => (
              <button key={id} onClick={() => jump(id)}>
                <span>{String(i + 1).padStart(2, '0')}</span>{label}
              </button>
            ))}
          </nav>
          <div className="docs-toc-links">
            <a href="https://github.com/Krusherk/dune" target="_blank" rel="noreferrer">GitHub repo ↗</a>
            <a href="https://github.com/Krusherk/dune#readme" target="_blank" rel="noreferrer">Full README ↗</a>
          </div>
        </aside>

        <div className="docs-main">
          <DocSection id="quickstart" label="01 · Start here" title="Judge quickstart">
            <p className="doc-lede">BNB Smart Chain testnet only. Test money only. You need a little tBNB for the quote and buy transactions. Decrypting your premium is a free signature.</p>
            <ol className="doc-steps">
              <li><b>Open Dune and press Get started.</b><span>Log in with email or wallet through Privy. An embedded wallet is created if you have none.</span></li>
              <li><b>Press Get cover and answer five questions.</b><span>Enter the demo proof code <code>DUNE-DEMO-7F3K</code>. A wrong code is rejected and nothing is signed.</span></li>
              <li><b>Set cover to 100.</b><span>Press <strong>Encrypt answers &amp; get my price</strong>, then approve the quote transaction.</span></li>
              <li><b>Reveal your premium.</b><span>Sign the free decrypt message. The recorded run priced 100 cover at 2 cUSD; the full range is 2–8 cUSD.</span></li>
              <li><b>Press Buy this policy.</b><span>Approve one transaction. A relayer loads fixed test dollars and finalises the paid-in-full proof.</span></li>
              <li><b>Check My policy and Pool.</b><span>The policy should be active. Pool shows the public solvency yes-or-no.</span></li>
              <li><b>Claim only if testing the full path.</b><span>A demo auto-jury casts the 2-of-3 approvals within about a minute, so you can run the whole claim yourself. The recorded approved claim paid 100 cUSD.</span></li>
            </ol>
            <div className="btnrow">
              <Btn onClick={() => go('cover')}>Start the quickstart</Btn>
              <Btn kind="second" onClick={() => go('proof')}>Inspect Claim #1 proof</Btn>
              <Btn kind="second" onClick={() => go('pool')}>Check the pool</Btn>
            </div>
            <p className="hint">If a step stalls, check tBNB first. Reload and check My policy before retrying a buy.</p>
          </DocSection>

          <DocSection id="fhe" label="02 · Mechanism" title="How FHE works in Dune">
            <p className="doc-lede">Fully homomorphic encryption lets the contract compute on encrypted values and return an encrypted result. It never needs the readable inputs.</p>
            <div className="doc-grid">
              {[
                ['Encrypt', 'Your browser encrypts five banded answers and the cover amount before anything is sent.'],
                ['Score', 'CoverPool combines the ciphertexts into an encrypted risk score. No one is given decryption access to that score.'],
                ['Price', 'The score maps to an encrypted premium tier: 2%–8% of cover. Only your wallet can decrypt your price.'],
                ['Pay', 'Premium moves as confidential ERC-7984 cUSD. The contract compares payment with premium on ciphertext.'],
                ['Reveal one bit', 'Paid-in-full becomes public yes-or-no. A short payment voids the policy and refunds; the amount stays hidden.'],
                ['Prove solvency', 'Encrypted reserves are compared with encrypted liabilities. The public result is solvent: yes or no.'],
              ].map(([title, text], i) => (
                <article className="doc-card" key={title}>
                  <span>{String(i + 1).padStart(2, '0')}</span><h3>{title}</h3><p>{text}</p>
                </article>
              ))}
            </div>
            <div className="doc-callout">
              <b>Three signatures total</b>
              <span>Quote transaction → free premium-decrypt signature → one buy transaction.</span>
            </div>
          </DocSection>

          <DocSection id="privacy" label="03 · Boundary" title="Who can decrypt what">
            <p className="doc-lede">The exact boundary judges asked for. “Decrypt” means read the real value. Computing on ciphertext is not decrypting it.</p>
            <div className="doc-table-wrap">
              <table className="doc-table matrix">
                <thead><tr><th>Value</th><th>You</th><th>Attestor</th><th>Jury</th><th>Relayer</th><th>Public</th></tr></thead>
                <tbody>
                  {[
                    ['5 answers', '✓ knows', '— handles only', '—', '—', '—'],
                    ['Risk score', '—', '—', '—', '—', '—'],
                    ['Premium', '✓ decrypt', '—', '—', '—', '—'],
                    ['Cover amount', '✓ decrypt', '— handles only', '—', '—', '—'],
                    ['Payout amount', '✓ decrypt', '—', '—', '—', '—'],
                    ['Pool reserves / liabilities', '—', '—', '—', '—', '—'],
                    ['Paid in full?', '✓', '✓', '✓', '✓ proof', '✓ yes/no'],
                    ['Pool solvent?', '✓', '✓', '✓', '✓ proof', '✓ yes/no'],
                    ['Address, timing, status', '✓', '✓', '✓', '✓', '✓'],
                  ].map(row => (
                    <tr key={row[0]}><td><b>{row[0]}</b></td>{row.slice(1).map((c, i) => <td key={i} className={c.startsWith('✓') ? 'yes-cell' : 'no-cell'}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="doc-grid">
              {[
                ['Score: nobody', 'The encrypted score is never given decryption access — not to you, us, the jury or the attestor. It exists only to price.'],
                ['Attestor sees handles', 'It signs encrypted handles bound to you, a nonce and expiry. It cannot read answers from a handle.'],
                ['Relayer sees bits', 'Funding is a fixed 500 test dollars so it cannot leak premium. Finalising reads only the paid-in-full yes/no proof.'],
              ].map(([title, text]) => (
                <article className="doc-card" key={title}><h3>{title}</h3><p>{text}</p></article>
              ))}
            </div>
            <p className="hint">Residual leak, stated plainly: participation, timing and status are public. A premium tier would hint at a broad band — which is why the premium itself stays encrypted to you.</p>
          </DocSection>

          <DocSection id="trust" label="04 · Trust roles" title="Attestor + jury: demo today, production path">
            <p className="doc-lede">FHE hides data. It does not prove data is true, and it does not decide whether work really stopped. Those two jobs need accountable humans or institutions — here is exactly where Dune stands.</p>
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>Role</th><th>Demo today</th><th>Production</th><th>Can it read amounts?</th></tr></thead>
                <tbody>
                  <tr><td><b>Attestor</b><br />checks answers are true</td><td>Demo proof code gate. Wrong code = 403, no signature. Signs encrypted handles only.</td><td>Whoever already knows the fact: clinic (health flag), platform/employer (income, work type). Each attests one band, bound to user + nonce + expiry, revocable keys.</td><td>No</td></tr>
                  <tr><td><b>Jury</b><br />checks claim trigger</td><td>2-of-3 team-held wallets, voted automatically by /api/auto-jury for eligible demo claims (usually under a minute).</td><td>Wider accountable panel: staked jurors, published trigger evidence, appeal window, rotation + slashing for false approvals. Still trigger-only.</td><td>No</td></tr>
                  <tr><td><b>Relayer</b><br />fund + finalise</td><td>Team serverless, fixed funding amount.</td><td>Permissionless: anyone can finalise; funding fixed or removed when real cUSD exists.</td><td>No — yes/no only</td></tr>
                  <tr><td><b>Pool owner</b></td><td>Can rotate jury/attestor in demo.</td><td>Multisig + timelock, solvency gate enforced in contract, licensed insurer holds real reserves.</td><td>No</td></tr>
                </tbody>
              </table>
            </div>
            <p className="hint">What does not change in production: answers, score, premium, cover and payout stay encrypted, and no trust role gains decryption access to them.</p>
          </DocSection>

          <DocSection id="threats" label="05 · Threat model" title="Threat model">
            <div className="doc-table-wrap">
              <table className="doc-table">
                <thead><tr><th>Attack</th><th>What stops it</th><th>Residual risk</th></tr></thead>
                <tbody>
                  {[
                    ['Lie answers for cheap premium', 'Attestor signature required; demo code gate fail-closed', 'Demo code is shared — real verifier needed (see above)'],
                    ['Pay short, claim full cover', 'Paid-in-full checked on ciphertext; short = void + auto-refund', 'None known in tests'],
                    ['Replay someone else’s quote', 'Quote bound to owner, nonce, expiry; wrong payer reverts', 'None known in tests'],
                    ['Duplicate / ineligible claim', 'One claim per policy; eligibility maths pays exactly zero', 'Jury honesty for trigger'],
                    ['Drain pool with max cover', '5,000 cap = quarter of 20,000 seed; solvency proof; app pauses on No', 'Gate is app-level today, contract-level in production'],
                    ['Infer answers from premium', 'Premium encrypted to buyer only; fixed relayer funding', 'Timing / participation still public'],
                    ['Relayer or attestor reads data', 'Handles + yes/no proofs only; keys server-side', 'Key compromise = fake attestations, not decryption'],
                    ['Quote spam / griefing', 'Quotes expire in 1 hour; gas cost per quote', 'No rate limit in demo'],
                  ].map(([a, b, c]) => (
                    <tr key={a}><td><b>{a}</b></td><td>{b}</td><td>{c}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DocSection>

          <DocSection id="contract" label="06 · On-chain" title="Contract">
            <div className="doc-address">
              <div>
                <label>CoverPool · BNB testnet · chain 97</label>
                <code>{POOL}</code>
              </div>
              <button className="doc-copy" onClick={() => copy('contract', POOL)}>{copied === 'contract' ? 'Copied ✓' : 'Copy'}</button>
            </div>
            <dl className="doc-facts">
              <div><dt>Confidential token</dt><dd><code>{TOKEN}</code></dd></div>
              <div><dt>Underlying test token</dt><dd><code>{UNDERLYING}</code></dd></div>
              <div><dt>Cover</dt><dd>10–5,000 test cUSD · 30 days</dd></div>
              <div><dt>Premium</dt><dd>2%–8% of cover, encrypted</dd></div>
              <div><dt>Pool seed</dt><dd>20,000 test cUSD</dd></div>
              <div><dt>Source</dt><dd>Sourcify exact match</dd></div>
            </dl>
            <div className="btnrow">
              <a className="btn" href={`https://testnet.bscscan.com/address/${POOL}`} target="_blank" rel="noreferrer">BscScan ↗</a>
              <a className="btn btn-second" href={`https://sourcify.dev/#/lookup/${POOL}`} target="_blank" rel="noreferrer">Verified source ↗</a>
              <a className="btn btn-second" href="https://github.com/Krusherk/dune/blob/main/contracts/CoverPool.sol" target="_blank" rel="noreferrer">CoverPool.sol ↗</a>
            </div>
          </DocSection>

          <DocSection id="api" label="07 · Serverless" title="API">
            <p className="doc-lede">Keys stay server-side. None of these endpoints receives a readable answer or amount.</p>
            <div className="doc-api">
              {[
                ['POST', '/api/attest', 'Checks the demo proof code, then signs encrypted answer handles. Wrong code returns 403 and no signature.', '{ user, answers[5], cover, expiry, proofCode }'],
                ['POST', '/api/fund', 'Checks the quote owner, expiry and unused state, then wraps a fixed 500 test dollars. Fixed funding cannot leak the premium.', '{ user, quoteId }'],
                ['POST', '/api/finalize', 'Reads the public paid-in-full proof and finalises the policy. Anyone can call it; it learns yes-or-no only.', '{ policyId }'],
                ['POST', '/api/auto-jury', 'Demo stand-in for an independent jury. Checks an eligible pending claim on-chain and casts 2-of-3 juror approvals so payout executes without manual voting. Never sees amounts.', '{ claimId }'],
              ].map(([method, path, text, body]) => (
                <article key={path}>
                  <div><span>{method}</span><code>{path}</code></div>
                  <p>{text}</p><code className="doc-body">{body}</code>
                </article>
              ))}
            </div>
          </DocSection>

          <DocSection id="limits" label="08 · No theatre" title="Honest limits">
            <ul className="limits doc-limits">
              <li><strong>Testnet mutual pool.</strong> Not a licensed insurer. No real money.</li>
              <li><strong>Demo credential gate.</strong> The attestor checks a proof code and rejects wrong codes. Production needs a clinic, platform or employer verifier for the bands.</li>
              <li><strong>Demo auto-jury.</strong> Three wallets we control stand in for an independent jury, and <code>/api/auto-jury</code> casts 2-of-3 approvals on eligible demo claims automatically. They never see answers or amounts.</li>
              <li><strong>Simple pricing.</strong> Weighted bands and four tiers from 2%–8%. Real pricing needs real loss data.</li>
              <li><strong>App-level solvency gate.</strong> A No proof pauses quotes and buys in the app. Enforcing the gate inside the contract is the production step.</li>
              <li><strong>Participation is public.</strong> Addresses, timing and policy existence are visible. Answers, scores and amounts are not.</li>
            </ul>
          </DocSection>

          <DocSection id="repo" label="09 · Source" title="Repo and deeper notes">
            <div className="doc-api" style={{ marginBottom: 20 }}>
              <article>
                <div><span>POST</span><code>/api/faucet</code></div>
                <p>Sends 0.0025 tBNB test gas to a connected wallet when its BSC testnet balance is under 0.002 tBNB. Rate-limited per address and IP, with graceful fallback to the BNB Chain testnet faucet.</p>
                <code className="doc-body">{'{ "address": "0x..." }'}</code>
              </article>
            </div>
            <div className="doc-links">
              {[
                ['GitHub repo', 'Code, contracts, tests and deployments', 'https://github.com/Krusherk/dune'],
                ['Verified v3 proofs (JSON)', 'All BSC testnet tx hashes for v3 deploy, Policy #1, auto-jury Claim #1, and solvency', 'https://github.com/Krusherk/dune/blob/main/deployments/v3-proof.json'],
                ['Full README', 'Story, walkthrough, proof and run instructions', 'https://github.com/Krusherk/dune#readme'],
                ['Architecture', 'Contract, token, attestor, jury and relayer', 'https://github.com/Krusherk/dune/blob/main/docs/ARCHITECTURE.md'],
                ['Frontend integration', 'Browser encryption, decryption and wallet flow', 'https://github.com/Krusherk/dune/blob/main/docs/FRONTEND_INTEGRATION.md'],
                ['Review', 'Known weak points, stated plainly', 'https://github.com/Krusherk/dune/blob/main/docs/REVIEW.md'],
              ].map(([title, text, href]) => (
                <a key={title} href={href} target="_blank" rel="noreferrer">
                  <span><b>{title}</b><small>{text}</small></span><span aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
            <div className="btnrow">
              <Btn onClick={() => go('cover')}>Get cover</Btn>
              <Btn kind="second" onClick={() => go('how')}>Short version</Btn>
            </div>
          </DocSection>
        </div>
      </div>
    </>
  )
}
