import { chromium } from 'playwright-core'
import { mkdirSync } from 'fs'
mkdirSync(new URL('../screenshots', import.meta.url), { recursive: true })
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
const results = []
for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  page.on('console', m => { if (m.type() === 'error') results.push(`${name} console: ${m.text()}`) })
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `screenshots/${name}-hero.png` })
  // click-test every visible button/link
  const labels = await page.$$eval('button, a.pill', els => els.map(e => (e.innerText || '').trim()).filter(Boolean))
  for (const label of [...new Set(labels)]) {
    try {
      const el = page.getByText(label, { exact: true }).first()
      await el.scrollIntoViewIfNeeded({ timeout: 3000 })
      const before = await page.evaluate(() => window.scrollY)
      await el.click({ timeout: 3000 })
      await page.waitForTimeout(700)
      const after = await page.evaluate(() => window.scrollY)
      results.push(`${name} click "${label}": ok scroll ${before}->${after}`)
    } catch (e) { results.push(`${name} click "${label}": FAILED ${String(e).slice(0, 120)}`) }
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(600)
  await page.screenshot({ path: `screenshots/${name}-full.png`, fullPage: true })
  await page.close()
}
await browser.close()
console.log(results.join('\n'))
