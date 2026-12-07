// Shared by the window's screenshot scripts: the real app on a virtual display, the demo
// show open, and helpers to move about. A script imports `start` and calls it once.
//   CUERUNNER_OUT=<dir>  the electron-vite build to run (default: out). Lets several builds be
//                 shot at once: `npx electron-vite build --outDir /tmp/shots-x` then CUERUNNER_OUT=/tmp/shots-x.
import { _electron as electron } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { underVirtualDisplay } from './virtual-display.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * `expandAdders`: a cue with more than two things it could also do keeps them behind one quiet
 * line ("More it can do"). The page scripts press those things by name, so by default the line
 * is opened for them whenever it appears. Pass false to see the panel as it rests.
 */
export async function start({ outDir, demo = true, size = [1440, 900], expandAdders = true }) {
  await underVirtualDisplay({ screen: '1600x1100x24' })
  fs.mkdirSync(outDir, { recursive: true })
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-shots-'))
  const build = path.resolve(process.env.CUERUNNER_OUT ?? process.env.RD_OUT ?? path.join(root, 'out'))
  const app = await electron.launch({
    args: [path.join(build, 'main/index.js'), `--user-data-dir=${userDataDir}`, '--ozone-platform=x11', '--force-device-scale-factor=1'],
    env: { ...process.env }
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await app.evaluate(({ BrowserWindow }, [width, height]) => { BrowserWindow.getAllWindows()[0].setContentSize(width, height) }, size)
  await page.waitForTimeout(600)
  if (expandAdders) {
    await page.evaluate(() => {
      const open = () => document.querySelectorAll('.rd-adder-open').forEach(button => button.click())
      new MutationObserver(open).observe(document.body, { childList: true, subtree: true })
      open()
    })
  }
  page.on('console', message => { if (message.type() === 'error') console.log('  console error:', message.text().slice(0, 300)) })
  page.on('pageerror', error => console.log('  page error:', error.message.slice(0, 300)))

  const shot = async name => {
    await page.waitForTimeout(450)
    await page.screenshot({ path: path.join(outDir, `${name}.png`) })
    console.log(`  ${name}.png`)
  }
  /** Runs a group of steps; a failure is reported and shot, and the next group still runs. */
  const step = async (name, run) => {
    try { await run() } catch (error) {
      console.log(`  ! ${name}: ${String(error.message ?? error).split('\n')[0].slice(0, 240)}`)
      await shot(`${name}-FAILED`).catch(() => {})
      await page.keyboard.press('Escape').catch(() => {})
    }
  }
  /** Goes to a page by its rail label: Order, Script, Mics, Packs, Lights, Screens. */
  const rail = async view => { await page.locator('.rd-rail > button', { hasText: view }).click(); await page.waitForTimeout(300) }
  const activity = () => page.locator('.rd-rail-foot button').nth(0).click()
  const settings = () => page.locator('.rd-rail-foot button').nth(1).click()
  /** Toggles the Build room between light and dark. */
  const dark = () => page.locator('.rd-bar-right .rd-icon-btn').nth(2).click()
  const mode = name => page.locator('.rd-modes button', { hasText: name }).click()
  const click = (selector, options) => page.locator(selector, options).first().click({ timeout: 4000 })
  const press = name => page.locator('.rd-press', { hasText: name }).first()
  /** Makes the next native "open file" dialog answer with this path. */
  const answerOpenDialog = file => app.evaluate(({ dialog }, chosen) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [chosen] }) }, file)
  // A script that changed the show leaves a window asking about unsaved changes, which never
  // closes by itself: give it a few seconds, then stop this script's own Electron by its PID.
  const finish = async () => {
    const child = app.process()
    await Promise.race([app.close().catch(() => {}), new Promise(resolve => setTimeout(resolve, 4000))])
    if (child.exitCode === null && child.signalCode === null) { try { process.kill(child.pid, 'SIGKILL') } catch { /* already gone */ } }
    console.log(`Saved to ${outDir}`)
    process.exit(0)
  }

  await page.locator('.rd-order').waitFor()
  if (demo) {
    await page.locator('.rd-mark').click()
    await page.locator('.rd-file-menu button[data-action="open-demo"]').click()
    await press('House music').waitFor()
    await page.waitForTimeout(900)
  }
  return { app, page, userDataDir, shot, step, rail, activity, settings, dark, mode, click, press, answerOpenDialog, finish }
}
