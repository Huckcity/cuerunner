#!/usr/bin/env node
// The Sound sheet: the transport's meter opens it. Three passes, chosen by the second argument:
//   pair   (default) the demo show on this computer's usual output: the everyday sheet.
//   more   an engine with eight outputs and the test output devices: named outputs, levels.
//   many   an engine with twenty-four outputs: the big meter in two columns.
// `more` and `many` run the engine silent, with no device at all. `pair` plays to whatever
// PULSE_SINK names, and never chooses a device by name, so nothing reaches real speakers.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const pass = process.argv[3] ?? 'pair'
if (pass !== 'pair') {
  process.env.CUERUNNER_AUDIO_BACKEND = 'silent'
  process.env.CUERUNNER_AUDIO_CHANNELS = pass === 'many' ? '24' : '8'
  process.env.CUERUNNER_TEST_OUTPUTS = '1'
}
const { start } = await import('../window-shots-lib.mjs')
const { app, shot, step, dark, mode, click, page, answerOpenDialog, finish } = await start({ outDir: process.argv[2] ?? '/tmp/cuerunner-shots-sound' })

const sheet = page.locator('.rd-sheet')
const word = text => sheet.locator('.rd-tok', { hasText: text }).first()
const pick = text => sheet.locator('.rd-tok-pop button', { hasText: text }).first()
const openSheet = async () => { await click('.rd-so-open'); await sheet.waitFor(); await page.waitForTimeout(700) }
const closeSheet = async () => { await sheet.locator('header .rd-icon-btn').click(); await page.waitForTimeout(200) }
const say = async label => console.log(`  ${label}: ${(await sheet.locator('.rd-so-say').first().innerText()).replace(/\s+/g, ' ')}`)

/** Opens a copy of the demo show with these sound settings, as a show brought from another machine. */
const openShow = async (name, audioSettings) => {
  const demo = JSON.parse(fs.readFileSync(new URL('../../resources/demo/Demo Show.cuerunner', import.meta.url), 'utf8'))
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rd-sound-show-')), `${name}.cuerunner`)
  fs.writeFileSync(file, JSON.stringify({ ...demo, name, audioSettings }))
  await answerOpenDialog(file)
  // The demo has been changed by now: the question about saving it is answered "Don't save".
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }) })
  await page.keyboard.press('Control+o')
  await page.waitForTimeout(3500)
}

