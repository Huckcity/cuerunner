// A QLab show, brought across from the file menu: from its workspace file, and from a QLab
// that is running. Where it comes from is asked in one sheet, and what came across and what
// did not is said in the next, which carries the show's name.
//
// The file is built by the import's own test helper — a real NSKeyedArchiver archive in a
// real binary plist, holding one of nearly every QLab cue type — and written beside the
// audio it names, all but one file. The OS dialogs belong to the OS and are answered in
// the main process; the reading, the conversion, the report and the show the window then
// holds are all the app's own. The running QLab is a fake that speaks QLab's documented
// OSC over TCP on a port of its own.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  answerOpenDialog, answerSaveDialog, closeSheet, cuePanel, fileMenu, goToList, listNames, notice, press, pressNames, pressNumbers,
  selectPress, sentence, sheet, showName, typeWord, unsavedDot, wall, wallButtons
} from './window'
import { alias, pressNightWorkspace, qlabCue, qlabWorkspace } from '../src/main/import/archiveFixture'
import { startFakeQLab, type FakeQLab } from '../src/main/import/fakeQLab'

let app: ElectronApplication | undefined
let qlab: FakeQLab | undefined
let root: string

function writeWav(filePath: string): void {
  const sampleRate = 48000
  const frames = sampleRate / 4
  const dataBytes = frames * 2
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + dataBytes, 4); buffer.write('WAVE', 8); buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(dataBytes, 40)
  fs.writeFileSync(filePath, buffer)
}

async function start(): Promise<Page> {
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  const launched = await launchApp({ userDataDir })
  app = launched.app
  return launched.page
}

/** The next OS open dialog answers with this path. */
const nextPick = (target: string): Promise<void> => answerOpenDialog(app!, target)

/** "Bring in a QLab show…": the sheet that asks where it comes from. */
async function openImport(page: Page): Promise<Locator> {
  await fileMenu(page, 'import-qlab')
  const chooser = sheet(page, 'Bring in a QLab show')
  await expect(chooser).toBeVisible()
  return chooser
}

test.beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-feat-qlab-import-'))
})

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  await qlab?.close()
  qlab = undefined
  fs.rmSync(root, { recursive: true, force: true })
})

