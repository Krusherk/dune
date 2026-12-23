import { chromium } from 'playwright-core'
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
let clicks=0
for (const [name,width,height] of [['desktop',1440,900],['mobile',390,844]]) {
  for (const route of ['home','cover','pool']) {
    const page = await browser.newPage({ viewport:{width,height}, deviceScaleFactor:2 })
    const errs=[]; page.on('pageerror',e=>errs.push(String(e)))
    await page.goto(`http://127.0.0.1:4173/#/${route}`,{waitUntil:'domcontentloaded'})
    await page.waitForTimeout(2400)
    if(route==='cover'){ await page.locator('.answer').nth(1).click(); clicks++; await page.waitForTimeout(350) }
    await page.screenshot({path:`screenshots/buttons/${name}-${route}.png`})
    console.log(name,route,'errors',errs.length)
    await page.close()
  }
  const page = await browser.newPage({ viewport:{width,height}, deviceScaleFactor:3 })
  await page.goto('http://127.0.0.1:4173/#/home',{waitUntil:'domcontentloaded'})
  await page.waitForTimeout(2200)
  await page.locator('.hero-ctas').scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
  const box = await page.locator('.hero-ctas').boundingBox()
  await page.screenshot({path:`screenshots/buttons/${name}-hero-buttons-closeup.png`,clip:{x:Math.max(0,box.x-46),y:Math.max(0,box.y-46),width:Math.min(width,box.width+92),height:box.height+92}})
  await page.locator('.btn-hero').click(); clicks++; await page.waitForTimeout(800)
  console.log(name,'after hero click hash', await page.evaluate(()=>location.hash))
  await page.close()
  const cp = await browser.newPage({ viewport:{width,height}, deviceScaleFactor:3 })
  await cp.goto('http://127.0.0.1:4173/#/cover',{waitUntil:'domcontentloaded'})
  await cp.waitForTimeout(1800); await cp.locator('.answer').nth(1).click(); clicks++; await cp.waitForTimeout(350)
  await cp.locator('.answergrid').scrollIntoViewIfNeeded(); await cp.waitForTimeout(250)
  const ab = await cp.locator('.answergrid').boundingBox()
  await cp.screenshot({path:`screenshots/buttons/${name}-cover-answers-closeup.png`,clip:{x:Math.max(0,ab.x-20),y:Math.max(0,ab.y-20),width:Math.min(width,ab.width+40),height:Math.min(height-ab.y+20,ab.height+40)}})
  await cp.close()
}
await browser.close(); console.log('quick clicks',clicks)
