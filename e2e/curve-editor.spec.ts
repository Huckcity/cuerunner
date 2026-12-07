// How a fade runs: a Fade cue's shape chosen by name or drawn by dragging a curve's two
// handles, kept on the cue; and a fade drawn steep at the start heard steep at the start:
// the engine plays the curve that was drawn.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { closeApp } from './helpers'
import {
  addClause, addLine, cuePanel, dragMouse, go, line, openWord, press, selectPress, sentence, setGuardWindow,
  waitUntilRunning, word, wordEditor
} from './window'
import { audioCue, capturedChannelPeaks, cueBase, openShow, writeSineWav } from './audioIo'

let app: ElectronApplication | undefined
let page: Page
let root: string

test.afterEach(async () => {
  if (app) await closeApp(app)
  app = undefined
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

/**
 * Presses a word that says how a fade runs and one of the shapes it offers, by the name beside
 * its drawing. (Each choice is its drawing and its name, and the drawing is named too.)
 */
async function chooseShape(target: Locator, shape: string): Promise<void> {
  const editor = await openWord(target)
  await editor.locator('.rd-shape-pick button').filter({ hasText: shape }).click()
}

test('a fade\'s shape is drawn by its handles, kept on the cue, and played as drawn', async ({}, testInfo) => {
  test.setTimeout(90_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const bed = path.join(testInfo.outputDir, 'bed.wav')
  writeSineWav(bed, { seconds: 30, levelDb: -6 })
  let capturePath: string
  ;({ app, page, root, capturePath } = await openShow(testInfo, 'Curves', {
    cues: [
      audioCue('a1', '1', 'Bed', bed),
      {
        ...cueBase('f1', '2', 'Duck'), type: 'fade', duration: 4000, targetCueId: 'a1', fadeProperty: 'volume',
        targetValue: 0, curve: 'linear', stopTargetWhenDone: false
      }
    ]
  }))
  // The sound and then its fade are fired one straight after the other.
  await setGuardWindow(page, 0)

  const fade = press(page, 'Duck')
  await selectPress(fade)
  const plot = cuePanel(page).locator('.rd-shape-plot')
  const handle = plot.locator('.rd-shape-handle[data-handle="1"]')
  // A steady fade says nothing of its curve, and has none to draw.
  await expect(line(page, /^The fade is/)).toHaveCount(0)
  await expect(plot).toHaveCount(0)

  // A shape chosen by name is said in the cue, each one drawn beside its name where it is chosen.
  await addLine(page, 'A curve')
  await expect(wordEditor(page).getByRole('button')).toHaveText(['steady', 'gentle at both ends', 'quick at first', 'slow at first', 'equal power', 'a curve of your own'])
  await expect(wordEditor(page).getByRole('button').locator('svg')).toHaveCount(6)
  await wordEditor(page).getByRole('button', { name: 'equal power' }).click()
  await expect(line(page, /^The fade is/)).toHaveText('The fade is equal power.')
  await expect(plot).toHaveCount(0)

  // A curve of your own puts two handles on the line; dragging the first up and left bows the curve.
  await chooseShape(word(line(page, /^The fade is/), 'equal power'), 'a curve of your own')
  await expect(line(page, /^The fade is/)).toHaveText('The fade is a curve of your own.')
  await expect(plot.locator('.rd-shape-handle')).toHaveCount(2)
  const curve = plot.locator('.rd-shape-curve')
  const before = await curve.getAttribute('d')
  // The panel scrolls: the plot has to be on screen for the pointer to reach its handles.
  await plot.scrollIntoViewIfNeeded()
  const box = (await plot.boundingBox())!
  const at = (await handle.boundingBox())!
  await dragMouse(page, { x: at.x + at.width / 2, y: at.y + at.height / 2 }, { x: box.x + 2, y: box.y + 2 })
  await expect.poll(() => curve.getAttribute('d')).not.toBe(before)
  expect(Number(await handle.getAttribute('cx'))).toBeLessThan(10)
  expect(Number(await handle.getAttribute('cy'))).toBeLessThan(10)

  // Kept on the cue: away and back, it is drawn again as it was left.
  await selectPress(press(page, 'Bed'))
  await expect(plot).toHaveCount(0)
  await selectPress(fade)
  await expect(line(page, /^The fade is/)).toHaveText('The fade is a curve of your own.')
  expect(Number(await handle.getAttribute('cx'))).toBeLessThan(10)
  expect(Number(await handle.getAttribute('cy'))).toBeLessThan(10)

  // Played as drawn: a curve pulled up at its start has done most of its change early on.
  // A straight line over these four seconds would still be at 0.2 after 2.4 of them (the
  // sound peaks at 0.5); this curve is under it well inside two.
  await selectPress(press(page, 'Bed'))
  await go(page, 'key')
  await expect.poll(() => capturedChannelPeaks(capturePath, 200)[0] ?? 0, { timeout: 8000 }).toBeGreaterThan(0.4)
  await selectPress(fade)
  await go(page, 'key')
  const fired = Date.now()
  await waitUntilRunning(fade)
  await expect.poll(() => capturedChannelPeaks(capturePath, 100)[0], { timeout: 1800, intervals: [50] }).toBeLessThan(0.2)
  expect(Date.now() - fired).toBeLessThan(2000)
})

test('a sound\'s fade in and fade out each take a shape', async ({}, testInfo) => {
  test.setTimeout(60_000)
  fs.mkdirSync(testInfo.outputDir, { recursive: true })
  const bed = path.join(testInfo.outputDir, 'bed.wav')
  writeSineWav(bed, { seconds: 3 })
  ;({ app, page, root } = await openShow(testInfo, 'Shapes', { cues: [audioCue('a1', '1', 'Bed', bed)] }))
  await selectPress(press(page, 'Bed'))

  /** The shape a fade's word wears beside its length; a fade in its usual shape wears none. */
  const worn = (over: RegExp) => sentence(page).locator('.rd-tok', { hasText: over }).locator('.rd-shape-glyph')
  /** Closes the open word: Escape with a word open closes the word and nothing else. */
  const closeWord = async (): Promise<void> => {
    await page.keyboard.press('Escape')
    await expect(wordEditor(page)).toHaveCount(0)
  }

  // The fade in: a length, and under it how it runs. It comes in steady unless told otherwise.
  let editor = await addClause(page, 'A fade in')
  await editor.locator('input[type="number"]').fill('1')
  await expect(editor.locator('.rd-shape-pick button[data-on="true"]')).toHaveText('steady')
  await editor.getByRole('button', { name: 'gentle at both ends' }).click()
  await expect(editor.locator('.rd-shape-pick button[data-on="true"]')).toHaveText('gentle at both ends')
  await closeWord()
  await expect(worn(/^1s/)).toHaveAttribute('aria-label', 'gentle at both ends')

  // The fade out has a shape of its own, and it goes out gentle at both ends unless told otherwise.
  editor = await addClause(page, 'A fade out at its end')
  await editor.locator('input[type="number"]').fill('2')
  await expect(editor.locator('.rd-shape-pick button[data-on="true"]')).toHaveText('gentle at both ends')
  await editor.getByRole('button', { name: 'slow at first' }).click()
  await closeWord()
  await expect(worn(/^2s/)).toHaveAttribute('aria-label', 'slow at first')
  await expect(worn(/^1s/)).toHaveAttribute('aria-label', 'gentle at both ends')

  // A curve of its own is drawn where it is chosen, with its two handles.
  await sentence(page).locator('.rd-tok', { hasText: /^2s/ }).click()
  await wordEditor(page).getByRole('button', { name: 'a curve of your own' }).click()
  await expect(wordEditor(page).locator('.rd-shape-plot .rd-shape-handle')).toHaveCount(2)
  await closeWord()
  await expect(worn(/^2s/)).toHaveAttribute('aria-label', 'a curve of your own')

  // Steady takes the fade in back to what the cue always did, and its word wears no shape.
  await sentence(page).locator('.rd-tok', { hasText: /^1s/ }).click()
  await wordEditor(page).getByRole('button', { name: 'steady' }).click()
  await closeWord()
  await expect(worn(/^1s/)).toHaveCount(0)
  await expect(sentence(page)).toContainText('fading in over 1s and out over 2s.')
})
