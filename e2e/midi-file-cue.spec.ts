// A MIDI file cue, end to end: added from the Add menu, pointed at a file and a port, and
// fired, and what it played read back from the port itself.
//
// The port is the loopback the main process installs when a launch names one
// (`CUERUNNER_TEST_MIDI_LOOPBACK`, src/main/midi/loopback.ts): an output port by that name that
// writes down every message it is sent and when. A runner has no MIDI interface, and a build
// without ALSA's headers has no native MIDI module at all, so this is what lets the lane read
// the bytes, their order and their timing rather than trusting the cue's own account. The
// port is named after this branch, so it cannot be mistaken for one another spec set up.
import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { closeApp, launchApp } from './helpers'
import {
  addCue, addLine, answerOpenDialog, cuePanel, currentPage, expectRunning, go, goToPage, lastRan, line, logAbout,
  logProblems, notice, openActivity, openWord, pause, pauseButton, press, presses, selectPress, sentence,
  setGuardWindow, stop, word, wordEditor
} from './window'

const PORT = 'cuerunner-feat-midi-file-cue'

let app: ElectronApplication
let page: Page
let root: string

/** A variable-length quantity, as a MIDI file writes its delta times. */
function vlq(value: number): number[] {
  const bytes = [value & 0x7f]
  let rest = value >> 7
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80)
    rest >>= 7
  }
  return bytes
}

function chunk(id: string, body: number[]): number[] {
  const length = [(body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff]
  return [...[...id].map(c => c.charCodeAt(0)), ...length, ...body]
}

function track(events: [number, ...number[]][]): number[] {
  const body = events.flatMap(([delta, ...bytes]) => [...vlq(delta), ...bytes])
  return chunk('MTrk', [...body, 0x00, 0xff, 0x2f, 0x00])
}

const named = (text: string): number[] => [0xff, 0x03, text.length, ...[...text].map(c => c.charCodeAt(0))]

/**
 * The fixture: format 1, 480 ticks a quarter. A conductor track at 120 BPM that doubles the
 * tempo on beat three; a keys part on channel 1 whose second note sits across that change; and
 * a bass part on channel 2 that the cue will be told not to send.
 *
 *   keys  60 on at 0 ms, off at 500 ms; 64 on at 1000 ms, off at 1125 ms (half a beat at 240)
 *   bass  48 on at 0 ms, off at 500 ms
 *   end   at tick 1920: 1000 ms for two beats at 120, then 500 ms for two at 240 — 1.5 s
 */
function writeFixture(): string {
  const conductor = track([
    [0, ...named('Conductor')],
    [0, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20],
    [960, 0xff, 0x51, 0x03, 0x03, 0xd0, 0x90],
    [960, 0xff, 0x01, 0x03, 0x65, 0x6e, 0x64]
  ])
  const keys = track([
    [0, ...named('Keys')],
    [0, 0x90, 60, 100],
    [480, 0x80, 60, 0],
    [480, 0x90, 64, 100],
    [240, 0x80, 64, 0]
  ])
  const bass = track([[0, ...named('Bass')], [0, 0x91, 48, 100], [480, 0x81, 48, 0]])
  const header = chunk('MThd', [0, 1, 0, 3, 0x01, 0xe0])
  const file = path.join(root, 'Overture.mid')
  fs.writeFileSync(file, Uint8Array.from([...header, ...conductor, ...keys, ...bass]))
  return file
}

interface Received {
  at: number
  bytes: number[]
}

/** What the loopback port has received, read in main. */
async function received(): Promise<Received[]> {
  return app.evaluate(() => globalThis.__cuerunnerMidiLoopback?.messages() ?? [])
}

/**
 * Adds a MIDI file cue and points it at a file, the way an operator does: the Add menu, then
 * the word that stands where the file's name will be, which opens the file dialog.
 */
async function addMidiFile(filePath: string): Promise<void> {
  if (await currentPage(page) !== 'Order') await goToPage(page, 'Order')
  await answerOpenDialog(app, filePath)
  await addCue(page, 'MIDI file')
  await word(sentence(page), 'a MIDI file to choose').click()
  await expect(sentence(page)).toContainText(`Play ${path.basename(filePath)} on `)
}

/** Sends the selected cue to the loopback port, from the list its port word opens. */
async function sendToLoopback(): Promise<void> {
  const ports = await openWord(word(sentence(page), 'a MIDI port to choose'))
  await ports.getByRole('button', { name: PORT, exact: true }).click()
  await expect(sentence(page)).toContainText(` on ${PORT}, once.`)
}

/** The bytes the port has been sent, in order. */
async function sent(): Promise<number[][]> {
  return (await received()).map(message => message.bytes)
}

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-feat-midi-file-cue-'))
  ;({ app, page } = await launchApp({ env: { CUERUNNER_TEST_MIDI_LOOPBACK: PORT } }))
  // The repeat guard off. Its window swallows a GO that comes within 300 ms of the one before,
  // which is its job, and on a fast runner one case's GO lands that close to the last case's,
  // so the second GO was the guard working, not the cue failing (it failed that way on macOS,
  // and fails that way here with the window set to 2000 ms). What these cases are about is the
  // file on the wire; the guard has its own spec (trigger-guard.spec.ts).
  await setGuardWindow(page, 0)
})

