import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
mkdirSync('shots', { recursive: true })
let browser
for (let i = 0; i < 40 && !browser; i++) {
  try { browser = await chromium.connectOverCDP('http://127.0.0.1:9222') } catch { await new Promise((r) => setTimeout(r, 1000)) }
}
if (!browser) throw new Error('could not connect to the app')
const page = browser.contexts()[0].pages()[0]
const errors = []
page.on('pageerror', (e) => errors.push('page: ' + e.message))
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()))
page.setDefaultTimeout(15000)
let step = 0
const shot = async (n) => { await page.waitForTimeout(500); await page.screenshot({ path: `shots/${++step}-${n}.png` }) ; console.log('ok', n) }
const btn = (n) => page.getByRole('button', { name: n, exact: true })
const must = (ok, what) => { if (!ok) throw new Error(what) }
const pick = (label, value) => page.getByLabel(label, { exact: true }).selectOption(value)
try {
  await page.getByRole('radio', { name: 'light' }).waitFor(); await page.waitForTimeout(1500)
  console.log('url', page.url(), 'fonts', await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family)))
  await page.getByRole('radio', { name: 'light' }).click(); await shot('start')
  await page.getByLabel('Address').fill('http://127.0.0.1:8097/get?from=crane')
  await btn('Send').click(); await page.locator('.code-num').waitFor()
  must((await page.locator('.code-num').innerText()).includes('200'), 'no 200'); await shot('answer')
  await btn('Copy').click(); await page.getByText('Copied').first().waitFor(); console.log('ok copy')
  await page.keyboard.press('Control+f'); await page.keyboard.type('crane'); await shot('find')
  await page.getByLabel('Address').fill('http://127.0.0.1:8097/delay/8000'); await btn('Send').click(); await page.waitForTimeout(800)
  await btn('Cancel').click(); await shot('cancelled')
  await btn('Environments').click(); await btn('Add environment').click()
  await page.getByLabel('Environment name').fill('Prod')
  await page.getByText('Production: ask').click()
  const rows = page.locator('table.kv.env-vars').first()
  await rows.locator('input[type=text], input:not([type])').nth(0).fill('token')
  await rows.locator('input[type=checkbox]').first().check()
  await rows.locator('.val input').first().fill('smoke-test-value')
  await shot('environment'); await btn('Save').click(); await page.waitForTimeout(1000); await shot('environment-saved')
  await pick('Environment', { label: 'Prod' }).catch(async () => console.log('options', await page.getByLabel('Environment', { exact: true }).innerText()))
  if (await page.getByRole('region', { name: 'Environments' }).count()) await page.getByRole('tab', { name: 'Requests' }).click()
  await page.getByLabel('Address').fill('http://127.0.0.1:8097/get?t={{token}}')
  await btn('Send').click(); await page.waitForTimeout(1200)
  const text = await page.locator('main').innerText()
  console.log('secret hidden in answer:', !text.includes('smoke-test-value')); await shot('secret-masked')
  must(!text.includes('smoke-test-value'), 'secret shown')
  await pick('Method', 'DELETE'); await btn('Send').click(); await page.getByRole('alertdialog').or(page.getByRole('dialog')).first().waitFor(); await shot('production-asks'); await btn('Cancel').click()
  await page.getByRole('tab', { name: 'Containers' }).click(); await page.waitForTimeout(1500); await shot('containers')
  await page.getByRole('radio', { name: 'dark' }).click(); await shot('dark')
} catch (e) { console.log('FAILED', e.message); await shot('failed').catch(() => {}); process.exitCode = 1 }
console.log('errors', errors)
await browser.close().catch(() => {})
