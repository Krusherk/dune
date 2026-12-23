import { chromium } from 'playwright-core'
import { mkdirSync } from 'fs'
mkdirSync(new URL('../screenshots/pages-v3', import.meta.url), { recursive: true })
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
const routes = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'how']
const results = []
let clicks = 0, failures = 0

for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  for (const route of routes) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
    const errors = []
    page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
    await page.goto(`http://localhost:4173/#/${route}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2800)
    await page.screenshot({ path: `screenshots/pages-v3/${name}-${route}.png` })
    // click-test every visible enabled button (skip external links, connect wallet)
    const count = await page.$$eval('button', els => els.length)
    for (let i = 0; i < count; i++) {
      try {
        const info = await page.$$eval('button', (els, idx) => {
          const e = els[idx]
          if (!e) return null
          const r = e.getBoundingClientRect()
          const style = getComputedStyle(e)
          return { label: (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 40),
            visible: r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none',
            disabled: e.disabled, h: Math.round(r.height) }
        }, i)
        if (!info || !info.visible || info.disabled) continue
        if (/connect wallet/i.test(info.label)) { results.push(`${name}/${route} skip wallet (no injected wallet in headless)`); continue }
        const btn = page.locator('button').nth(i)
        await btn.scrollIntoViewIfNeeded({ timeout: 2500 }).catch(() => {})
        await btn.click({ timeout: 2500 })
        clicks++
        await page.waitForTimeout(350)
        // if navigation happened, return to route for remaining buttons
        if (!page.url().includes(`#/${route}`)) {
          await page.goto(`http://localhost:4173/#/${route}`, { waitUntil: 'domcontentloaded' })
          await page.waitForTimeout(600)
        }
        if (info.h < 40) results.push(`${name}/${route} small target ${info.h}px: "${info.label}"`)
      } catch (e) {
        failures++
        results.push(`${name}/${route} click#${i} FAILED ${String(e).slice(0, 120)}`)
        await page.goto(`http://localhost:4173/#/${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
        await page.waitForTimeout(500)
      }
    }
    if (errors.length) results.push(`${name}/${route} pageerrors: ${errors.join(' | ')}`)
    await page.close()
  }
}
// cover flow interaction: answer through to cover step, screenshot review-gating states
for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  await page.goto('http://localhost:4173/#/cover', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  for (let s = 0; s < 5; s++) {
    await page.locator('.answer').first().click()
    await page.waitForTimeout(250)
    if (s === 0) await page.screenshot({ path: `screenshots/pages-v3/${name}-cover-selected.png` })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(250)
  }
  await page.screenshot({ path: `screenshots/pages-v3/${name}-cover-amount.png` })
  const stepText = await page.locator('.progress-head').innerText()
  results.push(`${name} cover flow reached: ${stepText.replace(/\n/g, ' ')}`)
  await page.close()
}
await browser.close()
console.log(`clicks ok=${clicks} failures=${failures}`)
console.log(results.join('\n') || 'no issues')
