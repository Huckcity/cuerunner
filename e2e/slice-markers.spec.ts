// Slices live on the waveform: every cut a line with a grip, every slice between them wearing
// how it plays, and every edit made there one undo: a cut added, moved onto a note, taken out;
// a slice held in a loop or skipped. While the cue plays the slice the music is in is lit and
// counts its passes, and the playhead's jumps back and over are drawn.
//
// The files are written here: a tone for the playing, four short bursts for the snapping (the
// onsets spec's file), and a QLab workspace cut at twelve markers for a show that arrives with
// its slices already made.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp, unreadableText } from './helpers'
import {
  answerOpenDialog, chooseSlice, closeSheet, cuePanel, cuts, cutTimes, dragMouse, expectRunning, fileMenu, go,
  openFromRecent, openWord, press, pressWaveform, redo, saveShow, selectPress, sentence, sheet, slicePlays, slices,
  undo, waitUntilRunning, waveAct, waveform, wavePoint, waveSaid, waveTime, waveZoom, word, wordEditor
} from './window'
import { audioCue, cueBase, writeSineWav } from './audioIo'
import { alias, audioSlice, qlabCue, qlabWorkspace, Real } from '../src/main/import/archiveFixture'

let app: ElectronApplication | undefined
let page: Page
let root: string

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-slice-markers-'))
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

/** Four 60 ms bursts at 0.5, 1.0, 1.5 and 2.0 s in three seconds of silence: four onsets to snap to. */
function writeBursts(filePath: string): void {
  const sampleRate = 48000
  const frames = sampleRate * 3
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  const bursts = [0.5, 1.0, 1.5, 2.0].map(at => Math.round(at * sampleRate))
  for (let frame = 0; frame < frames; frame++) {
    const inBurst = bursts.some(at => frame >= at && frame < at + sampleRate * 0.06)
    buffer.writeInt16LE(inBurst ? Math.round(Math.sin(frame / 12) * 12000) : 0, 44 + frame * 2)
  }
  fs.writeFileSync(filePath, buffer)
}

/** Writes a show around these cues and opens it the way an operator would, from Recent. */
async function openShow(name: string, cues: unknown[]): Promise<void> {
  const showPath = path.join(root, `${name}.cuerunner`)
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1, id: `w-${name}`, name, createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' }, midiSettings: { outputPortName: '' }, cues
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)
}

/** The grip of one cut, by its place in the file, counted from 0. */
const grip = (index: number): Locator => cuePanel(page).locator(`.rd-sw-grip[data-cut="${index}"]`)

