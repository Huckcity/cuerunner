#!/usr/bin/env node
// Screenshots of what every cue has at the foot of its panel (ui/cue/common.tsx): the
// other ways it is fired and how it behaves, each added, changed and taken away for real.
//   CUERUNNER_OUT=/tmp/shots-cue-common node scripts/shots/cue-common.mjs <out-dir>
import os from 'node:os'
import path from 'node:path'
import { start } from '../window-shots-lib.mjs'

const outDir = path.resolve(process.argv[2] ?? path.join(os.tmpdir(), 'cuerunner-shots-cue-common'))
const { app, page, shot, step, dark, press, finish } = await start({ outDir })

const panel = page.locator('.rd-cue')
const lines = panel.locator('.rd-lines .rd-line')
const offer = label => panel.locator('.rd-adder button', { hasText: label })
const word = text => panel.locator('.rd-lines .rd-tok', { hasText: text }).first()
const pop = panel.locator('.rd-tok-pop')
const foot = () => panel.locator('.rd-cue-body').evaluate(el => { el.scrollTop = el.scrollHeight })
const say = async label => console.log(`  ${label}:`, JSON.stringify(await lines.allInnerTexts()))
const live = () => page.locator('.rd-press[data-live="true"]').count()
/** A word's editor must open inside the panel: nothing pushed sideways, nothing off its edge. */
const inside = async label => {
  const off = await panel.locator('.rd-cue-body').evaluate(body => {
    const box = body.querySelector('.rd-tok-pop')?.getBoundingClientRect()
    const host = body.getBoundingClientRect()
    return { sideways: body.scrollLeft, right: box ? Math.round(box.right - host.right) : null, bottom: box ? Math.round(box.bottom - host.bottom) : null }
  })
  if (off.sideways !== 0 || off.right === null || off.right > 0 || off.bottom > 0) console.log(`  ! ${label}: editor not inside the panel`, JSON.stringify(off))
}

/**
 * Hands the window what the show's inputs would: main sends incoming OSC and MIDI on
 * 'show:events' and the timecode on 'timecode:events'. The real port may be held by another
 * copy of the app on this machine, so the message is put on the wire inside this one.
 */
const arrive = (channel, payload) => app.evaluate(({ BrowserWindow }, [name, value]) => {
  BrowserWindow.getAllWindows()[0].webContents.send(name, value)
}, [channel, payload])
const heard = events => arrive('show:events', events.map(event => ({ at: Date.now(), ...event })))

await step('rest', async () => {
  await press('Thunder').click()
  await foot()
  await shot('cc-01-rest')
  console.log('  offers:', JSON.stringify(await panel.locator('.rd-adder').last().locator('button').allInnerTexts()))
})

await step('key', async () => {
  await offer('A key to fire it').click()
  await shot('cc-02-key-catch')
  await inside('cc-02-key-catch')
  // Space is GO: taken here it must be refused, and must not fire anything.
  await page.keyboard.press('Space')
  await page.waitForTimeout(300)
  console.log('  refused:', await pop.locator('.rd-common-say').innerText(), '| running after Space:', await live())
  await shot('cc-03-key-refused')
  await page.keyboard.press('Shift+F7')
  await page.waitForTimeout(200)
  await say('after Shift+F7')
  // Change it by pressing the word and another key.
  await word('Shift+F7').click()
  await page.keyboard.press('F7')
  await say('after F7')
  // Typed instead of pressed, with a key that is not one.
  await offer('A key to fire it').click()
  await pop.locator('input').fill('Shift+Banana')
  await shot('cc-04-key-typed-wrong')
  await pop.locator('input').fill('num5')
  await page.keyboard.press('Enter')
  await say('after typing num5')
})

await step('clock', async () => {
  await offer('A time of day').click()
  await page.keyboard.type('19:3')
  await shot('cc-05-clock-wrong')
  await inside('cc-05-clock-wrong')
  await page.keyboard.type('0')
  await page.keyboard.press('Enter')
  await say('after 19:30')
  await word('every day').click()
  await pop.locator('.rd-common-days button', { hasText: 'Sat' }).click()
  await pop.locator('.rd-common-days button', { hasText: 'Sun' }).click()
  await foot()
  await shot('cc-06-clock-days')
  await inside('cc-06-clock-days')
  await page.keyboard.press('Escape')
  await word('is skipped').click()
  await pop.locator('button', { hasText: 'fires late' }).click()
  await pop.locator('input').fill('10')
  await foot()
  await shot('cc-07-clock-late')
  await inside('cc-07-clock-late')
  await page.keyboard.press('Enter')
  await say('clock')
  // Typed and left by pressing elsewhere, it is kept; typed and Escaped, it is not.
  await word('19:30').click()
  await pop.locator('input').fill('20:00')
  await panel.locator('.rd-cue-head .rd-cue-icon').click()
  await word('20:00').click()
  await pop.locator('input').fill('21:15')
  await page.keyboard.press('Escape')
  await say('after 20:00 kept and 21:15 dropped')
  await word('20:00').click()
  await pop.locator('input').fill('19:30')
  await page.keyboard.press('Enter')
})

