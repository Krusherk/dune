import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserProvider } from 'ethers'
import './styles.css'
import { Shell, Dashboard, GetCover, MyPolicy, Pool, Claim, How, usePool, RPC, short } from './app.jsx'

const HAS_PRIVY = Boolean(import.meta.env.VITE_PRIVY_APP_ID)
const PrivyWallet = HAS_PRIVY ? lazy(() => import('./wallet.jsx')) : null
const ROUTES = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'how']

function routeFromHash() {
  const r = window.location.hash.replace('#/', '').replace('#', '')
  return ROUTES.includes(r) ? r : 'home'
}

function Home({ pool, err, loading, reload, go, getStarted }) {
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const solvent = err ? 'Unavailable' : !pool ? 'Reading…' : pool.known ? (pool.solvent ? 'Yes' : 'No') : 'Not checked'
  return (
    <div className="hp">
      <div className="hp-wrap">
        <nav className="hp-nav" aria-label="Homepage">
          <button className="hp-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Dune home">
            <span className="hp-logo-mark" aria-hidden="true">◐</span>dune
          </button>
          <button className="hp-pill hp-pill-black" onClick={getStarted}>Get started</button>
        </nav>

        <section className="hp-hero">
          <img className="hp-asset hp-a1" src="/assets/umbrella.png" alt="" aria-hidden="true" />
          <img className="hp-asset hp-a2" src="/assets/keychain.png" alt="" aria-hidden="true" />
          <div className="hp-eyebrow"><span aria-hidden="true">◐</span> Dune Cover Pool</div>
          <h1>Cover, without <span className="hp-hl">telling.</span></h1>
          <p className="hp-sub">Income-interruption cover for people who work for themselves. Your answers are encrypted. Only you see your price.</p>
          <div className="hp-cta">
            <button className="hp-pill hp-pill-black" onClick={getStarted}>Get started</button>
            <button className="hp-pill hp-pill-white" onClick={() => scrollTo('hp-how')}>Learn more</button>
          </div>
          <div className="hp-mock">
            <div className="hp-mock-head"><b>Your cover</b><span>BNB Testnet · {err ? 'Unavailable' : pool ? 'Live' : 'Reading'}</span></div>
            <div className="hp-mockgrid">
              <div className="hp-panel hp-panel-outline">
                <div className="hp-plabel">Cover amount</div>
                <div className="hp-pbig">••••</div>
                <div className="hp-pnote">Encrypted — only you can read it</div>
                <div className="hp-reveal-row">•••• cUSD
                  <button className="hp-reveal" onClick={() => go('policy')}>Reveal</button>
                </div>
              </div>
              <div className="hp-panel">
                <div className="hp-plabel">Dune Cover Pool</div>
                <div className="hp-pool-line">Pool solvent: {solvent}</div>
                {err ? (
                  <div className="hp-pnote">Pool data temporarily unavailable.{' '}
                    <button className="hp-retry" onClick={reload} disabled={loading}>{loading ? 'Retrying…' : 'Try again'}</button>
                  </div>
                ) : (
                  <div className="hp-pool-rows">
                    <span>Premium range <b>2–8%</b></span>
                    <span>Cover period <b>30 days</b></span>
                    <span>Policies <b>{pool ? pool.policies : '—'}</b> · Quotes <b>{pool ? pool.quotes : '—'}</b></span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="hp-stats">
          <h2>Priced on answers<br />nobody can read.</h2>
          <div className="hp-statgrid">
            <div className="hp-stat"><b>2–8%</b><span>Premium of cover</span></div>
            <div className="hp-stat"><b>30</b><span>Days of cover</span></div>
            <div className="hp-stat"><b>3</b><span>Signatures to buy</span></div>
            <div className="hp-stat"><b>Yes/No</b><span>Pool solvency, public</span></div>
          </div>
        </section>

        <section className="hp-sec" id="hp-how">
          <div className="hp-eyebrow"><span aria-hidden="true">◐</span> How it works</div>
          <h2>Three steps.<br />No private answers shared.</h2>
          <div className="hp-cards">
            <article className="hp-card"><div className="hp-num">1</div><h3>Answer five questions</h3>
              <p>Bands, not exact values. Encrypted in your browser before anything is sent.</p>
              <img src="/assets/envelope.png" alt="" aria-hidden="true" /></article>
            <article className="hp-card"><div className="hp-num">2</div><h3>Only you see your price</h3>
              <p>The contract prices the encrypted answers. You decrypt your premium. Nobody else can.</p>
              <img src="/assets/card.png" alt="" aria-hidden="true" /></article>
            <article className="hp-card"><div className="hp-num">3</div><h3>Pay once. You’re covered.</h3>
              <p>One payment in confidential token. If you cannot work, an approved claim pays your full cover.</p>
              <img src="/assets/umbrella.png" alt="" aria-hidden="true" /></article>
          </div>
        </section>

        <section className="hp-dark">
          <img className="hp-asset hp-coins" src="/assets/coins.png" alt="" aria-hidden="true" />
          <div className="hp-eyebrow hp-eyebrow-dark"><span aria-hidden="true">◐</span> The pool</div>
          <h2>Can the pool pay?<br />Check it yourself.</h2>
          <p className="hp-sub hp-sub-dark">Reserves and liabilities stay encrypted. The contract publishes one answer: solvent, yes or no.</p>
          <div className="hp-cta">
            <button className="hp-pill hp-pill-white" onClick={() => go('pool')}>Check the pool</button>
            <button className="hp-pill hp-pill-dark" onClick={() => go('how')}>Learn more</button>
          </div>
        </section>

        <section className="hp-faq" id="hp-faq">
          <h2>Questions</h2>
          <details open><summary>What stays private?</summary>
            <p>Your answers, risk score, premium, cover amount and payout. Addresses and timing are public, as on any public chain.</p></details>
          <details><summary>Who is this for?</summary>
            <p>People who work for themselves — freelance, contract, or app work — and lose income when they cannot work.</p></details>
          <details><summary>Is this real money?</summary>
            <p>No. Dune runs on BNB Smart Chain testnet with test dollars. It is a mutual cover pool demo, not a licensed insurer.</p></details>
          <details><summary>How are claims decided?</summary>
            <p>A jury checks that you could not work. It never sees your answers or amounts. Two of three must approve.</p></details>
        </section>

        <footer className="hp-footer">
          <div>
            <button className="hp-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Dune home">
              <span className="hp-logo-mark" aria-hidden="true">◐</span>dune
            </button>
            <p>Cover, without telling. Built on BNB Chain with Zama FHE.</p>
          </div>
          <div><h4>Product</h4>
            <button onClick={() => go('cover')}>Get cover</button>
            <button onClick={() => go('policy')}>My policy</button>
            <button onClick={() => go('pool')}>Pool</button>
            <button onClick={() => go('claim')}>Claim</button>
          </div>
          <div><h4>Learn</h4>
            <button onClick={() => go('how')}>How it works</button>
            <button onClick={() => scrollTo('hp-faq')}>FAQ</button>
            <a href="https://github.com/Krusherk/dune#readme" target="_blank" rel="noreferrer">README</a>
          </div>
          <div><h4>Build</h4>
            <a href="https://github.com/Krusherk/dune" target="_blank" rel="noreferrer">GitHub</a>
            <a href="https://testnet.bscscan.com/address/0x505c12C3140202C8B9362a22C7D19eDF604aa05c" target="_blank" rel="noreferrer">Contract</a>
            <a href="https://sourcify.dev/#/lookup/0x505c12C3140202C8B9362a22C7D19eDF604aa05c" target="_blank" rel="noreferrer">Sourcify</a>
          </div>
        </footer>
      </div>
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
      {route === 'cover' && <GetCover account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'policy' && <MyPolicy account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'pool' && <Pool pool={pool} err={err} loading={loading} reload={reload} account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'claim' && <Claim account={account} connect={connect} signerRef={signerRef} go={go} route={route} />}
      {route === 'how' && <How go={go} route={route} />}
    </Shell>
  )
}

createRoot(document.getElementById('root')).render(<App />)
