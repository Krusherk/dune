import { chromium } from 'playwright-core'
import http from 'http'; import fs from 'fs'; import path from 'path'
const root = process.env.HOME + '/workspace/zama-bnb-insurance/frontend/dist'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'}
const srv=http.createServer((req,res)=>{let p=path.join(root,req.url.split('?')[0]);if(!fs.existsSync(p)||fs.statSync(p).isDirectory())p=path.join(root,'index.html');res.setHeader('content-type',types[path.extname(p)]||'application/octet-stream');fs.createReadStream(p).pipe(res)})
await new Promise(r=>srv.listen(4173,r))
const exe=process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
const browser=await chromium.launch({executablePath:exe})
const page=await browser.newPage({viewport:{width:390,height:844}})
const errors=[];page.on('pageerror',e=>errors.push(String(e).slice(0,200)))
await page.goto('http://localhost:4173/',{waitUntil:'networkidle',timeout:60000}).catch(()=>{})
await page.waitForTimeout(4000)
const btn=page.locator('button.connect').first()
console.log('connect text:',await btn.textContent().catch(()=> 'none'))
await btn.click().catch(e=>console.log('click fail',String(e).slice(0,150)))
await page.waitForTimeout(6000)
await page.screenshot({path:process.env.HOME+'/workspace/zama-bnb-insurance/frontend/screenshots/privy-login.png'})
console.log('body has email/login:',/email|log in|sign in/i.test(await page.locator('body').innerText()))
console.log('errors:',errors.slice(0,3))
await browser.close();srv.close()