await step('heard', async () => {
  await offer('A message from other gear').click()
  await foot()
  await shot('cc-08-listening')
  await inside('cc-08-listening')
  // What arrived before listening began does not count; what arrives now does.
  await heard([{ kind: 'osc', from: '10.0.0.5:8000', address: '/thunder/go', args: [] }])
  await lines.filter({ hasText: '/thunder/go' }).waitFor({ timeout: 4000 })
  await say('after an OSC message arrived')
  await word('/thunder/go').click()
  await foot()
  await shot('cc-08b-osc-address')
  await inside('cc-08b-osc-address')
  await page.keyboard.press('Escape')

  // A note let go is not a firing and is passed over; the note that follows is taken.
  await offer('A message from other gear').click()
  await heard([
    { kind: 'midi', device: 'nanoPAD2', message: { kind: 'noteOff', channel: 10, note: 36, velocity: 0 } },
    { kind: 'midi', device: 'nanoPAD2', message: { kind: 'noteOn', channel: 10, note: 36, velocity: 100 } }
  ])
  await lines.filter({ hasText: 'note 36' }).waitFor({ timeout: 4000 })
  // The same note again is still one way of firing.
  await offer('A message from other gear').click()
  await heard([{ kind: 'midi', device: 'nanoPAD2', message: { kind: 'noteOn', channel: 10, note: 36, velocity: 90 } }])
  await page.waitForTimeout(300)
  console.log('  note 36 lines after hearing it twice:', await lines.filter({ hasText: 'note 36' }).count())

  // A desk's show control command: Go, cue 12, list 2, to device 1, for lighting.
  await offer('A message from other gear').click()
  await heard([{ kind: 'midi', device: 'ETC Ion', message: { kind: 'sysex', data: [0x7f, 0x01, 0x02, 0x01, 0x01, 0x31, 0x32, 0x00, 0x32] } }])
  await lines.filter({ hasText: 'show control command' }).waitFor({ timeout: 4000 })
  await say('after a note and a show control command arrived')
  await foot()
  await shot('cc-08c-heard')
  await lines.filter({ hasText: 'ETC Ion' }).locator('.rd-drop').click()
  await lines.filter({ hasText: 'note 36' }).locator('.rd-drop').click()
  await lines.filter({ hasText: '/thunder/go' }).locator('.rd-drop').click()

  // With a timecode running, the frame it is on can be taken.
  await arrive('timecode:events', { receiver: { source: 'mtc', state: 'stopped', frames: 90250, at: Date.now(), rate: '25', declaredRate: '25', measuredFps: null, rateDetected: false, direction: 0, detail: 'test' }, generators: [] })
  await offer('A message from other gear').click()
  await foot()
  await shot('cc-08d-listening-timecode')
  await inside('cc-08d-listening-timecode')
  await pop.locator('button', { hasText: 'Take the timecode' }).click()
  await say('after taking the timecode')
  await lines.filter({ hasText: 'timecode' }).locator('.rd-drop').click()
})

