import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserProvider } from 'ethers'
import './styles.css'
import {
  Shell, Dashboard, GetCover, MyPolicy, Pool, Claim, LiveProof, ClaimOneProofCard, How, Docs, usePool, RPC, short,
} from './app.jsx'
import { BSCSCAN_ADDR, BSCSCAN_TX, SOURCIFY_URL, V2_CONTRACTS, CLAIM_ONE_PROOF } from './proof.js'

const HAS_PRIVY = Boolean(import.meta.env.VITE_PRIVY_APP_ID)
const PrivyWallet = HAS_PRIVY ? lazy(() => import('./wallet.jsx')) : null
const ROUTES = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'proof', 'how', 'docs']

function routeFromHash() {
  const r = window.location.hash.replace('#/', '').replace('#', '')
  return ROUTES.includes(r) ? r : 'home'
}

const HERO_WORDS = ['your price', 'your income', 'your health', 'your answers']

function SlideWord({ words }) {
  const [index, setIndex] = useState(0)
  const [prev, setPrev] = useState(null)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = setInterval(() => {
      setIndex(i => {
        if (!reduce) setPrev(words[i])
        return (i + 1) % words.length
      })
    }, 2800)
    return () => clearInterval(t)
  }, [words])

  useEffect(() => {
    if (prev == null) return
    const t = setTimeout(() => setPrev(null), 520)
    return () => clearTimeout(t)
  }, [prev, index])

  return (
    <span className="rot-slot" aria-live="polite">
      <span className="rot-sizer" aria-hidden="true">your answers</span>
      <span className="rot-clip">
        {prev != null && <span className="rot-word rot-out" key={'out-' + prev + index}>{prev}</span>}
        <span className={'rot-word rot-in' + (prev != null ? ' go' : '')} key={'in-' + words[index]}>{words[index]}</span>
      </span>
    </span>
  )
}

function hexPath(cx, cy, r) {
  const pts = []
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30)
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  const round = 0.28
  let d = ''
  for (let i = 0; i < 6; i++) {
    const prev = pts[(i + 5) % 6]
    const cur = pts[i]
    const next = pts[(i + 1) % 6]
    const ax = cur[0] + (prev[0] - cur[0]) * round
    const ay = cur[1] + (prev[1] - cur[1]) * round
    const bx = cur[0] + (next[0] - cur[0]) * round
    const by = cur[1] + (next[1] - cur[1]) * round
    d += (i === 0 ? 'M' : 'L') + ax.toFixed(2) + ' ' + ay.toFixed(2)
    d += 'Q' + cur[0].toFixed(2) + ' ' + cur[1].toFixed(2) + ' ' + bx.toFixed(2) + ' ' + by.toFixed(2)
  }
  return d + 'Z'
}

function PurpleHex({ id, label }) {
  const d = hexPath(32, 34, 26)
  return (
    <svg viewBox="0 0 64 68" aria-hidden="true">
      <defs>
        <radialGradient id={id + 'g'} cx="32%" cy="26%" r="78%">
          <stop offset="0%" stopColor="#A695FF" />
          <stop offset="48%" stopColor="#6E54FF" />
          <stop offset="100%" stopColor="#3B28A8" />
        </radialGradient>
        <radialGradient id={id + 'h'} cx="30%" cy="22%" r="46%">
          <stop offset="0%" stopColor="#fff" stopOpacity=".55" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={id + 'c'}><path d={d} /></clipPath>
      </defs>
      <path d={d} fill={'url(#' + id + 'g)'} />
      <path d={d} fill={'url(#' + id + 'h)'} />
      <g clipPath={'url(#' + id + 'c)'} fill="#fff" fillOpacity=".45" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontSize="8.5" letterSpacing=".2">
        <text x="16" y="26">{label[0]}</text>
        <text x="34" y="24">{label[1]}</text>
        <text x="18" y="40">{label[2]}</text>
        <text x="33" y="42">{label[3]}</text>
      </g>
      <path d={d} fill="none" stroke="#C9BEFF" strokeOpacity=".35" strokeWidth="1" />
    </svg>
  )
}

