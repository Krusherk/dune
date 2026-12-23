import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE || 'http://localhost:4173'
const PAGES = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'how']
mkdirSync('screenshots/pages', { recursive: true })
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })

for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
  for (const route of PAGES) {
    await page.goto(`${BASE}/#/${route}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
    await page.waitForTimeout(1600)
    await page.evaluate(() => (()=>{const t=document.querySelector('.wallet-toast'); if(t) t.style.display='none'})())
    await page.screenshot({ path: `screenshots/pages/${name}-${route}.png` })
    const count = await page.$$eval('button, a', els =>
      els.filter(e => e.offsetParent !== null && !e.disabled && !(e.href || '').startsWith('http')).length)
    let clicked = 0
    const failed = []
    for (let i = 0; i < count; i++) {
      await page.goto(`${BASE}/#/${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
      await page.waitForTimeout(450)
      const label = await page.evaluate(idx => {
        const els = [...document.querySelectorAll('button, a')]
          .filter(e => e.offsetParent !== null && !e.disabled && !(e.href || '').startsWith('http'))
        const el = els[idx]
        if (!el) return null
        el.scrollIntoView({ block: 'center' })
        return (el.innerText || '').trim().slice(0, 40)
      }, i)
      if (label === null) { failed.push(`#${i} missing`); continue }
      try {
        await page.evaluate(idx => {
          const els = [...document.querySelectorAll('button, a')]
            .filter(e => e.offsetParent !== null && !e.disabled && !(e.href || '').startsWith('http'))
          els[idx].click()
        }, i)
        await page.waitForTimeout(300)
        clicked++
      } catch (e) { failed.push(`${label}: ${String(e).slice(0, 80)}`) }
    }
    console.log(`${name} ${route}: buttons=${count} clicked=${clicked} failed=${failed.length} pageerrors=${errors.length}`)
    failed.forEach(f => console.log('  FAIL', f))
    errors.forEach(f => console.log('  ERR', f))
    errors.length = 0
  }
  await page.close()
}
await browser.close()
