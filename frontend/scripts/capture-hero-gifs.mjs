import { chromium } from 'playwright-core'
import { mkdirSync, rmSync } from 'fs'
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
for (const [name, width, height] of [['mobile', 390, 844], ['desktop', 1440, 900]]) {
  const dir = `screenshots/frames-${name}-v2`
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1800)
  await page.evaluate(() => window.scrollTo(0, 0))
  if (name === 'desktop') { await page.mouse.move(720, 450); await page.waitForTimeout(800) }
  const frames = 28
  for (let i = 0; i < frames; i++) {
    await page.screenshot({ path: `${dir}/f${String(i).padStart(2, '0')}.png` })
    await page.waitForTimeout(125)
  }
  console.log(name, 'frames', frames)
  await page.close()
}
await browser.close()