test('a QLab workspace file becomes a new show, with a report on every cue and the audio that was not there', async () => {
  test.setTimeout(90_000)
  const show = path.join(root, 'Press Night')
  fs.mkdirSync(path.join(show, 'audio'), { recursive: true })
  writeWav(path.join(show, 'audio', 'walk-in.wav'))
  writeWav(path.join(show, 'audio', 'bows.wav'))
  const workspaceFile = path.join(show, 'Press Night.qlab5')
  fs.writeFileSync(workspaceFile, pressNightWorkspace())

  const page = await start()
  const chooser = await openImport(page)
  await nextPick(workspaceFile)
  await chooser.locator('[data-action="qlab-file"]').click()

  // The account of the import carries the show's own name.
  const report = sheet(page, 'Press Night')
  await expect(report).toBeVisible()
  expect(await notice(page).allTextContents(), 'the app reported an error').toEqual([])
  await expect(report.getByTestId('qlab-summary')).toHaveText(
    '30 cues came across from Press Night.qlab5, in 2 cue lists. 6 have no match here and are standing in, switched off.'
    + ' It is a new show with no file yet. Save it to keep it.'
  )

  // Every QLab type, and what it became.
  const row = (type: string, became: string) => report.locator(`li[data-qlab-type="${type}"][data-became="${became}"]`)
  await expect(row('Audio', 'audio').locator('b')).toHaveText('6')
  await expect(row('Audio', 'audio')).toContainText('Sound')
  await expect(row('Fade', 'fade').locator('b')).toHaveText('1')
  await expect(row('Group', 'group').locator('b')).toHaveText('5')
  await expect(row('MIDI', 'msc').locator('b')).toHaveText('1')
  await expect(row('Network', 'osc').locator('b')).toHaveText('2')
  await expect(row('Video', 'placeholder').locator('b')).toHaveText('1')
  await expect(row('Video', 'placeholder')).toContainText('stand-in, switched off')
  // QLab's Start cue is a Control cue here, not a stand-in.
  await expect(row('Start', 'control').locator('b')).toHaveText('1')
  await expect(report.locator('[data-notes="placeholder"] li')).toHaveCount(6)
  // What only had its times written another way is counted, and named when asked.
  const retimed = report.locator('[data-notes="retimed"]')
  await expect(retimed).not.toContainText('Fade walk-in')
  await retimed.getByRole('button', { name: /^Which ones?$/ }).click()
  await expect(retimed).toContainText('Fade walk-in')

  // Two files are not where QLab said: one never existed here, one is on a stick.
  await expect(report.getByTestId('qlab-media-missing')).toHaveText('2 files are not where QLab said.')
  const stick = path.join(root, 'stick')
  fs.mkdirSync(path.join(stick, 'audio'), { recursive: true })
  writeWav(path.join(stick, 'audio', 'door.wav'))
  writeWav(path.join(stick, 'audio', 'gone.wav'))
  await nextPick(stick)
  await report.locator('[data-action="qlab-find-media"]').click()
  await expect(report.getByTestId('qlab-media-ok')).toBeVisible()
  await expect(report).toContainText('Found 2 files in that folder.')
  await closeSheet(report)

  // The show the window now holds, unsaved: nothing has been written beside the QLab
  // workspace. What it holds is read from the file Save as writes as well as from the rows
  // on screen.
  await expect(press(page, 'Walk-in')).toBeVisible()
  // Each QLab list is a list here: the main sequence in front, the cart beside it as a wall
  // of buttons.
  expect(await listNames(page)).toEqual(['Main Cue List', 'Sound FX'])
  await goToList(page, 'Sound FX')
  await expect(wall(page)).toBeVisible()
  await expect(wallButtons(page)).toHaveCount(1)
  await goToList(page, 'Main Cue List')
  await expect(wall(page)).toHaveCount(0)
  await expect(showName(page)).toHaveText('Press Night')
  await expect(unsavedDot(page)).toBeVisible()
  await expect(page).toHaveTitle(/Press Night ● — Cuerunner/)
  expect(fs.readdirSync(show).sort()).toEqual(['Press Night.qlab5', 'audio'])

  // The account can be read again for as long as this is the show that is open.
  const again = await openImport(page)
  await expect(again).toContainText('The show that is open came from Press Night.qlab5.')
  await again.getByRole('button', { name: 'See what came across', exact: true }).click()
  await expect(report.getByTestId('qlab-summary')).toContainText('30 cues came across from Press Night.qlab5')
  // And a stand-in it names is a way to that cue, which is in the list switched off.
  await report.locator('[data-notes="placeholder"] li').first().getByRole('button').click()
  await expect(report).toHaveCount(0)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'wait')
  await expect(cuePanel(page).getByRole('button', { name: 'Put this cue back in the show', exact: true })).toBeVisible()

  const saved = path.join(root, 'Press Night.cuerunner')
  await answerSaveDialog(app!, saved)
  await fileMenu(page, 'save-as')
  await expect.poll(() => fs.existsSync(saved), { message: 'the saved show' }).toBe(true)
  await expect(page).toHaveTitle(/^Press Night — Cuerunner/)

  const stored = JSON.parse(fs.readFileSync(saved, 'utf-8')) as {
    cueLists?: Array<{ id: string; name: string; cart?: boolean }>
    cues: Array<{
      id: string; number: string; type: string; isArmed: boolean; parentId: string | null; filePath?: string
      mode?: string; listId?: string
    }>
  }
  // QLab's numbers in QLab's order, children after their groups, the second list last.
  expect(stored.cues.map(cue => cue.number)).toEqual([
    '1', '2', '3', '4', '4.1', '4.2', '5', '5.1', '5.2', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15',
    '16', '17', '18', '19', '19.1', '19.2', '20', '20.1', '21', '21.1', 'FX1'
  ])
  // The cart is a cart list of its own, its cue in it and armed: not a disarmed group in the main list.
  expect(stored.cueLists?.map(list => [list.name, list.cart === true])).toEqual([['Main Cue List', false], ['Sound FX', true]])
  expect(stored.cues.find(entry => entry.number === 'FX1')).toMatchObject({ listId: stored.cueLists?.[1].id, isArmed: true })
  const cue = (number: string) => stored.cues.find(entry => entry.number === number)!
  expect([cue('1').type, cue('2').type, cue('3').type, cue('9').type, cue('11').type, cue('16').type])
    .toEqual(['audio', 'fade', 'stop', 'msc', 'osc', 'devamp'])
  expect([cue('4').mode, cue('5').mode, cue('19').mode, cue('20').mode, cue('21').mode])
    .toEqual(['timeline', 'random', 'timeline', 'sequence', 'playlist'])
  expect(['10', '12', '13', '14', '15', '18'].map(number => [cue(number).type, cue(number).isArmed]))
    .toEqual(Array(6).fill(['wait', false]))
  // QLab's Start cue, armed and aimed: a Control cue that starts cue 4.
  expect(cue('17')).toMatchObject({ type: 'control', action: 'start', isArmed: true, targetCueIds: [cue('4').id] })
  expect(cue('4.1').parentId).toBe(cue('4').id)
  // The file found on the stick is the file the saved show plays.
  expect(cue('FX1').filePath).toBe(path.join('stick', 'audio', 'door.wav'))
})

