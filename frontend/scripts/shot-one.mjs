import { chromium } from 'playwright-core'
// quick single-route shot against dev server: node scripts/shot-one.mjs cover mobile out.png
const [route = 'home', size = 'mobile', out = 'screenshots/buttons/quick.png'] = process.argv.slice(2)
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
const [width, height] = size === 'mobile' ? [390, 844] : [1440, 900]
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
await page.goto(`http://127.0.0.1:5173/#/${route}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2200)
if (route === 'cover') {
  await page.locator('.answer').nth(1).click()
  await page.waitForTimeout(350)
}
await page.screenshot({ path: out })
await browser.close()
console.log(out)