/** The middle of a cut's grip, where a hand takes hold of it. */
async function gripPoint(index: number): Promise<{ x: number; y: number }> {
  const box = (await grip(index).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** How far a time is from where it was meant to be, ms. */
const off = (ms: number, meant: number): number => Math.abs(ms - meant)

test('a QLab track cut at twelve places arrives on the waveform with every held and skipped slice in place', async () => {
  test.setTimeout(90_000)
  const show = path.join(root, 'Sliced Track')
  fs.mkdirSync(path.join(show, 'audio'), { recursive: true })
  writeSineWav(path.join(show, 'audio', 'track.wav'), { seconds: 13 })
  // Thirteen one-second slices. QLab archives a slice by where it ends; the tail is lastSlice.
  //   once · twice · held · skipped · once · once · 4 times · held · skipped · once · 3 times · skipped · once
  const pieces: Array<[number, boolean]> = [
    [1, false], [2, false], [1, true], [0, false], [1, false], [1, false], [4, false],
    [1, true], [0, false], [1, false], [3, false], [0, false]
  ]
  const workspace = qlabWorkspace({
    name: 'Sliced Track',
    lists: [{
      name: 'Main Cue List',
      cues: [qlabCue('AudioCue', {
        uniqueID: 'ST1', number: '1', name: 'Rehearsal track', fileTarget: alias('audio/track.wav'),
        startTime: new Real(0), endTime: new Real(13), playCount: 1, infiniteLoop: false,
        slices: pieces.map(([count, vamp], i) => audioSlice(i + 1, count, vamp)),
        lastSlice: { $class: 'AudioSlice', time: new Real(0), playCount: 1, infiniteLoop: false }
      })]
    }]
  })
  const workspaceFile = path.join(show, 'Sliced Track.qlab5')
  fs.writeFileSync(workspaceFile, workspace)

  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
  await answerOpenDialog(app!, workspaceFile)
  await fileMenu(page, 'import-qlab')
  await sheet(page, 'Bring in a QLab show').getByRole('button', { name: 'Choose a QLab file' }).click()
  await closeSheet(sheet(page, 'Sliced Track'))

  await selectPress(press(page, 'Rehearsal track'))
  await expect(waveTime(page)).toHaveText('0:13.0')

  // Twelve cuts with twelve grips, and thirteen slices each wearing what it plays: nothing to
  // open, nothing to press.
  await expect(cuts(page)).toHaveCount(12)
  await expect(cuePanel(page).locator('.rd-sw-cut')).toHaveCount(12)
  await expect(slices(page)).toHaveCount(13)
  expect(await slicePlays(page)).toEqual(['once', 'twice', 'held', 'skipped', 'once', 'once', '4 times', 'held', 'skipped', 'once', '3 times', 'skipped', 'once'])
  await expect(cuePanel(page).locator('.rd-sw-chip[data-kind="held"]')).toHaveCount(2)
  await expect(cuePanel(page).locator('.rd-sw-chip[data-kind="skipped"]')).toHaveCount(3)
  // The file under a held slice is tinted and under a skipped one is struck out.
  await expect(cuePanel(page).locator('.rd-sw-tint[data-kind="held"]')).toHaveCount(2)
  await expect(cuePanel(page).locator('.rd-sw-tint[data-kind="skipped"]')).toHaveCount(3)
  expect(await cutTimes(page)).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000])
  // Whatever a chip has room to say reads on the drawing behind it, a held slice's amber and
  // a skipped one's struck grey included.
  const unreadable = await unreadableText(page)
  expect(unreadable, unreadable.join('\n')).toEqual([])
  // Every slice is named for a screen reader, how it plays in words.
  await expect(slices(page).nth(2)).toHaveAttribute('aria-label', 'Slice 3 of 13, from 0:02.00 to 0:03.00: held')

  // Looking closer, the cuts that are in view are still there, and the chips have room for their words.
  await waveZoom(page, 'in').click()
  await waveZoom(page, 'in').click()
  await expect(waveform(page)).toHaveAttribute('data-zoom', '4')
  expect(await cuts(page).count()).toBeGreaterThanOrEqual(3)
  expect(await cuts(page).count()).toBeLessThan(12)
  await expect(slices(page).filter({ hasText: /^(once|twice|held|skipped|\d times)$/ }).first()).toBeVisible()
  await waveZoom(page, 'out').click()
  await waveZoom(page, 'out').click()
  await expect(cuts(page)).toHaveCount(12)

  // The sentence counts them, and its list points at the waveform rather than changing them itself.
  await expect(sentence(page)).toContainText(/Play track\.wav at 100%, in 13.slices\./)
  const list = await openWord(word(sentence(page), /^13.slices$/))
  await expect(list.getByRole('button', { name: /^\d+ from / })).toHaveCount(13)
  await expect(list.getByRole('button', { name: /^3 from / })).toHaveText('3 from 0:02.00 loops until released')
  await expect(list.getByRole('button', { name: /^4 from / })).toHaveText('4 from 0:03.00 is skipped')
  await expect(list.getByRole('button', { name: /^7 from / })).toHaveText('7 from 0:06.00 plays 4 times')
  // The slice that begins at the seventh cut, found: its cut is chosen on the waveform and has the keys.
  await list.getByRole('button', { name: /^8 from / }).click()
  await expect(grip(6)).toHaveAttribute('data-selected', 'true')
  await expect(grip(6)).toBeFocused()
  await expect(cuePanel(page).locator('.rd-sw-cut[data-cut="6"]')).toHaveAttribute('data-selected', 'true')
  // And the first slice, which begins at no cut, brings the keyboard to the drawing itself.
  await openWord(word(sentence(page), /^13.slices$/))
  await wordEditor(page).getByRole('button', { name: /^1 from the start/ }).click()
  await expect(waveform(page)).toBeFocused()
})

