import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserProvider } from 'ethers'
import './styles.css'
import { Shell, Dashboard, GetCover, MyPolicy, Pool, Claim, How, Docs, usePool, RPC, short } from './app.jsx'

const HAS_PRIVY = Boolean(import.meta.env.VITE_PRIVY_APP_ID)
const PrivyWallet = HAS_PRIVY ? lazy(() => import('./wallet.jsx')) : null
const ROUTES = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'how', 'docs']

function routeFromHash() {
  const r = window.location.hash.replace('#/', '').replace('#', '')
  return ROUTES.includes(r) ? r : 'home'
}

const Chev = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
)

function Home({ pool, err, loading, reload, go, getStarted }) {
  const [word, setWord] = useState(0)
  const [out, setOut] = useState(false)
  const [paused, setPaused] = useState(false)
  const [menu, setMenu] = useState(false)
  const [section, setSection] = useState('Cover')
  const words = ['your answers', 'your income', 'your price']
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const solvent = err ? 'Unavailable' : !pool ? 'Reading…' : pool.known ? (pool.solvent ? 'Yes' : 'No') : 'Not checked'

  useEffect(() => {
    const t = setInterval(() => {
      setOut(true)
      setTimeout(() => { setWord(w => (w + 1) % words.length); setOut(false) }, 500)
    }, 2800)
    return () => clearInterval(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('in') }), { threshold: .12 })
    document.querySelectorAll('.mh .reveal').forEach(el => io.observe(el))
    const onScroll = () => {
      const y = window.scrollY
      setSection(y < 700 ? 'Cover' : y < 2200 ? 'Use cases' : y < 3400 ? 'Technology' : 'FAQ')
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { io.disconnect(); window.removeEventListener('scroll', onScroll) }
  }, [])

  const navItems = [['cover', 'Cover'], ['pool', 'Pool'], ['claim', 'Claims'], ['how', 'How'], ['docs', 'Docs']]
  return (
    <div className="mh">
      <header className="mh-header">
        <div className="mh-hwrap">
          <button className="mh-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Dune home">
            <img className="mh-mark" src="/logo.svg" alt="" aria-hidden="true" />DUNE
          </button>
          <nav className="mh-nav" aria-label="Homepage">
            {navItems.map(([r, label]) => (
              <button key={r} onClick={() => go(r)}>{label} <Chev /></button>
            ))}
          </nav>
          <div className="mh-hright">
            <button className="mh-iconbtn" aria-label="Search — jump to questions" onClick={() => scrollTo('mh-faq')}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
            </button>
            <span className="mh-en" aria-hidden="true">EN</span>
            <button className="mh-pill white" onClick={() => go('app')}>Explore app</button>
            <button className="mh-pill dark" onClick={getStarted}>Get started</button>
            <button className="mh-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          </div>
        </div>
        {menu && (
          <div className="mh-menu" role="menu" aria-label="Menu">
            {[...navItems, ['app', 'Explore app'], ['policy', 'My policy']].map(([r, label]) => (
              <button key={r} role="menuitem" onClick={() => { setMenu(false); go(r) }}>{label}</button>
            ))}
            <button role="menuitem" onClick={() => { setMenu(false); getStarted() }}>Get started</button>
          </div>
        )}
      </header>

      <main className="mh-frame">
        <div className="mh-hero">
          <div className="mh-eyebrow"><span className="br">{'{'}</span> Confidential income cover <span className="br">{'}'}</span></div>
          <h1>Cover, without telling<br />anyone <span className={`rot ${out ? 'out' : ''}`}>{words[word]}</span></h1>
          <p className="mh-sub">Dune is confidential income cover for people who work for themselves, priced on encrypted answers.</p>
          <div className="mh-cta">
            <button className="mh-btn" onClick={getStarted}>Get cover</button>
            <button className="mh-btn white" onClick={() => scrollTo('mh-how')}>How it works</button>
          </div>
        </div>

        <div className="mh-stats">
          {[['Premium', '2–8%'], ['Cover period', '30 days'], ['Signatures', '3'], ['Answers revealed', '0']].map(([label, value]) => (
            <div className="mh-stat" key={label}><label>{label}</label><b>{value}</b><span className="arr" aria-hidden="true">↗</span></div>
          ))}
        </div>

        <div className="mh-marquee">
          <span className="lbl">Built with</span>
          <div className={`mh-track ${paused ? 'paused' : ''}`} aria-hidden="true">
            {['Zama FHE', 'BNB Chain', 'Privy', 'ERC-7984', 'Confidential tokens', 'CoverPool',
              'Zama FHE', 'BNB Chain', 'Privy', 'ERC-7984', 'Confidential tokens', 'CoverPool'].map((t, i) => <span key={i}>{t}</span>)}
          </div>
          <button className="mh-pause" aria-label={paused ? 'Play marquee' : 'Pause marquee'} aria-pressed={paused}
            onClick={() => setPaused(p => !p)}>{paused ? '▶' : '❚❚'}</button>
        </div>

        <section className="mh-section reveal" id="mh-how">
          <div className="mh-eyebrow"><span className="br">{'{'}</span> Use cases <span className="br">{'}'}</span></div>
          <div className="mh-shead">
            <h2>Work stops. Cover pays.</h2>
            <p className="mh-lead">Freelance, contract or app work — if your income depends on you showing up, Dune covers the month you can’t, without asking you to explain yourself.</p>
          </div>
          <div className="mh-cards">
            {[
              ['Encrypted answers', '5', 'Answer in private', 'Five banded answers, encrypted on your device. The contract prices the ciphertext, never the answers.'],
              ['Encrypted premium', '••••', 'Only you see the price', 'Your premium is encrypted too. One free signature decrypts it for you, and nobody else.'],
              ['Full cover payout', '100%', 'Claim without exposing', 'A jury checks the trigger happened. They never see your answers or your amounts.'],
            ].map(([label, num, title, text]) => (
              <article className="mh-card" key={title}>
                <div className="mh-cardtop"><span className="mh-cardlabel">{label}</span><span className="mh-cardnum">{num}</span></div>
                <div className="mh-cardbody"><h3>{title}</h3><p>{text}</p></div>
              </article>
            ))}
          </div>
        </section>

        <section className="mh-counter reveal" aria-label="Live pool numbers">
          <div className="mh-num">{err ? '—' : pool ? pool.policies : '…'}</div>
          <p>{err
            ? <>Pool data temporarily unavailable. <button className="mh-retry" onClick={reload} disabled={loading}>{loading ? 'Retrying…' : 'Try again'}</button></>
            : <>Policies created on-chain · {pool ? pool.quotes : '…'} quotes priced · {pool ? pool.claims : '…'} claims filed · Pool solvent: {solvent}. Answers revealed to price a policy: 0 — that number does not move.</>}</p>
          <button className="mh-textlink" onClick={() => go('pool')}>Check the pool →</button>
        </section>

        <section className="mh-section reveal" aria-label="Proof">
          <div className="mh-eyebrow"><span className="br">{'{'}</span> Proof <span className="br">{'}'}</span></div>
          <div className="mh-shead">
            <h2>Live, not a mockup.</h2>
            <p className="mh-lead">CoverPool is deployed on BNB testnet and source-verified. The pool was seeded with 20,000 test cUSD on top of the first 500, and solvency is a fresh on-chain proof — currently {solvent}.</p>
          </div>
          <div className="mh-tech">
            <div className="mh-t"><label>Contract</label><b>0x505c…aa05c</b><p><a href="https://testnet.bscscan.com/address/0x505c12C3140202C8B9362a22C7D19eDF604aa05c" target="_blank" rel="noreferrer">CoverPool on BscScan ↗</a></p></div>
            <div className="mh-t"><label>Source</label><b>Verified</b><p><a href="https://sourcify.dev/#/lookup/0x505c12C3140202C8B9362a22C7D19eDF604aa05c" target="_blank" rel="noreferrer">Exact-match source on Sourcify ↗</a></p></div>
            <div className="mh-t"><label>Live smoke</label><b>2 cUSD</b><p>100 cover priced at 2 cUSD premium, bought in one transaction, policy Active.</p></div>
            <div className="mh-t"><label>Pool seed</label><b>20,500</b><p>Test cUSD seeded so a max 5,000 cover is a quarter of reserves.</p></div>
          </div>
        </section>

        <section className="mh-section reveal">
          <div className="mh-eyebrow"><span className="br">{'{'}</span> Technology <span className="br">{'}'}</span></div>
          <div className="mh-shead">
            <h2>Private by construction.</h2>
            <p className="mh-lead">Risk is scored under encryption, payments move as confidential tokens, and solvency is one public boolean.</p>
          </div>
          <div className="mh-tech">
            {[
              ['Encryption', 'FHE', 'Answers are scored with Zama fully homomorphic encryption.'],
              ['Payments', 'cUSD', 'Premiums and payouts move as confidential ERC-7984 tokens.'],
              ['Solvency', 'Yes / No', 'Anyone can check the pool can pay. Nothing more is public.'],
              ['Checkout', '3 signs', 'Quote, decrypt your price, one buy transaction.'],
            ].map(([label, value, text]) => (
              <div className="mh-t" key={label}><label>{label}</label><b>{value}</b><p>{text}</p></div>
            ))}
          </div>
        </section>

        <section className="mh-section mh-faq reveal" id="mh-faq">
          <div>
            <div className="mh-eyebrow"><span className="br">{'{'}</span> FAQ <span className="br">{'}'}</span></div>
            <h2>Dune, in brief.</h2>
          </div>
          <div>
            <details open><summary>Who can see my answers?</summary><p>Nobody. They are encrypted on your device and scored under encryption.</p></details>
            <details><summary>Who can see what I paid?</summary><p>Only your wallet can decrypt your premium.</p></details>
            <details><summary>How does a claim work?</summary><p>The jury verifies work stopped. Approved claims pay the full cover.</p></details>
            <details><summary>Is this real money?</summary><p>No. Dune runs on BNB testnet with test dollars. It is a mutual cover pool demo, not a licensed insurer.</p></details>
          </div>
        </section>

        <section className="mh-final reveal">
          <div className="mh-eyebrow"><span className="br">{'{'}</span> Get started <span className="br">{'}'}</span></div>
          <h2>Cover that never asks you to explain yourself.</h2>
          <div className="mh-cta">
            <button className="mh-btn" onClick={getStarted}>Get started</button>
            <button className="mh-btn white" onClick={() => go('how')}>How it works ↗</button>
          </div>
        </section>

        <footer className="mh-footer">
          <div>
            <button className="mh-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Dune home">
              <img className="mh-mark" src="/logo.svg" alt="" aria-hidden="true" />DUNE
            </button>
            <p className="mh-note">Confidential income cover. Testnet only — no real money.</p>
          </div>
          <div><h4>Cover</h4>
            <button onClick={() => go('cover')}>Get cover</button>
            <button onClick={() => go('policy')}>My policy</button>
            <button onClick={() => go('claim')}>Claim</button></div>
          <div><h4>Pool</h4>
            <button onClick={() => go('pool')}>Solvency</button>
            <button onClick={() => scrollTo('mh-how')}>Technology</button></div>
          <div><h4>Build</h4>
            <a href="https://github.com/Krusherk/dune" target="_blank" rel="noreferrer">GitHub</a>
            <a href="https://testnet.bscscan.com/address/0x505c12C3140202C8B9362a22C7D19eDF604aa05c" target="_blank" rel="noreferrer">Contract</a>
            <button onClick={() => go('docs')}>Docs</button>
            <a href="https://github.com/Krusherk/dune#readme" target="_blank" rel="noreferrer">README</a></div>
          <div><h4>Resources</h4>
            <button onClick={() => go('how')}>How it works</button>
            <button onClick={() => scrollTo('mh-faq')}>FAQ</button></div>
        </footer>
        <div className="mh-legal"><span>© 2026 Dune</span><span>BNB Testnet · Zama FHE · ERC-7984</span></div>
      </main>

      <button className="mh-floatpill" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Back to top">
        <span className="ring" aria-hidden="true" /><span>{section}</span><span aria-hidden="true">↑</span>
      </button>
    </div>
  )
}

