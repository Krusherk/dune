import { chromium } from 'playwright-core'
import { mkdirSync } from 'fs'
mkdirSync(new URL('../screenshots/buttons', import.meta.url), { recursive: true })
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
const results = []
let clicks = 0, failures = 0

async function clipAround(page, selector, pad, path) {
  const box = await page.locator(selector).first().boundingBox()
  if (!box) { results.push(`no box for ${selector}`); return }
  const vp = page.viewportSize()
  const x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad)
  await page.screenshot({ path, clip: {
    x, y,
    width: Math.min(vp.width - x, box.width + pad * 2),
    height: Math.min(vp.height - y, box.height + pad * 2),
  } })
}

// full pages home/cover/pool + close-ups + press state
for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  for (const route of ['home', 'cover', 'pool']) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
    const errors = []
    page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
    await page.goto(`http://127.0.0.1:4173/#/${route}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2600)
    if (route === 'cover') {
      await page.locator('.answer').first().click()
      await page.waitForTimeout(400)
    }
    await page.screenshot({ path: `screenshots/buttons/${name}-${route}.png` })
    if (errors.length) results.push(`${name}/${route} pageerrors: ${errors.join(' | ')}`)
    await page.close()
  }
  // hero CTA close-up, resting + pressed (mouse held down)
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3 })
  await page.goto('http://127.0.0.1:4173/#/home', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2200)
  await page.locator('.hero-ctas').scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  await clipAround(page, '.hero-ctas', 46, `screenshots/buttons/${name}-hero-buttons-closeup.png`)
  const box = await page.locator('.btn-hero').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(250)
  await clipAround(page, '.hero-ctas', 46, `screenshots/buttons/${name}-hero-buttons-hover.png`)
  await page.mouse.down()
  await page.waitForTimeout(300)
  await clipAround(page, '.hero-ctas', 46, `screenshots/buttons/${name}-hero-buttons-pressed.png`)
  await page.mouse.up()
  await page.waitForTimeout(600)
  await page.close()
  // answer tiles close-up with one selected (pressed-in)
  const cp = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3 })
  await cp.goto('http://127.0.0.1:4173/#/cover', { waitUntil: 'domcontentloaded' })
  await cp.waitForTimeout(1800)
  await cp.locator('.answer').nth(1).click()
  await cp.waitForTimeout(400)
  await cp.locator('.answergrid').scrollIntoViewIfNeeded()
  await cp.waitForTimeout(300)
  await clipAround(cp, '.form-card', 30, `screenshots/buttons/${name}-cover-answers-closeup.png`)
  await cp.close()
}

// long-label + chips state (cover amount step)
for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  await page.goto('http://127.0.0.1:4173/#/cover', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1600)
  for (let s = 0; s < 5; s++) {
    await page.locator('.answer').first().click(); await page.waitForTimeout(180)
    await page.getByRole('button', { name: 'Continue' }).click(); await page.waitForTimeout(180)
  }
  await page.locator('.form-nav').scrollIntoViewIfNeeded(); await page.waitForTimeout(300)
  await page.screenshot({ path: `screenshots/buttons/${name}-cover-longlabel.png` })
  await page.close()
}
if (process.argv.includes('--shots-only')) { await browser.close(); console.log('shots only'); process.exit(0) }

// click-test every button, all routes, both widths
const routes = ['home', 'app', 'cover', 'policy', 'pool', 'claim', 'how']
for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  for (const route of routes) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    const errors = []
    page.on('pageerror', e => errors.push(String(e).slice(0, 160)))
    await page.goto(`http://127.0.0.1:4173/#/${route}`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2000)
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
        if (/connect wallet/i.test(info.label)) { results.push(`${name}/${route} skip wallet`); continue }
        const btn = page.locator('button').nth(i)
        await btn.scrollIntoViewIfNeeded({ timeout: 2500 }).catch(() => {})
        await btn.click({ timeout: 2500 })
        clicks++
        await page.waitForTimeout(320)
        if (!page.url().includes(`#/${route}`)) {
          await page.goto(`http://127.0.0.1:4173/#/${route}`, { waitUntil: 'domcontentloaded' })
          await page.waitForTimeout(550)
        }
        if (info.h < 40) results.push(`${name}/${route} small target ${info.h}px: "${info.label}"`)
      } catch (e) {
        failures++
        results.push(`${name}/${route} click#${i} FAILED ${String(e).slice(0, 120)}`)
        await page.goto(`http://127.0.0.1:4173/#/${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {})
        await page.waitForTimeout(500)
      }
    }
    if (errors.length) results.push(`${name}/${route} pageerrors: ${errors.join(' | ')}`)
    await page.close()
  }
  // wizard through all steps
  const page = await browser.newPage({ viewport: { width, height } })
  await page.goto('http://127.0.0.1:4173/#/cover', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  for (let s = 0; s < 5; s++) {
    await page.locator('.answer').first().click()
    await page.waitForTimeout(200)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.waitForTimeout(200)
  }
  results.push(`${name} cover flow reached: ${(await page.locator('.progress-head').innerText()).replace(/\n/g, ' ')}`)
  await page.close()
}
await browser.close()
console.log(`clicks ok=${clicks} failures=${failures}`)
console.log(results.join('\n') || 'no issues')