if (pass === 'pair') {
  await step('sheet', async () => {
    await openSheet()
    await say('sentence')
    await shot('sound-01')
    await word('usual output').click()
    await shot('sound-02-device')
    await page.keyboard.press('Escape')
    if (await sheet.count() !== 1) throw new Error('Escape on an open word closed the sheet')
  })

  await step('facts', async () => {
    await sheet.locator('.rd-so-facts .rd-tok').nth(0).click()
    await shot('sound-03-rate')
    await page.keyboard.press('Escape')
    await sheet.locator('.rd-so-facts .rd-tok').nth(1).click()
    await shot('sound-04-buffer')
    await pick('Large').click()
    await page.waitForTimeout(1900)
    await say('after Large')
    await shot('sound-05-buffer-large')
    await sheet.locator('.rd-so-facts .rd-tok').nth(1).click()
    await pick('Let CueRunner choose').click()
    await page.waitForTimeout(1900)
    await say('after choose')
  })

  await step('exclusive', async () => {
    await sheet.locator('.rd-so-say .rd-tok-add').click()
    await shot('sound-06-add')
    await pick('Keep other apps off').click()
    await page.waitForTimeout(1900)
    await say('after exclusive')
    await shot('sound-07-exclusive')
    const fix = sheet.locator('.rd-so-warn button', { hasText: "device's own settings" })
    if (await fix.count() > 0) { await fix.click(); console.log('  the engine refused; pressed the fix') }
    else { await word('keeping other apps off').click(); await pick('Share it').click() }
    await page.waitForTimeout(1900)
    await say('after sharing again')
    await shot('sound-08-shared-again')
  })

  await step('meter', async () => {
    await sheet.locator('.rd-so-pop-b').nth(0).click()
    await shot('sound-09-left')
    await sheet.locator('.rd-so-level .rd-switch').click()
    await sheet.locator('.rd-so-level input').fill('-12')
    await shot('sound-10-left-off')
    await sheet.locator('.rd-so-level .rd-switch').click()
    await sheet.locator('.rd-so-level input').dblclick()
    await page.keyboard.press('Escape')
    await sheet.locator('.rd-so-volrow input').fill('-9')
    await shot('sound-11-volume')
    await sheet.locator('.rd-so-normal').click()
  })

  await step('test', async () => {
    await click('.rd-so-test')
    await page.waitForTimeout(1500)
    await shot('sound-12-test')
    await click('.rd-so-test')
  })

  await step('output', async () => {
    await sheet.locator('.rd-so-add', { hasText: 'Another output' }).click()
    await page.waitForTimeout(250)
    await shot('sound-13-new-output')
    await page.keyboard.type('Foldback')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(250)
    await sheet.locator('.rd-so-out .rd-tok').nth(1).click()
    await shot('sound-14-sockets')
    await page.keyboard.press('Escape')
    await sheet.locator('.rd-so-out-level input').fill('-6')
    await word('nothing yet').click()
    await pick('Foldback').click()
    await sheet.locator('.rd-so-body, .rd-sheet-body').first().evaluate(node => { node.scrollTop = node.scrollHeight })
    await shot('sound-15-output')
    await sheet.locator('.rd-so-out .rd-switch').click()
    await shot('sound-16-output-off')
    await sheet.locator('.rd-so-out .rd-icon-btn').click()
    if (await sheet.locator('.rd-so-out').count() !== 0) throw new Error('the output was not removed')
  })

  await step('loudness', async () => {
    await sheet.locator('.rd-so-add', { hasText: 'loudness' }).click()
    await word('LUFS').click()
    await sheet.locator('.rd-tok-pop input').fill('-16')
    await shot('sound-17-loudness')
    await page.keyboard.press('Enter')
  })

  await step('engine', async () => {
    await click('.rd-so-step')
    await page.waitForTimeout(400)
    await shot('sound-18-engine')
    await click('.rd-so-back')
    await closeSheet()
  })

  await step('dark', async () => {
    await dark()
    await openSheet()
    await shot('sound-19-dark')
    await sheet.locator('.rd-so-facts .rd-tok').nth(1).click()
    await shot('sound-20-dark-buffer')
    await page.keyboard.press('Escape')
    await click('.rd-so-step')
    await shot('sound-21-dark-engine')
    await click('.rd-so-back')
    await closeSheet()
    await dark()
  })

  await step('show room', async () => {
    await mode('Show')
    await page.waitForTimeout(700)
    await openSheet()
    await shot('sound-22-show-room')
    await closeSheet()
    await mode('Build')
  })

  // A show made on a Windows machine with a sound interface: it asks for ASIO and a device
  // this computer does not have. The engine refuses, and the sheet says so with the way out.
  await step('a show that asks for ASIO', async () => {
    await openShow('Asks for ASIO', { backend: 'asio', outputDeviceId: 'asio:studio-interface', sampleRate: 96000 })
    await openSheet()
    await page.waitForTimeout(1500)
    await say('sentence')
    await shot('sound-23-refused')
    await word('ASIO').click()
    await shot('sound-24-system')
    await page.keyboard.press('Escape')
    await sheet.locator('.rd-so-warn button', { hasText: "device's own settings" }).click()
    await page.waitForTimeout(1500)
    await shot('sound-25-refused-still')
    await sheet.locator('.rd-so-warn button', { hasText: 'usual output' }).click()
    await page.waitForTimeout(1900)
    await say('after the fix')
    await shot('sound-26-fixed')
    await closeSheet()
  })
} else if (pass === 'more') {
  await step('eight outputs', async () => {
    await openSheet()
    await say('sentence')
    await shot('more-01')
    await sheet.locator('.rd-so-pop-b').nth(4).click()
    await sheet.locator('.rd-so-level input').fill('-8')
    await shot('more-02-output-5')
    await page.keyboard.press('Escape')
    await sheet.locator('.rd-so-pop-b').nth(7).click()
    await sheet.locator('.rd-so-level .rd-switch').click()
    await page.keyboard.press('Escape')
    await shot('more-03-trimmed')
  })

  await step('named outputs', async () => {
    const add = sheet.locator('.rd-so-outs .rd-so-add')
    await add.click(); await page.keyboard.type('Mains'); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    await add.click(); await page.keyboard.type('Foldback'); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    await add.click(); await page.keyboard.type('Headphones'); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    await sheet.locator('.rd-sheet-body').evaluate(node => { node.scrollTop = node.scrollHeight })
    await shot('more-04-three')
    // Foldback moves to 7 and 8.
    const foldback = sheet.locator('.rd-so-out').nth(1)
    await foldback.locator('.rd-tok').nth(1).click()
    await shot('more-05-sockets')
    for (const n of ['3', '4', '7', '8']) await sheet.locator('.rd-so-socks button', { hasText: new RegExp(`^${n}$`) }).click()
    await shot('more-06-sockets-moved')
    await page.keyboard.press('Escape')
    // Headphones go to another device.
    const phones = sheet.locator('.rd-so-out').nth(2)
    await phones.locator('.rd-tok-add').click()
    await shot('more-07-device')
    await pick('Test output A').click()
    await page.waitForTimeout(1500)
    await word('nothing yet').click()
    await pick('Headphones').click()
    await foldback.locator('.rd-so-vol').fill('-4.5')
    await sheet.locator('.rd-sheet-body').evaluate(node => { node.scrollTop = node.scrollHeight })
    await shot('more-08-set')
    await sheet.locator('.rd-sheet-body').evaluate(node => { node.scrollTop = 0 })
    await shot('more-09-top')
  })

  await step('engine', async () => {
    await click('.rd-so-step')
    await page.waitForTimeout(1300)
    await shot('more-10-engine')
    await click('.rd-so-back')
  })

  await step('dark', async () => {
    await closeSheet()
    await dark()
    await openSheet()
    await sheet.locator('.rd-sheet-body').evaluate(node => { node.scrollTop = node.scrollHeight })
    await shot('more-11-dark')
    await sheet.locator('.rd-so-out').nth(0).locator('.rd-tok').nth(1).click()
    await shot('more-12-dark-sockets')
    await page.keyboard.press('Escape')
    await closeSheet()
    await dark()
  })

  // A show made on another machine: one of its outputs names a device this one does not have,
  // and its device asks for ASIO, which this computer cannot give.
  await step('a show from elsewhere', async () => {
    await openShow('From the other theatre', {
      outputDeviceId: 'default',
      outputPatches: [
        { id: 'patch-1', name: 'Mains', deviceId: '', channels: [0, 1], gainDb: 0, muted: false },
        { id: 'patch-2', name: 'Stage left', deviceId: 'usb:gone-interface', channels: [0, 1], gainDb: -3, muted: false },
        { id: 'patch-3', name: 'Stage right', deviceId: 'usb:gone-interface', channels: [2, 3], gainDb: -3, muted: true }
      ],
      auditionPatchId: 'patch-1',
      loudnessTargetLufs: -16
    })
    await openSheet()
    await page.waitForTimeout(2500)
    await shot('more-13-elsewhere')
    await sheet.locator('.rd-sheet-body').evaluate(node => { node.scrollTop = node.scrollHeight })
    await shot('more-14-elsewhere-foot')
    await closeSheet()
    await shot('more-15-transport')
  })
} else {
  await step('twenty-four outputs', async () => {
    await openSheet()
    await say('sentence')
    await shot('many-01')
    await sheet.locator('.rd-so-pop-b').nth(17).click()
    await shot('many-02-output-18')
    await page.keyboard.press('Escape')
    await sheet.locator('.rd-so-outs .rd-so-add').click()
    await page.keyboard.type('Surround'); await page.keyboard.press('Enter'); await page.waitForTimeout(200)
    await sheet.locator('.rd-so-out .rd-tok').nth(1).click()
    await sheet.locator('.rd-sheet-body').evaluate(node => { node.scrollTop = node.scrollHeight })
    await shot('many-03-sockets')
  })
}

await finish()
