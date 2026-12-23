import { chromium } from 'playwright-core'
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
for (const [name, viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  for (const route of ['home','app','cover','policy','pool','claim','how']) {
    await page.goto(`http://localhost:4173/#/${route}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(()=>{})
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `screenshots/pages/${name}-${route}.png` })
    console.log(name, route)
  }
  await page.close()
}
await browser.close()
