/**
 * A dropped file the engine cannot play is refused out loud, not turned into a cue.
 *
 * A drop on the running order took `.opus`, `.wma` and raw `.aac` — kinds the engine has no
 * decoder for — and made a cue for each that could never sound, marked "missing" as though
 * the file were gone. The window offers what the engine plays, from one list, and says
 * which of the dropped files it left out and why.
 */
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { notice, noticeAct, presses, runningOrder } from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
})

test('files of a kind the engine has no decoder for add no cue, and are named in the notice', async () => {
  await page.evaluate(() => {
    const order = document.querySelector('.rd-order')
    if (order === null) throw new Error('no running order on screen')
    const data = new DataTransfer()
    data.items.add(new File(['OggS'], 'voice.opus', { type: 'audio/ogg' }))
    data.items.add(new File(['0&'], 'jingle.wma', { type: 'audio/x-ms-wma' }))
    order.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })

  const refusal = notice(page, 'failure')
  await expect(refusal).toContainText(/Not added.*WAV, AIFF, FLAC, MP3, M4A and OGG/)
  await expect(refusal).toContainText('voice.opus')
  await expect(refusal).toContainText('jingle.wma')
  // No cue was made of either, and the show is still the empty one that asks for files.
  await expect(presses(page)).toHaveCount(0)
  await expect(runningOrder(page)).toHaveAttribute('data-empty', 'true')
  await expect(page.getByRole('heading', { name: 'Drop your sound files here' })).toBeVisible()

  // It is put away with its OK, as any note of something that failed is.
  await noticeAct(page, 'OK').click()
  await expect(notice(page, 'failure')).toHaveCount(0)
})
