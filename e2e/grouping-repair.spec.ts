// A .cuerunner whose cue grouping is damaged — children scattered through the list, a
// cue naming a group that is not in the file — used to load as-is: the walk that orders
// the show mis-fires on a child where it does not sit, and the orphan never fires with
// the show. This is the journey the repair is for: open it the way an operator does, see
// the running order as it was mended and the note that says what changed, and find the file
// on disk exactly as it was — loading is not a save.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { closeApp, launchApp } from './helpers'
import {
  closeSheet, cuePanel, notice, noticeAct, openFromRecent, press, presses, pressNames, pressNumbers, selectPress,
  sentence, sheet
} from './window'

let app: ElectronApplication
let page: Page
let root: string
let userDataDir: string
let showPath: string
let broken: string

function cue(id: string, over: Record<string, unknown> = {}): unknown {
  return {
    id,
    number: '',
    name: id,
    type: 'wait',
    colorLabel: 'none',
    parentId: null,
    preWait: 0,
    postWait: 0,
    timelineOffset: 0,
    duration: 1000,
    advance: 'none',
    isArmed: true,
    notes: '',
    ...over
  }
}

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-grouping-'))
  showPath = path.join(root, 'Broken Grouping.cuerunner')
  broken = `${JSON.stringify(
    {
      version: 1,
      id: 'w-broken-grouping',
      name: 'Broken Grouping',
      createdAt: '2026-01-01T00:00:00.000Z',
      audioSettings: { outputDeviceId: 'default' },
      midiSettings: { outputPortName: '' },
      cues: [
        cue('g1', { type: 'group', mode: 'playlist', number: '1', name: 'Opening' }),
        cue('c1', { number: '2', name: 'Walk-in', parentId: 'g1' }),
        cue('o1', { number: '3', name: 'The stray', parentId: 'gone' }),
        cue('c2', { number: '4', name: 'Bows', parentId: 'g1' })
      ]
    },
    null,
    2
  )}\n`
  fs.writeFileSync(showPath, broken)

  userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })
  ;({ app, page } = await launchApp({ userDataDir }))
})

test.afterAll(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

test('a damaged grouping loads repaired, is reported, and leaves the file as it was', async () => {
  test.setTimeout(120_000)

  await openFromRecent(page, userDataDir, showPath)

  // The order the walks need: the group is one press with both its children inside it, and
  // the cue whose group is not in the file is a press of its own, where it fires with the show.
  await expect(presses(page)).toHaveCount(2)
  expect(await pressNames(page)).toEqual(['Opening', 'The stray'])
  expect(await pressNumbers(page)).toEqual(['1', '3'])
  await selectPress(press(page, 'Opening'))
  await expect(sentence(page)).toContainText('Run the 2 things inside')
  // Gathered behind their group in the order they stood in, the stray no longer between them.
  await expect(cuePanel(page).locator('.rd-para-name')).toHaveText(['Walk-in', 'Bows'])
  // The stray is said the way a cue outside any group is said: GO reaches it.
  await selectPress(press(page, 'The stray'))
  await expect(sentence(page)).toHaveText('Wait 1s. Then wait for GO.')

  // The operator is told, with the count in the sentence.
  const note = notice(page, 'grouping')
  await expect(note).toBeVisible()
  await expect(note).toContainText('This show needed 2 repairs to open.')
  await expect(note).toContainText('The file is unchanged until you save.')

  await noticeAct(page, 'See what changed').click()
  const repaired = sheet(page, 'What was repaired')
  await expect(repaired).toBeVisible()
  const rows = repaired.locator('.rd-row')
  await expect(rows).toHaveCount(2)
  // One row per repair, in pass order: the orphan first, then the gathered group.
  await expect(rows.nth(0)).toContainText('3 The stray')
  await expect(rows.nth(0)).toContainText(/still fires with the show, at the top level/i)
  await expect(rows.nth(1)).toContainText('1 Opening')
  await expect(rows.nth(1)).toContainText('one block behind it')
  await expect(repaired).toContainText('The file on disk is unchanged')

  await closeSheet(repaired)

  // The load did not write the file: the damage is mended in the session only, and the bytes
  // on disk are exactly what was written before the app ever opened it.
  expect(fs.readFileSync(showPath, 'utf-8')).toBe(broken)
})
