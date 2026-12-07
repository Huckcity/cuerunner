// First-party ETC Eos integration and Magic Sheet end-to-end test:
// Launches real Cuerunner against our real TCP SLIP ETC Eos peer (`integration/peers/eos.ts`),
// connects Eos inside "How the lights are reached", syncs Eos patch & groups & cues into the
// Magic Sheet, verifies Eos channel badges & stage position bars, switches to Arrange mode to
// place a live Cue tile, fires a first-party ETC Eos cue from the Running Order, and verifies
// the Eos console receives `/eos/cue/1/12/fire` and echoes back active cue status.

import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { closeApp, launchApp } from './helpers'
import { startEosPeer, type EosPeer } from '../integration/peers/eos'
import {
  addCue, closeSheet, cuePanel, go, goToPage, openWord, presses, sentence, sheet, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page
let peer: EosPeer

test.afterEach(async () => {
  await closeApp(app)
  await peer?.close()
})

test('connect ETC Eos over TCP SLIP, sync patch to Magic Sheet, and fire an ETC Eos cue', async () => {
  test.setTimeout(60_000)
  peer = await startEosPeer({
    tcpPort: 0,
    patch: [
      { channel: 101, label: 'FOH Key L', manufacturer: 'ETC', model: 'Source Four LED', address: 1, level: 80, gel: 'L201', text1: 'FOH 1' },
      { channel: 102, label: 'FOH Key R', manufacturer: 'ETC', model: 'Source Four LED', address: 10, level: 60, gel: 'L201', text1: 'FOH 1' },
      { channel: 201, label: 'Back Spot', manufacturer: 'Martin', model: 'MAC Viper', address: 513, level: 0, text1: 'LX 1' }
    ],
    groups: [
      { number: 1, label: 'Front Wash', channels: [101, 102] }
    ],
    cues: [
      { list: 1, number: 1, label: 'Preshow', upTime: 3 },
      { list: 1, number: 12, label: 'Blackout', upTime: 2 }
    ],
    palettes: [{ number: 1, label: 'Congo Blue' }],
    subs: [{ number: 1, label: 'Houselights' }],
    macros: [{ number: 5, label: 'Worklights' }]
  })

  ;({ app, page } = await launchApp())
  const lights = page.locator('.rd-page[data-page="lights"]')

  // Open Lights and configure first-party ETC Eos connection over TCP SLIP.
  await goToPage(page, 'Lights')
  await word(lights, 'as sACN to begin with').click()
  const reach = sheet(page, 'How the lights are reached')
  await expect(reach).toBeVisible()
  await reach.getByRole('button', { name: 'Connect to an ETC Eos console', exact: true }).click()

  const eosRow = reach.locator('.rd-row').filter({ hasText: /^ETC Eos console at/ })
  await typeWord(word(eosRow, '3032'), peer.tcpPort!)
  await eosRow.getByRole('button', { name: 'Test connection', exact: true }).click()
  await expect(eosRow).toContainText('Answered: Eos 3.3.6.0', { timeout: 10_000 })
  await closeSheet(reach)

  // Live Eos bar appears on Lights; sync & import Eos patch directly onto the Magic Sheet!
  const eosBar = lights.locator('.rd-lx-eosbar')
  await expect(eosBar).toContainText('ETC Eos 3.3.6.0', { timeout: 10_000 })
  await eosBar.getByRole('button', { name: 'Sync Eos', exact: true }).click()
  const importBtn = eosBar.getByRole('button', { name: 'Import 3 patched', exact: true })
  await expect(importBtn).toBeVisible({ timeout: 10_000 })
  await importBtn.click()

  // Magic Sheet renders all 3 Eos fixtures with Eos channel badges & stage bars from Eos positions!
  await expect(lights.locator('.rd-lx-light')).toHaveCount(3)
  await expect(lights.locator('.rd-lx-bar-label')).toHaveText(['FOH 1', 'LX 1'])
  await expect(lights.locator('.rd-lx-ch')).toHaveText(['101', '102', '201'])
  await expect(lights.locator('.rd-lx-light').first().locator('.rd-lx-level')).toHaveText('80%')

  // Switch to Arrange mode, add a Cue tile, switch back to Live, and click it to fire Cue 1/1.
  await lights.getByRole('button', { name: 'Arrange', exact: true }).click()
  await lights.getByRole('button', { name: 'Object', exact: true }).click()
  await lights.getByRole('button', { name: 'Cue button', exact: true }).click()
  await lights.getByRole('button', { name: 'Live', exact: true }).click()
  await lights.locator('.rd-lx-tile[data-kind="cue"]').click()
  await expect.poll(() => peer.received.some(m => m.address === '/eos/cue/1/1/fire'), { timeout: 10_000 }).toBe(true)

  // Now go to Order, add a first-party ETC Eos cue, pick synced Cue 12 (Blackout), and hit GO!
  await goToPage(page, 'Order')
  await addCue(page, 'ETC Eos')
  await expect(presses(page)).toHaveCount(1)
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'eos')

  const cuePicker = await openWord(word(sentence(page), 'a number'))
  await cuePicker.getByRole('button', { name: /Cue 12/ }).click()
  await expect(sentence(page)).toContainText('Fire ETC Eos cue 12 (Blackout) in list 1.')

  await go(page)
  await expect.poll(() => peer.received.some(m => m.address === '/eos/cue/1/12/fire'), { timeout: 10_000 }).toBe(true)
  await expect.poll(() => peer.state.playback[1]?.active?.cue, { timeout: 10_000 }).toBe(12)

  // Back on Lights, the Eos console strip reflects Active Cue 1/12 Blackout!
  await goToPage(page, 'Lights')
  await expect(eosBar).toContainText('1/12 Blackout', { timeout: 10_000 })
})
