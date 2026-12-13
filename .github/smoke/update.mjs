import { chromium } from 'playwright'
let browser
for (let i = 0; i < 40 && !browser; i++) {
  try { browser = await chromium.connectOverCDP('http://127.0.0.1:9222') } catch { await new Promise((r) => setTimeout(r, 1000)) }
}
const page = browser.contexts()[0].pages()[0]
const button = page.getByRole('button', { name: /Update to/ })
await button.waitFor({ timeout: 60000 })
console.log('button:', await button.innerText())
await button.click()
for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 1000)); console.log((await page.locator('header, .band').first().innerText().catch(() => 'app closed')).replace(/\s+/g, ' ').slice(0, 200)) }
process.exit(0)