test.afterAll(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

test('a MIDI file cue reads its file back, and plays it to its port by itself', async () => {
  await addMidiFile(writeFixture())

  // The file is read back as main parsed it: the tempo map's real length, and each track by
  // name. A MIDI file gives no other way to know it is the one that was meant.
  const facts = line(page, /^A format/)
  await expect(facts).toHaveText('A format 1 file of 3 tracks at 120 BPM with 2 tempo changes, 1.5s long, on channels 1 and 2.')
  const tracks = await openWord(word(facts, '3 tracks'))
  await expect(tracks.locator('.rd-sends-tracks > span b')).toHaveText(['Conductor', 'Keys', 'Bass'])
  await page.keyboard.press('Escape')
  await expect(tracks).toHaveCount(0)
  // An unnamed cue takes its file's name, and the running order says how long it runs.
  const row = press(page, 'Overture')
  await expect(row).toHaveCount(1)
  await expect(row.locator('.rd-thing-time')).toHaveText('1.5s')

  await sendToLoopback()

  // The two things this cue does that the file does not: the bass part is left out, and the
  // keys go up a tone. The channels the file uses are marked where one is chosen.
  await addLine(page, 'Move or mute a channel')
  await expect(wordEditor(page).locator('button[data-mark="true"]')).toHaveText(['1', '2'])
  await wordEditor(page).getByRole('button', { name: '2', exact: true }).click()
  await wordEditor(page).getByRole('button', { name: 'Not sent at all' }).click()
  await expect(line(page, /The file’s channel 2/)).toHaveText('The file’s channel 2 is not sent.')
  await addLine(page, 'Another key')
  await wordEditor(page).locator('input').fill('2')
  await page.keyboard.press('Enter')
  await expect(line(page, /Every note moves/)).toHaveText('Every note moves up 2 semitones, and the drums on channel 10 stay where they are.')

  await app.evaluate(() => globalThis.__cuerunnerMidiLoopback?.clear())
  await selectPress(row)
  await go(page)
  await expectRunning(row)

  // Every message, in order, transposed, and nothing on channel 2; then, at the file's end,
  // the pedal lifted on the channel it played on.
  await expect.poll(sent, { timeout: 10_000 }).toEqual([
    [0x90, 62, 100],
    [0x80, 62, 0],
    [0x90, 66, 100],
    [0x80, 66, 0],
    [0xb0, 64, 0]
  ])

  // At the file's own times, tempo change and all, measured at the port.
  const messages = await received()
  const offsets = messages.map(message => message.at - messages[0].at)
  const expected = [0, 500, 1000, 1125, 1500]
  offsets.forEach((offset, i) => {
    expect(Math.abs(offset - expected[i]), `message ${i} at ${offset.toFixed(1)} ms, written for ${expected[i]} ms`)
      .toBeLessThan(40)
  })

  // And the cue completes by itself (nobody pressed Stop) with a clean last run.
  await expectRunning(row, false)
  await selectPress(row)
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'false')
  await expect(lastRan(page)).toContainText(/Last played at [\d:]+, and took 1\.\ds\./)
  await openActivity(page)
  await expect(logAbout(page, '1 Overture').filter({ hasText: 'completed in' })).toHaveCount(1)
})

test('a file that is not MIDI says so under the cue, and GO says it played nothing', async () => {
  const notMidi = path.join(root, 'setlist.mid')
  fs.writeFileSync(notMidi, 'a set list, saved with the wrong name')
  await addMidiFile(notMidi)
  // It is chosen all the same, and the cue says why it will not play.
  await expect(line(page, /This file cannot be played/))
    .toHaveText('This file cannot be played: setlist.mid: this is not a MIDI file: it does not begin with a MIDI header')
  await expect(line(page, /^A format/)).toHaveCount(0)

  await app.evaluate(() => globalThis.__cuerunnerMidiLoopback?.clear())
  const row = press(page, 'setlist')
  await selectPress(row)
  await go(page)
  await expect(row).toHaveAttribute('data-failed', 'true')
  await openActivity(page)
  await expect(logProblems(page).filter({ hasText: 'setlist.mid: this is not a MIDI file' })).toHaveCount(1)
  expect(await received()).toEqual([])
})

/** Two long notes, two beats each: whatever moment a hold and a stop land on, one is down. */
function writeDrone(name: string): string {
  const file = path.join(root, name)
  const header = chunk('MThd', [0, 0, 0, 1, 0x01, 0xe0])
  fs.writeFileSync(file, Uint8Array.from([
    ...header,
    ...track([[0, 0x90, 60, 100], [960, 0x80, 60, 0], [0, 0x90, 67, 100], [960, 0x80, 67, 0]])
  ]))
  return file
}