test('cuts are added, moved onto a note and taken out, and their slices counted, on the waveform: each one undo', async () => {
  test.setTimeout(120_000)
  const media = path.join(root, 'bursts.wav')
  writeBursts(media)
  await openShow('Bursts', [audioCue('a1', '1', 'Four hits', media)])
  await selectPress(press(page, 'Four hits'))
  await expect(waveTime(page)).toHaveText('0:03.0')
  await expect(waveform(page)).toHaveAttribute('data-onsets', '4')
  // No slices: no row of chips, nothing drawn over the file.
  await expect(cuts(page)).toHaveCount(0)
  await expect(slices(page)).toHaveCount(0)
  await expect(cuePanel(page).locator('.rd-sw-row')).toHaveCount(0)

  // ── Add: the cursor on a note, then M.
  await pressWaveform(page, 0.32)
  await expect(waveTime(page)).toHaveText('0:01.0 of 0:03.0')
  await page.keyboard.press('m')
  await expect(cuts(page)).toHaveCount(1)
  expect(await slicePlays(page)).toEqual(['once', 'once'])
  expect(off((await cutTimes(page))[0], 1000)).toBeLessThanOrEqual(16)
  await expect(cuts(page).first()).toBeFocused()
  await undo(page)
  await expect(cuts(page)).toHaveCount(0)
  await redo(page)
  await expect(cuts(page)).toHaveCount(1)

  // ── Add: a double-click lands on the note too.
  const near500 = await wavePoint(page, 0.17)
  await page.mouse.dblclick(near500.x, near500.y)
  await expect(cuts(page)).toHaveCount(2)
  let times = await cutTimes(page)
  expect(off(times[0], 500)).toBeLessThanOrEqual(16)

  // ── Add: "Cut here", under the drawing, at the cursor.
  await pressWaveform(page, 0.66)
  await waveAct(page, 'cut').click()
  await expect(cuts(page)).toHaveCount(3)
  times = await cutTimes(page)
  expect(off(times[2], 2000)).toBeLessThanOrEqual(16)
  // With a cut where the cursor is there is nothing left to cut there.
  await expect(waveAct(page, 'cut')).toHaveCount(0)

  // ── Move: the 1 s cut taken to near 1.5 s lands on the burst there.
  await dragMouse(page, await gripPoint(1), await wavePoint(page, 0.485, 'row'))
  await expect.poll(async () => off((await cutTimes(page))[1], 1500)).toBeLessThanOrEqual(16)
  // One hold, one undo: back where it was picked up, not one pointer move back.
  await undo(page)
  await expect.poll(async () => off((await cutTimes(page))[1], 1000)).toBeLessThanOrEqual(16)
  await redo(page)
  await expect.poll(async () => off((await cutTimes(page))[1], 1500)).toBeLessThanOrEqual(16)

  // ── Move with Shift: the free hand. 1.37 s would otherwise pull onto the 1.5 s burst.
  const held = await gripPoint(1)
  await dragMouse(page, held, await wavePoint(page, 1370 / 3000, 'row'), { shift: true })
  times = await cutTimes(page)
  expect(off(times[1], 1370)).toBeLessThanOrEqual(12)
  expect(off(times[1], 1500)).toBeGreaterThan(80)
  await undo(page)
  await expect.poll(async () => off((await cutTimes(page))[1], 1500)).toBeLessThanOrEqual(16)

  // ── Cuts cannot cross: moved past its neighbour, a cut stops against it.
  await dragMouse(page, held, await wavePoint(page, 0.9, 'row'))
  times = await cutTimes(page)
  expect(times[1]).toBeLessThan(times[2])
  expect(times[1]).toBeGreaterThan(1900)
  await undo(page)
  await expect.poll(async () => off((await cutTimes(page))[1], 1500)).toBeLessThanOrEqual(16)

  // ── Nudge from the keyboard: ten milliseconds a press, a hundred with Shift, each press an edit.
  const before = (await cutTimes(page))[1]
  await grip(1).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await cutTimes(page))[1]).toBe(before + 20)
  await page.keyboard.press('Shift+ArrowLeft')
  await expect.poll(async () => (await cutTimes(page))[1]).toBe(before - 80)
  await undo(page)
  await expect.poll(async () => (await cutTimes(page))[1]).toBe(before + 20)
  await undo(page)
  await undo(page)
  await expect.poll(async () => (await cutTimes(page))[1]).toBe(before)

  // ── The keyboard walks the row in file order: a slice, the cut that ends it, the next slice.
  await slices(page).first().focus()
  await page.keyboard.press('Tab')
  await expect(grip(0)).toBeFocused()
  await expect(grip(0)).toHaveAttribute('aria-valuetext', /^0:00\.5\d, then once$/)
  await page.keyboard.press('Tab')
  await expect(slices(page).nth(1)).toBeFocused()

  // ── Held in a loop: the slice between 0.5 s and 1.5 s, chosen from what its chip opens.
  expect(await slicePlays(page)).toEqual(['once', 'once', 'once', 'once'])
  await slices(page).nth(1).click()
  const choices = cuePanel(page).getByRole('group', { name: 'How this slice plays' })
  await expect(choices).toBeVisible()
  await expect(choices.locator('button[data-on="true"]')).toHaveText('once')
  expect(await unreadableText(page)).toEqual([])
  await choices.getByRole('button', { name: /held in a loop/ }).click()
  await expect(choices).toHaveCount(0)
  expect(await slicePlays(page)).toEqual(['once', 'held', 'once', 'once'])
  await expect(slices(page).nth(1)).toHaveAttribute('data-kind', 'held')
  await undo(page)
  await expect.poll(() => slicePlays(page)).toEqual(['once', 'once', 'once', 'once'])
  await redo(page)
  await expect.poll(() => slicePlays(page)).toEqual(['once', 'held', 'once', 'once'])

  // ── Skipped: chosen the same way, and struck out on the drawing.
  await chooseSlice(page, 2, 'skipped')
  expect(await slicePlays(page)).toEqual(['once', 'held', 'skipped', 'once'])
  await expect(cuePanel(page).locator('.rd-sw-tint[data-kind="skipped"]')).toHaveCount(1)
  await undo(page)
  await expect.poll(() => slicePlays(page)).toEqual(['once', 'held', 'once', 'once'])

  // ── A count from the keys: Up on a focused slice is one pass more, a digit is that many, 0 skips it.
  await slices(page).nth(3).focus()
  await page.keyboard.press('ArrowUp')
  await expect.poll(() => slicePlays(page)).toEqual(['once', 'held', 'once', 'twice'])
  await page.keyboard.press('0')
  await expect.poll(() => slicePlays(page)).toEqual(['once', 'held', 'once', 'skipped'])
  await undo(page)
  await undo(page)
  await expect.poll(() => slicePlays(page)).toEqual(['once', 'held', 'once', 'once'])

  // ── Delete: the cut between "once" and "held" goes, the slices join, and it is said which way the one plays.
  await grip(0).focus()
  await page.keyboard.press('Delete')
  await expect(cuts(page)).toHaveCount(2)
  expect(await slicePlays(page)).toEqual(['once', 'once', 'once'])
  await expect(waveSaid(page)).toHaveText('The two slices are one again. Like the first of them, it plays once.')
  await undo(page)
  await expect(cuts(page)).toHaveCount(3)
  expect(await slicePlays(page)).toEqual(['once', 'held', 'once', 'once'])
  // The sentence was about the removal, and the undo took the removal back.
  await expect(waveSaid(page)).toHaveText('')

  // ── Taken out by its cross: a cut that is chosen wears one.
  const last = await gripPoint(2)
  await page.mouse.click(last.x, last.y)
  await expect(grip(2)).toHaveAttribute('data-selected', 'true')
  await cuePanel(page).getByRole('button', { name: 'Take cut 3 out' }).click()
  await expect(cuts(page)).toHaveCount(2)
  await expect(waveSaid(page)).toHaveText('The two slices are one again, and it plays once.')
  await undo(page)
  await expect(cuts(page)).toHaveCount(3)

  // The show is the slices as the waveform left them, written into the cue when it is saved.
  await saveShow(page)
  const written = JSON.parse(fs.readFileSync(path.join(root, 'Bursts.cuerunner'), 'utf-8')) as {
    cues: Array<{ slices?: { markers: number[]; playCounts: number[] } }>
  }
  const kept = written.cues[0].slices!
  expect(kept.playCounts).toEqual([1, -1, 1, 1])
  expect(kept.markers.map(ms => Math.round(ms / 100) * 100)).toEqual([500, 1500, 2000])
})

