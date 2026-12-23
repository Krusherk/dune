import { chromium } from 'playwright-core'
import { mkdirSync } from 'fs'
mkdirSync(new URL('../screenshots', import.meta.url), { recursive: true })
const exe = process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser = await chromium.launch({ executablePath: exe })
const ASSETS = ['card-img', 'keychain-img', 'sticker-img', 'butterfly-img', 'star-img', 'ticket-img']

async function sample(page) {
  return page.evaluate((assets) => {
    const out = {}
    for (const a of assets) {
      const el = document.querySelector('.' + a)
      out[a] = getComputedStyle(el).transform
    }
    return out
  }, ASSETS)
}

async function overlaps(page) {
  return page.evaluate((assets) => {
    const targets = [...document.querySelectorAll('.hero-copy h1, .tagline, .hero-copy .pill')]
      .map(el => ({ name: el.className || el.tagName, r: el.getBoundingClientRect() }))
    const hits = []
    for (const a of assets) {
      const r = document.querySelector('.' + a).getBoundingClientRect()
      for (const t of targets) {
        const ox = Math.min(r.right, t.r.right) - Math.max(r.left, t.r.left)
        const oy = Math.min(r.bottom, t.r.bottom) - Math.max(r.top, t.r.top)
        if (ox > 4 && oy > 4) hits.push(`${a} x ${t.name} overlap ${Math.round(ox)}x${Math.round(oy)}px`)
      }
    }
    return hits
  }, ASSETS)
}

for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  await page.goto('http://localhost:4173/', { waitUntil: 'networkidle' }).catch(() => {})
  await page.waitForTimeout(1200)

  // motion proof: transforms at 5 timestamps
  const samples = []
  for (let i = 0; i < 5; i++) {
    samples.push(await sample(page))
    await page.waitForTimeout(900)
  }
  for (const a of ASSETS) {
    const uniq = new Set(samples.map(s => s[a]))
    console.log(`${name} ${a}: ${uniq.size}/5 distinct transforms ${uniq.size > 1 ? 'MOVING' : 'STATIC ***'}`)
    console.log(`  t0=${samples[0][a]}`)
    console.log(`  t2=${samples[2][a]}`)
  }

  // overlap extremes over a full slow cycle
  const hitSet = new Set()
  for (let i = 0; i < 32; i++) {
    for (const h of await overlaps(page)) hitSet.add(h)
    await page.waitForTimeout(250)
  }
  console.log(`${name} overlap hits over 8s: ${hitSet.size ? [...hitSet].join(' | ') : 'none'}`)

  await page.screenshot({ path: `screenshots/${name}-hero.png` })

  if (name === 'desktop') {
    // parallax: move mouse corner to corner, wraps must shift by depth
    const before = await page.evaluate(() =>
      [...document.querySelectorAll('.float-wrap')].map(el => getComputedStyle(el).transform))
    await page.mouse.move(60, 60)
    await page.waitForTimeout(1600)
    const after = await page.evaluate(() =>
      [...document.querySelectorAll('.float-wrap')].map(el => getComputedStyle(el).transform))
    console.log('parallax wrap transforms before:', before.join(' '))
    console.log('parallax wrap transforms after mouse top-left:', after.join(' '))
    await page.mouse.move(1380, 840)
    await page.waitForTimeout(1600)
    const after2 = await page.evaluate(() =>
      [...document.querySelectorAll('.float-wrap')].map(el => getComputedStyle(el).transform))
    console.log('parallax wrap transforms after mouse bottom-right:', after2.join(' '))
    // gif frames: 24 frames over ~3.6s at mobile-ish crop of hero
    await page.mouse.move(720, 450)
    await page.waitForTimeout(1200)
    mkdirSync('screenshots/frames', { recursive: true })
    for (let i = 0; i < 24; i++) {
      await page.screenshot({ path: `screenshots/frames/f${String(i).padStart(2, '0')}.png` })
      await page.waitForTimeout(150)
    }
    console.log('gif frames captured: 24')
  }
  await page.close()
}

// reduced motion: animations off, static tilt kept
const rm = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
await rm.goto('http://localhost:4173/', { waitUntil: 'networkidle' }).catch(() => {})
await rm.waitForTimeout(800)
const rmState = await rm.evaluate((assets) => assets.map(a => {
  const cs = getComputedStyle(document.querySelector('.' + a))
  return `${a}: animation=${cs.animationName} transform=${cs.transform}`
}), ASSETS)
console.log('reduced-motion:\n' + rmState.join('\n'))
await rm.close()
await browser.close()