function CharcoalHex({ id }) {
  const d = hexPath(32, 34, 26)
  const dots = []
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      const x = 16 + col * 6.2 + (row % 2) * 3
      const y = 16 + row * 6
      const dist = Math.hypot(x - 32, y - 34)
      if (dist < 18) dots.push(<circle key={row + '-' + col} cx={x} cy={y} r={dist < 8 ? 1.15 : 0.85} fill="#fff" fillOpacity={0.55 - dist * 0.012} />)
    }
  }
  return (
    <svg viewBox="0 0 64 68" aria-hidden="true">
      <defs>
        <linearGradient id={id + 'r'} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F4F4F8" stopOpacity=".95" />
          <stop offset="45%" stopColor="#C8C8D4" stopOpacity=".7" />
          <stop offset="100%" stopColor="#8E8E9C" stopOpacity=".35" />
        </linearGradient>
        <clipPath id={id + 'c'}><path d={d} /></clipPath>
      </defs>
      <path d={d} fill="#18181F" />
      <g clipPath={'url(#' + id + 'c)'}>{dots}</g>
      <path d={d} fill="none" stroke={'url(#' + id + 'r)'} strokeWidth="1.4" />
    </svg>
  )
}

function BannerHexes() {
  const items = [
    ['p', 'hx-a', ['0x', 'e7', '824', 'f41'], -14],
    ['c', 'hx-b', null, 16],
    ['p', 'hx-c', ['6b', 'k1', '6c8', '0x'], 8],
    ['c', 'hx-d', null, -18],
    ['p', 'hx-e', ['e7', 'f41', '6b', '824'], 22],
    ['c', 'hx-f', null, -8],
  ]
  return (
    <div className="mh-hexes" aria-hidden="true">
      {items.map(([kind, cls, label, rot]) => (
        <span className={'mh-hex ' + cls} key={cls} style={{ '--rot': rot + 'deg' }}>
          {kind === 'p' ? <PurpleHex id={cls} label={label} /> : <CharcoalHex id={cls} />}
        </span>
      ))}
    </div>
  )
}

function CardArt({ kind }) {
  const stroke = '#D9D9E6'
  const accent = '#6E54FF'
  if (kind === 'cipher') {
    const cells = []
    for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) {
      cells.push(<rect key={r + '-' + c} x={18 + c * 22} y={16 + r * 18} width="16" height="12" rx="2" fill="none" stroke={stroke} strokeWidth="1.2" />)
    }
    return (
      <svg className="mh-lineart" viewBox="0 0 180 96" aria-hidden="true">
        {cells}
        <rect x="62" y="34" width="16" height="12" rx="2" fill={accent} fillOpacity=".18" stroke={accent} strokeWidth="1.2" />
        <rect x="106" y="52" width="16" height="12" rx="2" fill={accent} fillOpacity=".18" stroke={accent} strokeWidth="1.2" />
      </svg>
    )
  }
  if (kind === 'ring') {
    return (
      <svg className="mh-lineart" viewBox="0 0 180 96" aria-hidden="true">
        <circle cx="90" cy="48" r="34" fill="none" stroke={stroke} strokeWidth="1.2" />
        <circle cx="90" cy="48" r="24" fill="none" stroke={stroke} strokeWidth="1.2" strokeDasharray="3 4" />
        <circle cx="90" cy="48" r="14" fill="none" stroke={accent} strokeWidth="1.4" />
        <circle cx="90" cy="48" r="3.5" fill={accent} />
      </svg>
    )
  }
  return (
    <svg className="mh-lineart" viewBox="0 0 180 96" aria-hidden="true">
      <path d="M48 62 L90 28 L132 62" fill="none" stroke={stroke} strokeWidth="1.2" />
      <path d="M48 62 L132 62" fill="none" stroke={stroke} strokeWidth="1.2" />
      <circle cx="48" cy="62" r="8" fill="#FAFAFC" stroke={stroke} strokeWidth="1.3" />
      <circle cx="132" cy="62" r="8" fill="#FAFAFC" stroke={accent} strokeWidth="1.4" />
      <circle cx="90" cy="28" r="8" fill="#FAFAFC" stroke={accent} strokeWidth="1.4" />
      <circle cx="90" cy="62" r="5" fill="none" stroke={stroke} strokeWidth="1.2" />
    </svg>
  )
}