/**
 * Nothing more reaches the port for a second and a half. The length of the silence is the
 * thing held here: the file's next note was a second away at most, so a file that was still
 * playing would have sent it by now.
 */
async function staysSilent(): Promise<void> {
  const settled = (await received()).length
  await page.waitForTimeout(1500)
  expect(await received()).toHaveLength(settled)
}

test('a held file goes silent, and Stop lets go of every note the cue struck', async () => {
  await addMidiFile(writeDrone('Drone.mid'))
  await expect(line(page, /^A format/)).toContainText('2.0s long')
  await sendToLoopback()

  await app.evaluate(() => globalThis.__cuerunnerMidiLoopback?.clear())
  const row = press(page, 'Drone')
  await selectPress(row)
  await go(page)
  await expectRunning(row)
  await expect.poll(sent).toEqual([[0x90, 60, 100]])

  // Held from the cue itself, which says it is playing: the note is released, and nothing
  // more is sent while it is held. GO moved the selection on, so the cue is picked up again.
  await selectPress(row)
  const hold = line(page, /^It is (playing|held)/)
  await expect(hold).toContainText('It is playing.')
  await hold.getByRole('button', { name: 'Pause it' }).click()
  await expect(hold).toContainText('It is held.')
  await expect.poll(sent).toEqual([[0x90, 60, 100], [0x80, 60, 0]])
  await staysSilent()
  expect(await sent()).toHaveLength(2)
  // Held is not stopped: the press is still live.
  await expectRunning(row)

  // Resumed, it plays on from where it was held (the note it had struck is not struck again)
  // to the second note, past the place it was held.
  await hold.getByRole('button', { name: 'Resume it' }).click()
  await expect.poll(sent, { timeout: 5000 }).toContainEqual([0x90, 67, 100])
  expect((await sent()).filter(bytes => bytes[0] === 0x90 && bytes[1] === 60)).toHaveLength(1)

  // Stop: the note this cue struck is released and the pedal lifted on its channel.
  await stop(page)
  await expect.poll(async () => (await sent()).slice(-2)).toEqual([[0x80, 67, 0], [0xb0, 64, 0]])
  await staysSilent()
  await expectRunning(row, false)
  await expect(hold).toHaveCount(0)
})

test('a MIDI file dropped on the running order becomes a MIDI file cue rather than a refusal', async () => {
  if (await currentPage(page) !== 'Order') await goToPage(page, 'Order')
  const before = await presses(page).count()
  await page.evaluate(() => {
    const order = document.querySelector('.rd-order')
    if (order === null) throw new Error('no running order on screen')
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array([0x4d, 0x54, 0x68, 0x64])], 'Click.mid', { type: 'audio/midi' }))
    data.items.add(new File(['minutes of the production meeting'], 'Minutes.docx'))
    order.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  // One cue for the MIDI file, which the panel is now on, and none for the other.
  await expect(presses(page)).toHaveCount(before + 1)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'midiFile')
  // What the notice turns away is the file that is neither sound nor MIDI, by name.
  await expect(notice(page, 'failure')).toContainText('Minutes.docx')
  await expect(notice(page, 'failure')).not.toContainText('Click.mid')
})

test('the show’s Pause holds a playing file silent in main, and Resume plays it on from there', async () => {
  // The drone's bytes under a name of its own, so its row is told from the drone's.
  await addMidiFile(writeDrone('Hold.mid'))
  await expect(line(page, /^A format/)).toContainText('2.0s long')
  await sendToLoopback()

  await app.evaluate(() => globalThis.__cuerunnerMidiLoopback?.clear())
  const row = press(page, 'Hold')
  await selectPress(row)
  await go(page)
  await expectRunning(row)
  await expect.poll(sent).toEqual([[0x90, 60, 100]])

  // The whole show held: the file is held where it plays, its note released, and nothing more
  // goes out for longer than the file had left to its next note.
  await pause(page)
  await expect(pauseButton(page)).toHaveAttribute('data-held', 'true')
  await expect.poll(sent).toEqual([[0x90, 60, 100], [0x80, 60, 0]])
  await staysSilent()
  // The cue says it is held, and that it is the show's hold: its own Resume is not offered.
  await selectPress(row)
  await expect(line(page, /^It is held/).getByRole('button', { name: 'Resume it' })).toBeDisabled()

  // Let go: it plays on from where it was held, to its second note and its end, and completes.
  await pause(page)
  await expect.poll(sent, { timeout: 5000 })
    .toEqual([[0x90, 60, 100], [0x80, 60, 0], [0x90, 67, 100], [0x80, 67, 0], [0xb0, 64, 0]])
  await expectRunning(row, false)
})
