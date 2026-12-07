#!/usr/bin/env node
// Screenshots of the window, from the real app on a virtual display.
//   node scripts/shots/order.mjs <out-dir>   (CUERUNNER_OUT names the build folder, default out)
import { _electron as electron } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { underVirtualDisplay } from '../virtual-display.mjs'

await underVirtualDisplay({ screen: '1600x1100x24' })

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'cuerunner-shots-order'))
fs.mkdirSync(outDir, { recursive: true })
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-rd-'))

const app = await electron.launch({
  args: [path.join(path.resolve(root, process.env.CUERUNNER_OUT ?? process.env.RD_OUT ?? 'out'), 'main/index.js'), `--user-data-dir=${userDataDir}`, '--ozone-platform=x11', '--force-device-scale-factor=1'],
  env: { ...process.env }
})
const page = await app.firstWindow()
await page.waitForLoadState('domcontentloaded')
await app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows()[0]
  win.setContentSize(1440, 900)
})
await page.waitForTimeout(600)
page.on('console', message => { if (message.type() === 'error') console.log('  console error:', message.text().slice(0, 300)) })
page.on('pageerror', error => console.log('  page error:', error.message.slice(0, 300)))

const shot = async name => {
  await page.waitForTimeout(450)
  await page.screenshot({ path: path.join(outDir, `${name}.png`) })
  console.log(`  ${name}.png`)
}
const mode = name => page.locator('.rd-modes button', { hasText: name }).click()
const press = name => page.locator('.rd-press', { hasText: name }).first()

await page.locator('.rd-order').waitFor()
await shot('01-new-show')

await page.locator('.rd-mark').click()
await shot('02-file-menu')
await page.locator('.rd-file-menu button[data-action="open-demo"]').click()
await press('House music').waitFor()
await page.waitForTimeout(1200)
await shot('03-build')

await press('Scene change').click()
await shot('04-build-open-press')

await press('House music').click()
await page.waitForTimeout(900)
await shot('05-build-sound')
await page.locator('.rd-tok', { hasText: '%' }).first().click()
await shot('06-build-token')
await page.keyboard.press('Escape')
await page.locator('.rd-cue-body').evaluate(el => { el.scrollTop = el.scrollHeight })
await shot('07-build-cue-foot')
await page.locator('.rd-cue-body').evaluate(el => { el.scrollTop = 0 })

await press('House music out').click()
await shot('08-build-fade')
await page.locator('.rd-tok-add').first().click()
await shot('08-build-add-clause')
await page.keyboard.press('Escape')

await page.locator('.rd-add > button').click()
await shot('09-add-menu')
await page.locator('.rd-add .rd-menu-more').click()
await shot('09-add-menu-more')
await page.keyboard.press('Escape')
await page.locator('.rd-order-head').click()

await page.locator('.rd-lamp').click()
await shot('10-check')
await page.keyboard.press('Escape')

await page.locator('.rd-bar-right .rd-icon-btn').nth(2).click()
await press('Scene change').click()
await shot('11-build-dark')
await page.locator('.rd-bar-right .rd-icon-btn').nth(2).click()

await press('House music').click()
await mode('Show')
await page.waitForTimeout(900)
await shot('12-show-top')
await page.locator('.rd-go').click()
await page.waitForTimeout(1500)
await shot('13-show-playing')
await page.locator('.rd-go').click()
await page.waitForTimeout(1200)
await shot('14-show-second-press')
for (let i = 0; i < 4; i++) { await page.locator('.rd-go').click(); await page.waitForTimeout(700) }
await page.waitForTimeout(1200)
await shot('14-show-mid-act')

await mode('Rehearse')
await page.waitForTimeout(500)
await page.locator('.rd-tabs button', { hasText: 'Cue' }).click()
await shot('15-rehearse')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

await mode('Build')
await page.waitForTimeout(900)
for (const view of ['Script', 'Mics', 'Packs', 'Lights', 'Screens']) {
  await page.locator('.rd-rail > button', { hasText: view }).click()
  await page.waitForTimeout(500)
  await shot(`16-${view.toLowerCase()}`)
}
await page.locator('.rd-rail-foot button').nth(0).click()
await page.waitForTimeout(500)
await shot('17-activity')
await page.locator('.rd-rail-foot button').nth(1).click()
await page.waitForTimeout(500)
await shot('18-settings')

const child = app.process()
await Promise.race([app.close().catch(() => {}), new Promise(resolve => setTimeout(resolve, 4000))])
if (child.exitCode === null && child.signalCode === null) { try { process.kill(child.pid, 'SIGKILL') } catch { /* already gone */ } }
console.log(`Saved to ${outDir}`)
process.exit(0)