const LOGOS = [
  { name: 'Zama', src: '/logos/zama.svg', w: 116, h: 24 },
  { name: 'BNB Chain', src: '/logos/bnb-chain.svg', w: 137, h: 24 },
  { name: 'Privy', src: '/logos/privy.svg', w: 219, h: 24 },
  { name: 'OpenZeppelin', src: '/logos/openzeppelin.svg', w: 333, h: 26 },
  { name: 'Sourcify', src: '/logos/sourcify.svg', w: 209, h: 60 },
]

const TechIcon = ({ kind }) => {
  const props = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', 'aria-hidden': true }
  switch (kind) {
    case 'lock': return <svg {...props}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
    case 'shield': return <svg {...props}><path d="M12 3 4 7v5c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V7l-8-4Z" /><path d="m9 12 2 2 4-4" /></svg>
    case 'check': return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="m9 12 2 2 4-4" /></svg>
    case 'bolt': return <svg {...props}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
    case 'code': return <svg {...props}><path d="m8 9-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12" /></svg>
    default: return <svg {...props}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></svg>
  }
}

function Home({ pool, err, loading, reload, go, getStarted }) {
  const [paused, setPaused] = useState(false)
  const [menu, setMenu] = useState(false)
  const [announce, setAnnounce] = useState(true)
  const [sectionPill, setSectionPill] = useState('')
  const scrollTo = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const solvent = err ? 'Unavailable' : !pool ? 'Reading…' : pool.known ? (pool.solvent ? 'Yes' : 'No') : 'Not checked'

  useEffect(() => {
    const io = new IntersectionObserver(
      es => es.forEach(e => {
        if (!e.isIntersecting) return
        e.target.classList.add('in')
        io.unobserve(e.target)
      }),
      { threshold: .1 },
    )
    document.querySelectorAll('.mh .reveal').forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const hero = document.querySelector('.mh-hero')
    const sections = [
      ['mh-how', 'Use cases'],
      ['mh-proof', 'Live proof'],
      ['mh-tech', 'How it works'],
    ].map(([id, label]) => [document.getElementById(id), label]).filter(([el]) => el)
    if (!hero) return
    let pastHero = false
    const visible = new Map()
    const heroIo = new IntersectionObserver(([e]) => {
      pastHero = !e.isIntersecting && e.boundingClientRect.top < 0
      if (!pastHero) setSectionPill('')
      else {
        let best = ''
        let ratio = 0
        for (const [el, label] of sections) {
          const r = visible.get(el) || 0
          if (r >= ratio) { ratio = r; best = label }
        }
        setSectionPill(best || 'Use cases')
      }
    }, { threshold: 0 })
    const secIo = new IntersectionObserver(es => {
      es.forEach(e => visible.set(e.target, e.isIntersecting ? e.intersectionRatio : 0))
      if (!pastHero) return
      let best = ''
      let ratio = -1
      for (const [el, label] of sections) {
        const r = visible.get(el) || 0
        if (r > ratio) { ratio = r; best = label }
      }
      if (best) setSectionPill(best)
    }, { threshold: [0, 0.15, 0.35, 0.6] })
    heroIo.observe(hero)
    sections.forEach(([el]) => secIo.observe(el))
    return () => { heroIo.disconnect(); secIo.disconnect() }
  }, [])

  const navItems = [
    ['cover', 'Cover'],
    ['proof', 'Proof'],
    ['pool', 'Pool'],
    ['claim', 'Claims'],
    ['docs', 'Docs'],
  ]
  const stackItems = LOGOS

  return (
    <div className={'mh' + (announce ? '' : ' announce-off')}>
      {announce && (
        <div className="mh-announce-clip">
          <div className="mh-announce" role="region" aria-label="Announcement">
            <BannerHexes />
            <div className="mh-announce-copy">
              <span className="mh-announce-desk">
                <b>CoverPool v3 Live</b>
                <span className="mh-announce-div" aria-hidden="true">|</span>
                <span>Confidential income cover on BSC Testnet</span>
                <button className="mh-announce-cta" onClick={() => go('proof')}>Inspect proof</button>
              </span>
              <span className="mh-announce-mob">
                <b>CoverPool v3</b>
                <span className="mh-announce-div" aria-hidden="true">|</span>
                <span className="mh-announce-trunc">Confidential cover...</span>
                <button className="mh-announce-arrow" onClick={() => go('proof')} aria-label="Inspect proof">→</button>
              </span>
            </div>
            <button className="mh-announce-x" onClick={() => setAnnounce(false)} aria-label="Dismiss announcement">×</button>
          </div>
        </div>
      )}
      <div className="mh-shell">
      <header className="mh-header">
        <div className="mh-hwrap">
          <button className="mh-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Dune home">
            <img className="mh-mark" src="/logo.svg" alt="" aria-hidden="true" />DUNE
          </button>
          <nav className="mh-nav" aria-label="Homepage">
            {navItems.map(([r, label]) => (
              <button key={r} onClick={() => go(r)}>{label}</button>
            ))}
          </nav>
          <div className="mh-hright">
            <button className="mh-pill white" onClick={() => go('app')}>Explore app</button>
            <button className="mh-pill dark" onClick={getStarted}>Get started</button>
            <button className="mh-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          </div>
        </div>
        {menu && (
          <div className="mh-menu" role="menu" aria-label="Menu">
            {[...navItems, ['app', 'Explore app'], ['policy', 'My policy'], ['how', 'How it works']].map(([r, label]) => (
              <button key={r} role="menuitem" onClick={() => { setMenu(false); go(r) }}>{label}</button>
            ))}
            <button role="menuitem" onClick={() => { setMenu(false); getStarted() }}>Get started</button>
          </div>
        )}
      </header>

      <main className="mh-frame">
        <div className="mh-hero">
          <div className="mh-eyebrow hero-enter"><span className="br">{'{'}</span> Confidential income cover <span className="br">{'}'}</span></div>
          <h1 className="hero-enter d1">
            <span className="mh-line">Cover, without telling</span>
            <span className="mh-line mh-line2">
              anyone
              <span className="rot-dots" aria-hidden="true"><i /><i /><i /><i /></span>
              <SlideWord words={HERO_WORDS} />
            </span>
          </h1>
          <p className="mh-sub hero-enter d2">
            Dune is confidential income cover for people who work for themselves, priced on encrypted answers.
          </p>
          <div className="mh-cta hero-enter d3">
            <button className="mh-btn" onClick={getStarted}>Get cover</button>
            <button className="mh-btn white" onClick={() => go('proof')}>Live proof</button>
          </div>
        </div>

        <div className="mh-stats hero-enter d4">
          {[
            ['Premium', '2–8%', '30-day cover tier'],
            ['Cover period', '30 days', 'Active on chain 97'],
            ['Signatures', '1', 'Single-tx buy'],
            ['Answers revealed', '0', 'Score stays private'],
          ].map(([label, value, sub]) => (
            <div className="mh-stat" key={label}>
              <label>{label}</label>
              <b>{value}</b>
              <small>{sub}</small>
            </div>
          ))}
        </div>

        <div className="mh-marquee">
          <span className="lbl">Built with</span>
          <div className="mh-track-clip"><div className={`mh-track ${paused ? 'paused' : ''}`} aria-hidden="true">
            {[...stackItems, ...stackItems].map((logo, i) => (
              <span className="mh-brand" key={logo.name + i}>
                <img className="brand-logo" src={logo.src} alt={logo.name} width={logo.w} height={logo.h} />
              </span>
            ))}
          </div></div>
          <div className="mh-pause-wrap">
            <button
              className="mh-pause"
              aria-label={paused ? 'Play marquee' : 'Pause marquee'}
              aria-pressed={paused}
              onClick={() => setPaused(p => !p)}
            >
              {paused ? '▶' : '❚❚'}
            </button>
          </div>
        </div>

        <section className="mh-section reveal" id="mh-how">
          <div className="mh-shead-stack">
            <div className="mh-eyebrow"><span className="br">{'{'}</span> Use cases <span className="br">{'}'}</span></div>
            <h2>Work stops. Cover pays.</h2>
            <p className="mh-lead">
              Freelance, contract, or independent work — when your income depends on you showing up, Dune covers the month you cannot work without making you expose private data on-chain.
            </p>
            <div className="mh-section-action">
              <button className="mh-pill" onClick={() => go('cover')}>Start a quote</button>
              <button className="mh-pill" onClick={() => go('how')}>How it works</button>
            </div>
          </div>
          <div className="mh-cards">
            {[
              ['ENCRYPTED ANSWERS', 'cipher', '5 bands', 'Zero ACL', 'Answer in private', 'Five banded questions are encrypted in your browser. CoverPool computes a risk score nobody can decrypt.', 'cover'],
              ['ENCRYPTED PREMIUM', 'ring', '2–8%', 'Holder only', 'Only you see the price', 'Your premium is computed on ciphertext. One free wallet signature decrypts it for you and nobody else.', 'policy'],
              ['CONFIDENTIAL PAYOUT', 'quorum', '2 of 3', 'ERC-7984', 'Claim without exposing', 'A jury checks the trigger happened without ever seeing your answers, risk score, cover, or payout.', 'proof'],
            ].map(([label, art, num, tag, title, text, route]) => (
              <article className="mh-card" key={title}>
                <div className="mh-card-visual">
                  <div className="mh-card-head">
                    <span className="mh-cardlabel">{label}</span>
                    <button className="mh-card-arrow" onClick={() => go(route)} aria-label={`Open ${title}`}>↗</button>
                  </div>
                  <div className="mh-card-art">
                    <CardArt kind={art} />
                    <span className="mh-card-art-meta">
                      <span className="mh-card-art-num">{num}</span>
                      <span className="mh-card-art-tag">{tag}</span>
                    </span>
                  </div>
                </div>
                <div className="mh-cardbody">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="mh-counter reveal" aria-label="Live pool numbers">
          <div className="mh-num">{err ? '—' : pool ? pool.policies : '…'}</div>
          <p>
            {err
              ? <>Pool data temporarily unavailable. <button className="mh-retry" onClick={reload} disabled={loading}>{loading ? 'Retrying…' : 'Try again'}</button></>
              : <>Policies created on-chain · {pool ? pool.quotes : '…'} quotes priced · {pool ? pool.claims : '…'} claim filed &amp; paid · Pool solvent: <strong>{solvent}</strong>. Answers revealed to price a policy: 0.</>}
          </p>
          <div className="mh-section-action">
            <button className="mh-textlink" onClick={() => go('pool')}>Check the pool →</button>
            <button className="mh-textlink" onClick={() => go('proof')}>Inspect Claim #1 →</button>
          </div>
        </section>

        <section className="mh-section reveal" id="mh-proof" aria-label="Live proof">
          <div className="mh-shead-stack">
            <div className="mh-eyebrow"><span className="br">{'{'}</span> Live on-chain proof <span className="br">{'}'}</span></div>
            <h2>Live, not a mockup.</h2>
            <p className="mh-lead">
              CoverPool v3 is deployed on BNB Smart Chain testnet and exact-match verified on Sourcify. Inspect every transaction from Quote #1 through auto-jury Claim #1 payout with zero wallet connection.
            </p>
            <div className="mh-section-action">
              <button className="mh-pill" onClick={() => go('proof')}>Open full proof view</button>
              <a className="mh-pill" href={SOURCIFY_URL} target="_blank" rel="noreferrer">Sourcify exact match ↗</a>
            </div>
          </div>

          <div className="mh-tech">
            <div className="mh-t">
              <div className="mh-t-top"><label>Contract v3</label><span className="mh-t-icon"><TechIcon kind="code" /></span></div>
              <div className="mh-t-mid">
                <b>0x9E3a…E8a5</b>
                <p><a href={BSCSCAN_ADDR(V2_CONTRACTS.coverPool)} target="_blank" rel="noreferrer">CoverPool on BscScan ↗</a></p>
              </div>
            </div>
            <div className="mh-t">
              <div className="mh-t-top"><label>Source</label><span className="mh-t-icon"><TechIcon kind="check" /></span></div>
              <div className="mh-t-mid">
                <b>Verified</b>
                <p><a href={SOURCIFY_URL} target="_blank" rel="noreferrer">Exact-match on Sourcify ↗</a></p>
              </div>
            </div>
            <div className="mh-t">
              <div className="mh-t-top"><label>Claim #1</label><span className="mh-t-icon"><TechIcon kind="shield" /></span></div>
              <div className="mh-t-mid">
                <b>Paid (2/3)</b>
                <p><a href={BSCSCAN_TX(CLAIM_ONE_PROOF.steps[5].tx)} target="_blank" rel="noreferrer">Payout tx on BscScan ↗</a></p>
              </div>
            </div>
            <div className="mh-t">
              <div className="mh-t-top"><label>Pool seed</label><span className="mh-t-icon"><TechIcon kind="vault" /></span></div>
              <div className="mh-t-mid">
                <b>20,000 cUSD</b>
                <p>Solvent proof: <strong>{solvent}</strong>. Max cover (5,000) is under 25% of reserves.</p>
              </div>
            </div>
          </div>

          <ClaimOneProofCard compact go={go} />
        </section>

        <section className="mh-section reveal" id="mh-tech">
          <div className="mh-shead-stack">
            <div className="mh-eyebrow"><span className="br">{'{'}</span> Technology <span className="br">{'}'}</span></div>
            <h2>Private by construction.</h2>
            <p className="mh-lead">
              Risk is scored under encryption with zero ACL grants, payments guard against silent ERC-7984 zero-transfers, and solvency reveals one public boolean.
            </p>
            <div className="mh-section-action">
              <button className="mh-pill" onClick={() => go('docs')}>Read documentation</button>
            </div>
          </div>
          <div className="mh-tech">
            {[
              ['Encryption', 'lock', 'Zero-ACL Score', 'Answers are scored under Zama FHE. No ACL grant is ever issued on the risk score handle — nobody can decrypt it.'],
              ['ERC-7984 Guard', 'shield', 'Paid-in-full Proof', 'Confidential transfers clamp to zero instead of reverting; finalizeBuy verifies a KMS proof and auto-refunds short pays.'],
              ['Solvency', 'check', 'One Boolean', 'Anyone can trigger an encrypted comparison of reserves vs liabilities and verify the single SOLVENT bit on-chain.'],
              ['Checkout v2', 'bolt', '1-Tx Buy', 'One buyer transaction via confidentialTransferAndCall; relayer loads free test cUSD and activates the policy.'],
            ].map(([label, icon, value, text]) => (
              <div className="mh-t" key={label}>
                <div className="mh-t-top"><label>{label}</label><span className="mh-t-icon"><TechIcon kind={icon} /></span></div>
                <div className="mh-t-mid"><b>{value}</b><p>{text}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section className="mh-section mh-faq reveal" id="mh-faq">
          <div>
            <div className="mh-eyebrow"><span className="br">{'{'}</span> FAQ <span className="br">{'}'}</span></div>
            <h2>Dune, in brief.</h2>
          </div>
          <div>
            <details open><summary>Who can see my answers or risk score?</summary><p>Nobody. Your answers are encrypted in the browser, and CoverPool never grants decryption ACL on the computed risk score handle.</p></details>
            <details><summary>Who can see what I paid?</summary><p>Only your wallet can decrypt your premium and cover amount. On-chain observers see policy existence and status, never amounts.</p></details>
            <details><summary>How does a claim work?</summary><p>The holder files a claim on an active policy. Two of three jurors approve the trigger event without seeing amounts, and the encrypted cover pays automatically in the second approval tx.</p></details>
            <details><summary>Do I need real money or mainnet BNB?</summary><p>No. Dune runs on BNB Smart Chain testnet with free test cUSD. If your connected wallet is low on tBNB gas, the app offers an inline test-gas drip button.</p></details>
          </div>
        </section>

        <section className="mh-final reveal">
          <div className="mh-eyebrow"><span className="br">{'{'}</span> Get started <span className="br">{'}'}</span></div>
          <h2>Cover that never asks you to explain yourself.</h2>
          <div className="mh-cta">
            <button className="mh-btn" onClick={getStarted}>Get started</button>
            <button className="mh-btn white" onClick={() => go('proof')}>Inspect Claim #1 ↗</button>
          </div>
        </section>

        <footer className="mh-footer">
          <div>
            <button className="mh-logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Dune home">
              <img className="mh-mark" src="/logo.svg" alt="" aria-hidden="true" />DUNE
            </button>
            <p className="mh-note">Confidential income cover for people who work for themselves. Testnet only — no real money.</p>
          </div>
          <div><h4>Cover</h4>
            <button onClick={() => go('cover')}>Get cover</button>
            <button onClick={() => go('policy')}>My policy</button>
            <button onClick={() => go('claim')}>Claim</button></div>
          <div><h4>Pool</h4>
            <button onClick={() => go('pool')}>Solvency</button>
            <button onClick={() => go('proof')}>Live proof</button>
            <button onClick={() => scrollTo('mh-how')}>Use cases</button></div>
          <div><h4>Build</h4>
            <a href="https://github.com/Krusherk/dune" target="_blank" rel="noreferrer">GitHub</a>
            <a href={BSCSCAN_ADDR(V2_CONTRACTS.coverPool)} target="_blank" rel="noreferrer">Contract</a>
            <a href={SOURCIFY_URL} target="_blank" rel="noreferrer">Sourcify</a>
            <button onClick={() => go('docs')}>Docs</button></div>
          <div><h4>Resources</h4>
            <button onClick={() => go('how')}>How it works</button>
            <button onClick={() => scrollTo('mh-faq')}>FAQ</button></div>
        </footer>
        <div className="mh-legal"><span>© 2026 Dune</span><span>BNB Testnet · Zama FHE · ERC-7984</span></div>
      </main>
      </div>
      {sectionPill && (
        <button className="mh-secpill" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          {sectionPill} <span aria-hidden="true">↑</span>
        </button>
      )}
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
      flash('No browser wallet found. Open Dune in a wallet browser or install MetaMask.')
      return
    }
    try {
      const provider = new BrowserProvider(window.ethereum)
      await provider.send('eth_requestAccounts', [])
      try { await provider.send('wallet_switchEthereumChain', [{ chainId: '0x61' }]) } catch {
        await provider.send('wallet_addEthereumChain', [{
          chainId: '0x61', chainName: 'BNB Smart Chain Testnet',
          nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
          rpcUrls: [RPC], blockExplorerUrls: ['https://testnet.bscscan.com'],
        }])
      }
      const signer = await provider.getSigner()
      signerRef.current = signer
      setAccount(await signer.getAddress())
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
      {route === 'proof' && <LiveProof pool={pool} err={err} go={go} route={route} />}
      {route === 'how' && <How go={go} route={route} />}
      {route === 'docs' && <Docs go={go} route={route} />}
    </Shell>
  )
}

createRoot(document.getElementById('root')).render(<App />)
