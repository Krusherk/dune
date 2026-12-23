import { chromium } from 'playwright-core'
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
for (const [name, w, h, routes] of [['desktop', 1440, 900, ['home', 'app', 'pool']], ['mobile', 390, 844, ['home', 'cover', 'claim', 'policy', 'pool', 'app', 'how']]]) {
  for (const route of routes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })
    const errs = []
    page.on('pageerror', e => errs.push(String(e)))
    await page.goto(`http://localhost:4173/#/${route}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2600)
    await page.screenshot({ path: `screenshots/pages-v3/${name}-${route}.png` })
    console.log(name, route, 'errors', errs.length)
    await page.close()
  }
}
await browser.close()