await step('written', async () => {
  await offer('A message from other gear').click()
  await pop.locator('.rd-common-or button', { hasText: 'MIDI' }).click()
  await lines.filter({ hasText: 'arrives on channel' }).waitFor({ timeout: 4000 })
  await foot()
  await shot('cc-09-midi-what')
  await inside('cc-09-midi-what')
  await pop.locator('button', { hasText: 'a controller' }).click()
  await pop.locator('input').fill('7')
  await page.keyboard.press('Enter')
  await word('choose where from').click()
  await foot()
  await shot('cc-10-midi-from')
  await inside('cc-10-midi-from')
  await page.keyboard.press('Escape')

  await offer('A message from other gear').click()
  await pop.locator('.rd-common-or button', { hasText: 'Show control' }).click()
  await lines.filter({ hasText: 'show control command' }).waitFor({ timeout: 4000 })
  await foot()
  await shot('cc-11-msc-command')
  await inside('cc-11-msc-command')
  await page.keyboard.press('Escape')
  await word('127').click()
  await page.waitForTimeout(150)
  await inside('msc device id')
  await page.keyboard.press('Escape')
  await word('no cue').click()
  await page.keyboard.type('12.5')
  await foot()
  await shot('cc-12-msc-cue')
  await inside('cc-12-msc-cue')
  await page.keyboard.press('Enter')
  // A list can be named and un-named again: emptied, it is kept as nothing.
  await word('no list').click()
  await pop.locator('input').fill('2')
  await panel.locator('.rd-cue-head .rd-cue-icon').click()
  await word('list 2').click()
  await pop.locator('input').fill('')
  await page.keyboard.press('Enter')
  console.log('  list named then emptied:', await lines.filter({ hasText: 'show control command' }).innerText())

  await offer('A message from other gear').click()
  await pop.locator('.rd-common-or button', { hasText: 'Timecode' }).click()
  await page.keyboard.type('01:00:99')
  await foot()
  await shot('cc-13-timecode-wrong')
  await inside('cc-13-timecode-wrong')
  await pop.locator('input').fill('01:00:10:00')
  await page.keyboard.press('Enter')
  await say('written')
})

await step('behaviour', async () => {
  await offer('If it is fired again').click()
  await foot()
  await shot('cc-14-refire')
  await inside('cc-14-refire')
  await pop.locator('button', { hasText: 'starts again' }).click()
  // A wait after the cue is only offered once something waits for it to end.
  console.log('  wait offered before:', await offer('A wait after it').count())
  await panel.locator('.rd-sentence .rd-tok', { hasText: 'wait for GO' }).first().click()
  await panel.locator('.rd-tok-pop button', { hasText: 'when this ends' }).click()
  console.log('  wait offered after:', await offer('A wait after it').count())
  await offer('A wait after it').click()
  await page.keyboard.type('2')
  await foot()
  await shot('cc-15-post-wait')
  await inside('cc-15-post-wait')
  await page.keyboard.press('Enter')
  await say('behaviour')
})

await step('whole', async () => {
  await foot()
  await shot('cc-16-all-light')
  await dark()
  await foot()
  await shot('cc-17-all-dark')
  await word('F7').click()
  await shot('cc-18-key-dark')
  await inside('cc-18-key-dark')
  await page.keyboard.press('Escape')
  await offer('A message from other gear').click()
  await foot()
  await shot('cc-19-listening-dark')
  await inside('cc-19-listening-dark')
  await page.keyboard.press('Escape')
  await dark()
})

await step('remove', async () => {
  const before = await lines.count()
  await lines.filter({ hasText: 'show control command' }).locator('.rd-drop').click()
  await lines.filter({ hasText: 'arrives on channel' }).locator('.rd-drop').click()
  await lines.filter({ hasText: 'timecode' }).locator('.rd-drop').click()
  await lines.filter({ hasText: 'fired again' }).locator('.rd-drop').click()
  await lines.filter({ hasText: 'After it ends' }).locator('.rd-drop').click()
  console.log(`  lines: ${before} then ${await lines.count()}`)
  await say('after removing five')
  await foot()
  await shot('cc-20-after-remove')
})

await step('fires', async () => {
  // The key now fires the cue, from anywhere that is not a field.
  await page.locator('.rd-order').click({ position: { x: 400, y: 4 } }).catch(() => {})
  await press('House music').click()
  console.log('  running before F7:', await live())
  await page.keyboard.press('F7')
  await page.waitForTimeout(500)
  console.log('  running after F7:', await live())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
})

await step('shared', async () => {
  await press('Phone').click()
  await foot()
  await offer('A key to fire it').click()
  await page.keyboard.press('F7')
  await say('a second cue on F7')
  await shot('cc-21-shared-key')
})

await step('child', async () => {
  await press('Scene change').click()
  await panel.locator('.rd-para-name', { hasText: 'Scene change music' }).click()
  await foot()
  console.log('  offers for a cue on a timeline:', JSON.stringify(await panel.locator('.rd-adder').last().locator('button').allInnerTexts()))
  await offer('Starting the next one').click()
  await foot()
  await shot('cc-22-child-alone')
  await inside('cc-22-child-alone')
  await pop.locator('button', { hasText: 'starts the next one too' }).click()
  await say('child')
  await shot('cc-23-child')
})

await step('memo', async () => {
  await page.locator('.rd-section', { hasText: 'Act One' }).first().click()
  console.log('  adders on a memo:', await panel.locator('.rd-adder').count(), '| lines:', await lines.count())
  await shot('cc-24-memo')
})

await finish()
