import React, { useEffect } from 'react'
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
  return (
    <button className="connect" onClick={logout} aria-label={`Connected wallet ${addr}. Tap to disconnect`}>
      {label}
    </button>
  )
}

export default function PrivyWallet(props) {
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ['email', 'wallet'],
        appearance: { theme: 'light', accentColor: '#111111', walletChainType: 'ethereum-only' },
        embeddedWallets: { ethereum: { createOnLogin: 'users-without-wallets' } },
        defaultChain: bscTestnet,
        supportedChains: [bscTestnet],
      }}
    >
      <Bridge {...props} />
    </PrivyProvider>
  )
}