function App() {
  const { pool, err, loading, reload } = usePool()
  const [route, setRoute] = useState(routeFromHash)
  const [account, setAccount] = useState('')
  const [walletMsg, setWalletMsg] = useState('')
  const signerRef = useRef(null)
  const connectRef = useRef(null)
  const pendingStart = useRef(false)
  const msgTimer = useRef(null)

  const flash = m => {
    setWalletMsg(m)
    clearTimeout(msgTimer.current)
    msgTimer.current = setTimeout(() => setWalletMsg(''), 6000)
  }

  // Pool counts/solvency must not go stale after quote/buy/claim in-session.
  useEffect(() => { reload() }, [route]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onHash = () => { setRoute(routeFromHash()); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!window.ethereum?.on) return
    const onAccounts = accounts => {
      if (!accounts.length) {
        signerRef.current = null; setAccount('')
        flash('Wallet disconnected. You can keep browsing — reconnect when you need to quote, buy, claim or decrypt.')
      } else if (account && accounts[0].toLowerCase() !== account.toLowerCase()) {
        signerRef.current = null; setAccount('')
        flash('Wallet account changed. Reconnect so Dune signs with the right account.')
      }
    }
    window.ethereum.on('accountsChanged', onAccounts)
    return () => window.ethereum.removeListener?.('accountsChanged', onAccounts)
  }, [account])

  const go = r => { window.location.hash = `/${r}` }

  // Homepage entry: Get started logs in (Privy) then lands in the app.
  function getStarted() {
    if (account) { go('app'); return }
    pendingStart.current = true
    connect()
  }

  useEffect(() => {
    if (account && pendingStart.current) {
      pendingStart.current = false
      go('app')
    }
  }, [account]) // eslint-disable-line react-hooks/exhaustive-deps

  async function connect() {
    if (HAS_PRIVY) {
      if (!connectRef.current || connectRef.current() === false)
        flash('Login is still loading — tap Get started again in a second.')
      return
    }
    if (!window.ethereum) {
      flash('No wallet found in this browser. Install MetaMask or Trust Wallet to quote, buy or claim — browsing and pool checks work without one.')
      return
    }
    try {
      const provider = new BrowserProvider(window.ethereum)
      const accounts = await provider.send('eth_requestAccounts', [])
      try {
        await provider.send('wallet_switchEthereumChain', [{ chainId: '0x61' }])
      } catch {
        await provider.send('wallet_addEthereumChain', [{
          chainId: '0x61', chainName: 'BNB Smart Chain Testnet',
          nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
          rpcUrls: [RPC], blockExplorerUrls: ['https://testnet.bscscan.com'],
        }])
      }
      signerRef.current = await provider.getSigner()
      setAccount(accounts[0])
      flash('Connected on BNB Smart Chain testnet.')
    } catch (e) {
      flash(/rejected/i.test(e?.message || '')
        ? 'You cancelled the connection. Nothing was shared — connect whenever you are ready.'
        : 'Wallet connection failed. Check your wallet is unlocked, then try again.')
    }
  }

  const onHome = route === 'home'
  const connectButton = HAS_PRIVY ? (
    <Suspense fallback={onHome ? null : <button className="connect" disabled>Connect wallet</button>}>
      <PrivyWallet onAccount={setAccount} signerRef={signerRef} connectRef={connectRef} flash={flash} hideButton={onHome} />
    </Suspense>
  ) : onHome ? null : (
    <button className="connect" onClick={connect} aria-label={account ? `Connected wallet ${account}` : 'Connect wallet'}>
      {account ? short(account) : 'Connect wallet'}
    </button>
  )

  return (
    <Shell route={route} go={go} account={account} connect={connect} walletMsg={walletMsg}
      connectButton={connectButton} bare={route === 'home'}>
      {route === 'home' && <Home pool={pool} err={err} loading={loading} reload={reload} go={go} getStarted={getStarted} />}
      {route === 'app' && <Dashboard pool={pool} err={err} loading={loading} reload={reload} go={go} account={account} connect={connect} route={route} />}
      {route === 'cover' && <GetCover account={account} connect={connect} signerRef={signerRef} go={go} route={route} pool={pool} />}
      {route === 'policy' && <MyPolicy account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'pool' && <Pool pool={pool} err={err} loading={loading} reload={reload} account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'claim' && <Claim account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'how' && <How go={go} route={route} />}
      {route === 'docs' && <Docs go={go} route={route} />}
    </Shell>
  )
}

createRoot(document.getElementById('root')).render(<App />)
