import React, { useEffect, useState } from 'react'
import { PrivyProvider, usePrivy, useWallets } from '@privy-io/react-auth'
import { bscTestnet } from 'viem/chains'
import { BrowserProvider } from 'ethers'

const appId = import.meta.env.VITE_PRIVY_APP_ID

function Bridge({ onAccount, signerRef, connectRef, flash, hideButton }) {
  const { ready, authenticated, login, logout } = usePrivy()
  const { wallets } = useWallets()
  const wallet = wallets[0]

  useEffect(() => {
    connectRef.current = () => {
      if (!ready) return false
      if (!authenticated) login()
      return true
    }
  }, [ready, authenticated, login, connectRef])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (authenticated && wallet) {
        try {
          if (wallet.chainId !== 'eip155:97') await wallet.switchChain(97)
          const eip1193 = await wallet.getEthereumProvider()
          const provider = new BrowserProvider(eip1193)
          const signer = await provider.getSigner()
          if (cancelled) return
          signerRef.current = signer
          onAccount(wallet.address)
        } catch {
          if (!cancelled) flash?.('Wallet connected, but switching to BNB Smart Chain testnet failed. Try reconnecting.')
        }
      } else if (ready && !authenticated) {
        signerRef.current = null
        onAccount('')
      }
    })()
    return () => { cancelled = true }
  }, [authenticated, wallet?.address, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  if (hideButton) return null
  if (!ready) return <button className="connect" disabled>Connect wallet</button>
  if (!authenticated) return <button className="connect" onClick={login}>Connect wallet</button>
  const addr = wallet?.address || ''
  const label = addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : 'Connected'
  return <WalletChip addr={addr} label={label} logout={logout} flash={flash} />
}

function WalletChip({ addr, label, logout, flash }) {
  const [copied, setCopied] = useState(false)
  const [open, setOpen] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(addr) } catch {
      const t = document.createElement('textarea'); t.value = addr; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove()
    }
    setCopied(true); flash?.('Wallet address copied.')
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <span className="wallet-chip">
      <button className="connect" onClick={copy} aria-label={`Copy wallet address ${addr}`} title="Tap to copy address">
        {copied ? 'Copied ✓' : `${label} ⧉`}
      </button>
      <button className="connect wallet-menu-btn" onClick={() => setOpen(o => !o)} aria-label="Wallet options" aria-expanded={open}>▾</button>
      {open && (
        <span className="wallet-menu" role="menu">
          <span className="wallet-menu-addr">{addr}</span>
          <button role="menuitem" onClick={() => { copy(); setOpen(false) }}>Copy address</button>
          <button role="menuitem" onClick={logout}>Disconnect</button>
        </span>
      )}
    </span>
  )
}

export default function PrivyWallet(props) {
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ['email', 'wallet'],
        appearance: { theme: 'light', accentColor: '#111111', walletChainType: 'ethereum-only' },
        // Jake wants to SEE each approval: embedded wallet shows a Privy
        // confirmation popup for every transaction and signature.
        embeddedWallets: { ethereum: { createOnLogin: 'users-without-wallets' }, showWalletUIs: true },
        defaultChain: bscTestnet,
        supportedChains: [bscTestnet],
      }}
    >
      <Bridge {...props} />
    </PrivyProvider>
  )
}