test('Look in a folder finds audio a cloud drive renamed, and names the files when two could be one cue', async () => {
  test.setTimeout(90_000)
  // The show's files came back from Google Drive with every ' turned into _.
  const names = ["IT'S SURE A NICE VIEW HERE.wav", "WORLD'S LARGEST REFRIGERATOR.wav", "SOMETHING'S MISSING.wav"]
  const show = path.join(root, 'Drive Show')
  fs.mkdirSync(show, { recursive: true })
  const workspaceFile = path.join(show, 'Drive Show.qlab5')
  fs.writeFileSync(workspaceFile, qlabWorkspace({
    name: 'Drive Show',
    lists: [{
      name: 'Main Cue List',
      cues: names.map((name, index) => qlabCue('AudioCue', {
        uniqueID: `D${index + 1}`, number: String(index + 1), name: '', fileTarget: alias(`audio/${name}`, `/Users/sm/Drive Show/audio/${name}`)
      }))
    }]
  }))
  const downloads = path.join(root, 'Downloads')
  fs.mkdirSync(downloads)
  for (const name of names) writeWav(path.join(downloads, name.replace(/'/g, '_')))
  // A second file the last cue could be: neither is chosen.
  writeWav(path.join(downloads, 'SOMETHING’S MISSING.wav'))

  const page = await start()
  const chooser = await openImport(page)
  await nextPick(workspaceFile)
  await chooser.locator('[data-action="qlab-file"]').click()
  const report = sheet(page, 'Drive Show')
  await expect(report.getByTestId('qlab-media-missing')).toHaveText('3 files are not where QLab said.')

  await nextPick(downloads)
  await report.locator('[data-action="qlab-find-media"]').click()
  await expect(report).toContainText('Found 2 files in that folder.')
  await expect(report.getByTestId('qlab-media-missing')).toHaveText('1 file is not where QLab said.')
  const ambiguous = report.getByTestId('qlab-media-ambiguous')
  await expect(ambiguous).toContainText("3 SOMETHING'S MISSING")
  await expect(ambiguous).toContainText('Could be any of SOMETHING_S MISSING.wav, SOMETHING’S MISSING.wav. Choose the file on the cue.')
  // Which is where pressing its name goes: the cue, with its file still to choose.
  await ambiguous.getByRole('button', { name: "3 SOMETHING'S MISSING", exact: true }).click()
  await expect(report).toHaveCount(0)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'audio')
  await expect(sentence(page)).toContainText("SOMETHING'S MISSING.wav")
})

test('a running QLab is read over OSC: its workspaces listed, one picked, its cues brought across', async () => {
  test.setTimeout(90_000)
  qlab = await startFakeQLab({
    workspaces: [{
      id: 'WS-TOUR', name: 'Tour.qlab5', version: '5.4.1', lists: [{
        uniqueID: 'L1', name: 'Main Cue List', cues: [
          { uniqueID: 'A1', number: '1', name: 'Overture', type: 'Audio', values: { fileTarget: '/Users/fm/Tour/audio/overture.wav', continueMode: 2 } },
          { uniqueID: 'F2', number: '2', name: 'Fade overture', type: 'Fade', values: { cueTargetID: 'A1', duration: 3, sliderLevels: [-120], stopTargetWhenDone: true } },
          { uniqueID: 'C3', number: '3', name: 'Live feed', type: 'Camera' }
        ]
      }]
    }]
  })

  const page = await start()
  const chooser = await openImport(page)
  // QLab is asked on its usual port unless another is typed: the quiet plus at the end of
  // "…a QLab that is running on this computer".
  await typeWord(chooser.locator('.rd-tok-add'), qlab.port)
  await expect(chooser).toContainText(`a QLab that is running on this computer, port ${qlab.port}.`)
  await chooser.locator('[data-action="qlab-find"]').click()
  // What QLab has open is listed, each with the press that brings it in.
  const open = chooser.locator('.rd-row').filter({ hasText: 'Tour.qlab5' })
  await expect(open).toContainText('Open in QLab 5.4.1.')
  await open.locator('[data-action="qlab-live"]').click()

  const report = sheet(page, 'Tour')
  await expect(report.getByTestId('qlab-summary')).toContainText(
    `3 cues came across from QLab at 127.0.0.1:${qlab.port}. 1 has no match here and is standing in, switched off.`
  )
  // The audio is on the Mac QLab runs on, so the report says where to look for it.
  await expect(report.getByTestId('qlab-media-missing')).toHaveText('1 file is not where QLab said.')
  await expect(report.locator('[data-notes="media"]')).toContainText('/Users/fm/Tour/audio/overture.wav')
  await closeSheet(report)

  // Three cues, two presses of GO: QLab had the overture carry on into its fade, so here the
  // fade is part of the overture's press.
  expect(await pressNames(page)).toEqual(['Overture', 'Live feed'])
  expect(await pressNumbers(page)).toEqual(['1', '3'])
  await selectPress(press(page, 'Overture'))
  await expect(press(page, 'Overture').locator('.rd-tl-row')).toHaveText(['Overture', 'Fade overture'])
  await expect(sentence(page)).toContainText('Then start the next one when this ends.')
  expect(qlab.requests.slice(0, 3)).toEqual(['/workspaces', '/workspaces', '/workspace/WS-TOUR/connect'])
})
