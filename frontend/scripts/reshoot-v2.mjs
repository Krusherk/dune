import { chromium } from 'playwright-core'
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
for (const [name,w,h] of [['desktop',1440,900],['mobile',390,844]])
  for (const route of ['home','app','cover','how']) {
    const page = await browser.newPage({ viewport:{width:w,height:h}, deviceScaleFactor:2 })
    await page.goto(`http://localhost:4173/#/${route}`, {waitUntil:'domcontentloaded'})
    await page.waitForTimeout(2600)
    await page.screenshot({ path:`screenshots/pages-v2/${name}-${route}.png` })
    await page.close()
  }
await browser.close(); console.log('reshot')
