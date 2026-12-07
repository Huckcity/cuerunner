#!/usr/bin/env node
// The demo show's script page and its line in the Show view.
import { start } from '../window-shots-lib.mjs'
const { shot, step, rail, mode, page, finish } = await start({ outDir: process.argv[2] ?? '/tmp/cuerunner-shots-demo-script' })
await step('script', async () => {
  await rail('Script')
  await shot('script-demo')
  await rail('Order')
  await mode('Show')
  await page.waitForTimeout(900)
  await page.locator('.rd-go').click(); await page.waitForTimeout(600)
  await page.locator('.rd-go').click(); await page.waitForTimeout(600)
  await page.locator('.rd-go').click(); await page.waitForTimeout(900)
  await shot('show-with-script')
})
await finish()
