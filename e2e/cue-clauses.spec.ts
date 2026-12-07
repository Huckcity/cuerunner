// Clauses a cue's sentence offers behind its plus, where an operator looks for them: a Wait's
// delay, which inside a timeline group is where the wait starts on the group's clock (it used
// to be reachable only by sliding its bar), and a Release loop aimed at a looping video, which
// lets go of the picture and its sound together and always plays on.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import fs from 'node:fs'
import { closeApp } from './helpers'
import { cueBase, openShow } from './audioIo'
import { addClause, openWord, press, selectPress, sentence, timelineBar, timelineRows, word, wordEditor } from './window'

let app: ElectronApplication | undefined
let page: Page
let root: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

test('a wait inside a timeline is given its start as a delay first, and its bar moves there', async ({}, testInfo) => {
  test.setTimeout(60_000)
  ;({ app, page, root } = await openShow(testInfo, 'Clauses', {
    cues: [
      { ...cueBase('g1', '1', 'Scene change'), type: 'group', mode: 'timeline' },
      { ...cueBase('w1', '1.1', 'Hold'), type: 'wait', parentId: 'g1', duration: 2000 },
      { ...cueBase('w2', '1.2', 'Beat'), type: 'wait', parentId: 'g1', duration: 4000 }
    ]
  }))
  const group = press(page, 'Scene change')
  await selectPress(group)
  await expect(timelineRows(group)).toHaveCount(2)
  const bar = timelineBar(group, 0)
  const startedAt = (await bar.boundingBox())!.x

  // The wait is chosen on the timeline, by its name.
  await timelineRows(group).nth(0).getByText('Hold', { exact: true }).click()
  await expect(sentence(page)).toHaveText('Wait 2s.')

  const editor = await addClause(page, 'A delay first')
  await editor.locator('input').fill('1.5')
  await editor.locator('input').press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(sentence(page)).toHaveText('After 1.5s, wait 2s.')

  // On a four-second clock, a second and a half is well over a quarter of the way along.
  await expect.poll(async () => (await bar.boundingBox())!.x - startedAt).toBeGreaterThan(20)
})

test('a release can aim at a looping video, and lets it go playing on', async ({}, testInfo) => {
  test.setTimeout(60_000)
  const geometry = { fit: 'fit', x: 0, y: 0, scale: 1, rotation: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 } }
  ;({ app, page, root } = await openShow(testInfo, 'VideoRelease', {
    cues: [
      {
        ...cueBase('v1', '1', 'Rain film'), type: 'video', filePath: '/nowhere/rain.mp4',
        outputId: '', layer: 1, opacity: 1, fadeInDuration: 0, fadeOutDuration: 0, crossfade: false,
        startTime: 0, endTime: null, loopCount: -1, holdLastFrame: false, volume: 1, pan: 0, outputs: null, geometry
      },
      { ...cueBase('d1', '2', 'Out'), type: 'devamp', targetCueId: '' }
    ]
  }))
  await selectPress(press(page, 'Out'))
  await expect(sentence(page)).toHaveText('Release choose a cue from its loop and let it play on. Then wait for GO.')

  const targets = await openWord(word(sentence(page), 'choose a cue'))
  await targets.getByRole('button', { name: /Rain film/ }).click()
  await expect(sentence(page)).toHaveText('Release Rain film from its loop and let it play on. Then wait for GO.')
  // A video always plays on when it is let go of: there is no choice to press.
  await expect(sentence(page).locator('.rd-tok', { hasText: 'let it play on' })).toHaveCount(0)
})
