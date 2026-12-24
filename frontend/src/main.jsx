import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserProvider } from 'ethers'
import './styles.css'
import { Shell, Dashboard, GetCover, MyPolicy, Pool, Claim, How, PoolStatus, usePool, RPC, short } from './app.jsx'

const HAS_PRIVY = Boolean(import.meta.env.VITE_PRIVY_APP_ID)
const PrivyWallet = HAS_PRIVY ? lazy(() => import('./wallet.jsx')) : null
const ROUTES = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'how']

function routeFromHash() {
  const r = window.location.hash.replace('#/', '').replace('#', '')
  return ROUTES.includes(r) ? r : 'home'
}

function Home({ pool, err, loading, reload, go, getStarted }) {
  return (
    <>
      <section className="hero">
        <div className="hero-collage" aria-hidden="true">
          <img src="/assets/card.png" alt="" className="hc-card float-a" />
          <img src="/assets/keychain.png" alt="" className="hc-keychain float-swing" />
          <img src="/assets/sticker.png" alt="" className="hc-sticker float-b" />
          <img src="/assets/butterfly.png" alt="" className="hc-butterfly float-flutter" />
          <img src="/assets/star.png" alt="" className="hc-star float-b" />
          <img src="/assets/ticket.png" alt="" className="hc-ticket float-a" />
        </div>
        <div className="word">dune</div>
        <h1>Your insurer won’t do this</h1>
        <div className="quote-line">Quote without telling</div>
        <p className="sub">Get an insurance price without handing over your private answers.
          Your age, income and health stay encrypted. Only you see your premium.</p>
        <div className="hero-ctas">
          <button className="btn btn-hero" onClick={getStarted}>Get started</button>
          <button className="btn btn-hero-outline" onClick={() => go('pool')}>See the pool</button>
        </div>
        <p className="hero-how"><button className="text-link" onClick={() => go('how')}>How it works</button></p>
        <p className="hero-note">
          {err
            ? <>Pool data temporarily unavailable. <button onClick={reload}>Try again</button></>
            : pool
              ? `Live pool: ${pool.known ? (pool.solvent ? 'solvent, proven on-chain' : 'not solvent') : 'solvency not checked yet'} · ${pool.policies} ${pool.policies === 1 ? 'policy' : 'policies'} · ${pool.quotes} ${pool.quotes === 1 ? 'quote' : 'quotes'} priced`
              : 'Reading the live pool contract…'}
        </p>
      </section>

      <section className="home-sections">
        <div className="home-inner">
          <div>
            <h2>Why privacy is the product, not a feature.</h2>
            <p className="lede">A normal insurer prices you by collecting your data and keeping it.
              If your answers were public, this product could not exist — so Dune prices the
              ciphertext instead, using fully homomorphic encryption.</p>
            <div className="trust-grid">
              {[
                ['Answers stay encrypted', 'Five banded answers are encrypted in your browser. The risk score is computed on ciphertext and nobody can decrypt it — not us, not you.', 'keychain.png'],
                ['Only you see your price', 'Your premium decrypts only for your wallet. On-chain, anyone inspecting the transaction sees a handle, not an amount.', 'sticker.png'],
                ['The pool proves itself', 'Solvency compares encrypted funds with encrypted cover and publishes one KMS-verified yes-or-no. Anyone can re-run it.', 'oasis.png'],
              ].map(([t, p, asset]) => (
                <article className="trust-card" key={t}><h3>{t}</h3><p>{p}</p><img src={`/assets/${asset}`} alt="" aria-hidden="true" /></article>
              ))}
            </div>
          </div>

          <div className="split">
            <div>
              <h2>What is covered, plainly.</h2>
              <ul className="check-list">
                <li>Income interruption: you cannot work, a 2-of-3 jury approves the trigger, your encrypted cover pays out.</li>
                <li>Cover from 10 to 5,000 cUSD for 30 days, priced at 2%–8% by risk tier.</li>
                <li>Paying short voids the policy and auto-refunds — no partial-payment traps.</li>
              </ul>
              <ul className="check-list no">
                <li>Not a licensed insurer. This is a mutual cover pool on BNB testnet; no real money.</li>
                <li>Answer checking uses a mock attestor in this demo, and jury triggers are mocked. Both are stated wherever they matter.</li>
                <li>Addresses, timing and policy existence are public. Amounts, answers and scores are not.</li>
              </ul>
            </div>
            <PoolStatus pool={pool} err={err} loading={loading} reload={reload} go={go} />
          </div>

          <div>
            <h2>You only need a wallet when it matters.</h2>
            <p className="lede">Browse, read how it works, check pool solvency and look up any policy
              status without connecting. A wallet is required to get a quote, buy, claim, run a
              solvency check, or decrypt your own amounts. Decrypting is a free signature, never a payment.</p>
            <div className="btnrow">
              <button className="btn btn-main" onClick={getStarted}>Get started</button>
            </div>
          </div>
        </div>
      </section>
      <footer className="footer">
        <span>dune — insurance that doesn’t ask you to tell. Mutual cover on testnet, not a licensed insurer.</span>
      </footer>
    </>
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