test('a playing cue lights its slices in order, counts a held slice\'s passes, and the release moves it on past a skipped one', async () => {
  test.setTimeout(120_000)
  const song = path.join(root, 'song.wav')
  writeSineWav(song, { seconds: 4, levelDb: -12 })
  // 0–0.8 once · 0.8–1.6 twice · 1.6–2.4 held · 2.4–3.2 skipped · 3.2–4 once
  await openShow('Playing', [
    audioCue('a1', '1', 'Groove', song, {
      duration: 4000,
      slices: { markers: [800, 1600, 2400, 3200], playCounts: [1, 2, -1, 0, 1] }
    }),
    { ...cueBase('d1', '2', 'Out'), type: 'devamp', targetCueId: 'a1' }
  ])
  const groove = press(page, 'Groove')
  await selectPress(groove)
  expect(await slicePlays(page)).toEqual(['once', 'twice', 'held', 'skipped', 'once'])

  // A watcher in the page writes down every slice and pass the waveform shows, and every jump it draws.
  await page.evaluate(() => {
    const w = window as unknown as { __places: string[]; __jumps: number }
    w.__places = []
    w.__jumps = 0
    setInterval(() => {
      const layer = document.querySelector('.rd-sw-slices')
      const piece = layer?.getAttribute('data-playing-piece')
      const pass = layer?.getAttribute('data-pass')
      if (document.querySelector('.rd-sw-jump')) w.__jumps++
      if (piece === null || piece === undefined) return
      const entry = `${piece}:${pass}`
      if (w.__places[w.__places.length - 1] !== entry) w.__places.push(entry)
    }, 10)
  })
  const places = () => page.evaluate(() => (window as unknown as { __places: string[] }).__places)

  await go(page, 'key')
  await waitUntilRunning(groove)
  // GO moved the selection on; the waveform is the cue's, so the cue is selected again.
  await selectPress(groove)
  await expect.poll(places, { timeout: 6000 }).toContain('2:3')
  const seen = await places()
  // In order: the twice-played slice's second pass, then the held one pass after pass.
  expect(seen.indexOf('1:2'), seen.join(' ')).toBeGreaterThanOrEqual(0)
  expect(seen.indexOf('1:2')).toBeLessThan(seen.indexOf('2:1'))
  expect(seen.indexOf('2:1')).toBeLessThan(seen.indexOf('2:2'))
  // The lit slice is the held one, and it says its pass and names the release that will let it go.
  await expect(cuePanel(page).locator('.rd-sw-chip[data-playing="true"]')).toHaveAttribute('data-kind', 'held')
  await expect(cuePanel(page).locator('.rd-sw-turning')).toHaveText(/^Pass \d+\. Out lets it go$/)
  // The lit slice and what it says of itself read on what is behind them.
  expect(await unreadableText(page)).toEqual([])
  // The playhead was seen jumping back as the loop went round.
  expect(Number(await waveform(page).getAttribute('data-jumps'))).toBeGreaterThan(0)
  expect(await page.evaluate(() => (window as unknown as { __jumps: number }).__jumps)).toBeGreaterThan(0)

  // The release: the pass finishes, the skipped slice is passed over, and the last slice plays.
  await selectPress(press(page, 'Out'))
  await go(page, 'key')
  await selectPress(groove)
  await expect.poll(places, { timeout: 6000 }).toContain('4:1')
  const after = await places()
  expect(after.some(place => place.startsWith('3:')), after.join(' ')).toBe(false)
  await expect(cuePanel(page).locator('.rd-sw-turning')).toHaveCount(0)
  await expectRunning(groove, false)
  await expect(cuePanel(page).locator('.rd-sw-chip[data-playing="true"]')).toHaveCount(0)
})

test('the words under a slice going round keep to that slice, under its chip, whatever names the release', async () => {
  test.setTimeout(60_000)
  const song = path.join(root, 'song.wav')
  writeSineWav(song, { seconds: 4, levelDb: -12 })
  // 0–1 once · 1–3 held · 3–4 skipped: the held slice is half the drawing, with a chip on either side.
  await openShow('Turning', [
    audioCue('a1', '1', 'Groove', song, { duration: 4000, slices: { markers: [1000, 3000], playCounts: [1, -1, 0] } }),
    { ...cueBase('d1', '2', 'Release the band from the interval vamp'), type: 'devamp', targetCueId: 'a1' }
  ])
  const groove = press(page, 'Groove')
  await selectPress(groove)
  await go(page, 'key')
  await waitUntilRunning(groove)
  await selectPress(groove)
  const turning = cuePanel(page).locator('.rd-sw-turning')
  await expect(turning).toHaveText(/^Pass \d+\. Release the band from the interval vamp lets it go$/, { timeout: 6000 })

  const box = (await turning.boundingBox())!
  const held = (await cuePanel(page).locator('.rd-sw-tint[data-kind="held"]').boundingBox())!
  // Inside its own slice, side to side: it does not run on under the skipped slice beside it.
  expect(box.x).toBeGreaterThanOrEqual(held.x)
  expect(box.x + box.width).toBeLessThanOrEqual(held.x + held.width + 0.5)
  // And it covers no chip, its own or another's.
  for (const chip of await slices(page).all()) {
    const at = (await chip.boundingBox())!
    const apart = at.x + at.width <= box.x || box.x + box.width <= at.x || at.y + at.height <= box.y || box.y + box.height <= at.y
    expect(apart, `the words cover the chip "${await chip.textContent()}"`).toBe(true)
  }
  expect(await unreadableText(page)).toEqual([])
})
