// A Sennheiser EW-DX receiver, from the Packs page to the run log: the operator adds the
// receiver, enters the password WSM set, and the packs that are linked appear with their
// readings; a pack that crosses a line says so through the alarms every other source uses.
//
// The receiver here is `src/main/ewdx/fakeReceiver.ts`, which speaks what a Dante EM 4 was
// captured saying, over TLS with a self-signed certificate as a real one does. Everything on the
// app's side is the real thing: the Electron main process, the pinned connection, the machine's
// own credentials file, and the window.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { closeApp, launchApp } from './helpers'
import {
  addCue, answerSaveDialog, chooseWord, closeSheet, expectRunning, fileMenu, go, goToPage, logLine, logProblems, nameCue, openActivity,
  openFromRecent, openPack, packAlarms, packCard, packCards, packsPage, press, pressAt, receiverRow, selectPress, sentence, setGuardWindow,
  sheet, typeWord, word
} from './window'
import { startFakeReceiver, type FakeReceiver } from '../src/main/ewdx/fakeReceiver'
import { makeTestCertificate, type TestCertificate } from '../src/main/ewdx/testCertificate'
import { FIXTURE_SERIAL } from '../src/main/ewdx/fixtures'

const PASSWORD = 'wsm-third-party-password'

/** What a receiver typed in by hand is called until it is named, and what a found one calls itself. */
const BY_HAND = 'EW-DX receiver'
const FOUND = 'EW-DX EM 4 Dante'

let app: ElectronApplication
let page: Page
let userDataDir: string
let receiver: FakeReceiver
/** One unit's certificate, which it keeps wherever it is on the network. */
let certificate: TestCertificate
/** The same receiver at another address, listening from the start: where it goes when its lease changes. */
let moved: FakeReceiver

/** `https://127.0.0.1:port` as an operator types it: the address, with no scheme. */
const address = (): string => receiver.origin.replace(/^https:\/\//, '')

test.beforeEach(async () => {
  certificate = makeTestCertificate('cuerunner-e2e-receiver')
  const tls = { key: certificate.key, cert: certificate.cert }
  receiver = await startFakeReceiver({ password: PASSWORD, tls })
  // The same unit — same serial, same certificate — somewhere else on the network.
  moved = await startFakeReceiver({ password: PASSWORD, tls })
  // There is no multicast to rely on in a harness, so receivers are announced by name instead of
  // by mDNS. Each is still identified over HTTPS, which is the part worth testing here. One serial
  // is one receiver, so both announcements are offered as the one.
  ;({ app, page, userDataDir } = await launchApp({
    env: { CUERUNNER_TEST_EWDX_ANNOUNCED: JSON.stringify([address(), moved.origin.replace(/^https:\/\//, '')]) }
  }))
})

test.afterEach(async () => {
  await closeApp(app)
  await receiver.close()
  await moved.close()
})

/** How a receiver's row says it stands: its light is ok, look (trouble that may pass), broken or off. */
function lampOf(row: Locator): Locator {
  return row.locator('.rd-lampdot')
}

/**
 * Adds a receiver by hand and points it at the fake one: Packs, "Add one by hand", the kind,
 * and its address typed into the word the sheet opens on. Gives back the receiver's sheet.
 */
async function addReceiver(): Promise<Locator> {
  await goToPage(page, 'Packs')
  await packsPage(page).getByRole('button', { name: 'Add one by hand', exact: true }).click()
  await packsPage(page).getByRole('menuitem', { name: /^A Sennheiser EW-DX receiver/ }).click()
  const opened = sheet(page, BY_HAND)
  await expect(opened).toBeVisible()
  // One typed in by hand has no address yet, so that is the word that is open.
  await typeWord(word(opened, 'no address yet'), address())
  await expect(opened.locator('.rd-pk-sentence')).toHaveText(`${BY_HAND} is a Sennheiser EW-DX receiver at ${address()}. `)
  return opened
}

/** Types the receiver's password into its sheet and saves it; the sheet then says it is held. */
async function enterPassword(opened: Locator, password = PASSWORD): Promise<void> {
  await opened.getByLabel('Receiver password').fill(password)
  await opened.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(opened.locator('.rd-pk-held')).toContainText('This computer holds its password.')
}

/** A receiver added and let in, its sheet closed, and its one linked pack on the page as a card. */
async function receiverWithItsPack(): Promise<void> {
  const opened = await addReceiver()
  await enterPassword(opened)
  await expect(opened.locator('.rd-pk-read')).toContainText('Certificate')
  await closeSheet(opened)
  await expect(packCard(page, '37')).toBeVisible()
}

test('an operator adds a receiver, enters its password, and the linked pack appears', async () => {
  const opened = await addReceiver()

  // Until a password is entered the sheet says where it comes from, and nothing connects.
  await expect(opened.locator('.rd-pk-verdict')).toHaveText('It needs its password.')
  await expect(opened.locator('.rd-pk-pass')).toContainText('The password is set in Sennheiser WSM, where third-party access is turned on.')
  expect(receiver.sawCredentials()).toBe(false)

  await enterPassword(opened)

  // The window never gets the password back: the box goes, and the sheet says one is held.
  await expect(opened.getByLabel('Receiver password')).toHaveCount(0)

  // The first connection sees the receiver's certificate and its serial, and the sheet shows them.
  const held = opened.locator('.rd-pk-read')
  await expect(held).toContainText('Certificate')
  await expect(held).toContainText(FIXTURE_SERIAL)
  await expect(opened.locator('.rd-pk-verdict')).toHaveCount(0)

  // The password is kept in a file of the machine's own, readable by its owner alone.
  const stored = join(userDataDir, 'ew-dx.json')
  expect(existsSync(stored)).toBe(true)
  if (process.platform !== 'win32') expect(statSync(stored).mode & 0o077).toBe(0)

  await closeSheet(opened)
  await expect(lampOf(receiverRow(page, BY_HAND))).toHaveAttribute('data-level', 'ok')

  // The linked pack, with what the receiver reported: battery on the card; signal and
  // frequency on the pack itself.
  const card = packCard(page, '37')
  await expect(card.locator('.rd-pk-batt')).toHaveText('76%')
  await expect(card.locator('.rd-pk-words')).toHaveText('Ready')
  // A channel with no transmitter on it is not a pack: it does not appear as one.
  await expect(packCards(page)).toHaveCount(1)
  await expect(packCard(page, '38')).toHaveCount(0)
  // -83 dBm is under the show's own "weak signal" line, and the receiver says the link is fine
  // (quality 100, no LowSignal): its word stands, so a healthy pack raises no alarm.
  await expect(packAlarms(page)).toHaveCount(0)
  await expect(packsPage(page).locator('.rd-lead p')).toHaveText('The one pack is ready.')
  const pack = await openPack(page, '37')
  await expect(pack.locator('.rd-pk-read')).toContainText('-83 dBm')
  await expect(pack.locator('.rd-pk-read')).toContainText('good')
  await expect(pack.locator('.rd-pk-read')).toContainText('606.200 MHz')
  await closeSheet(pack)

  // And where everything connected is listed, it is there with the same readings.
  await openActivity(page)
  const connected = page.locator('.rd-page[data-page="activity"] .rd-row').filter({ hasText: /^37/ })
  await expect(connected).toContainText('battery 76%')
  await expect(connected).toContainText('606.200 MHz')
})

test('a battery falling through the line raises the same alarm every other source does', async () => {
  await receiverWithItsPack()
  await expect(packCard(page, '37').locator('.rd-pk-batt')).toHaveText('76%')

  // The receiver pushes the change; the app does not have to ask for it.
  receiver.push('/api/transmitters/0/battery', { type: 'PrimaryCell', gauge: 8 })

  await expect(packCard(page, '37').locator('.rd-pk-batt')).toHaveText('8%')
  await expect(packCard(page, '37')).toHaveAttribute('data-level', 'broken')
  const alarm = packAlarms(page)
  await expect(alarm).toHaveCount(1)
  await expect(alarm).toHaveAttribute('data-level', 'critical')
  await expect(alarm).toContainText('battery critical')
})

test('a key that does not match is critical, said once, and shown on the pack until it clears', async () => {
  await receiverWithItsPack()
  const card = packCard(page, '37')
  await expect(card.locator('.rd-pk-words')).toHaveText('Ready')

  // The pack is linked and the receiver cannot decrypt it: nobody would hear this one.
  receiver.push('/api/channel/0/warnings', ['Aes256Error'])

  await expect(card.locator('.rd-pk-words')).toHaveText('Encryption error — no audio')
  await expect(card).toHaveAttribute('data-level', 'broken')
  await expect(packAlarms(page).and(page.locator('[data-level="critical"]'))).toHaveCount(1)
  await expect(packAlarms(page)).toHaveText(/encryption error\. No audio\./)

  // It standing is not news again. The receiver is heard from once more (a new reading that
  // lands on the card), and the alarm is still the one.
  receiver.push('/api/transmitters/0/battery', { type: 'PrimaryCell', gauge: 70 })
  await expect(card.locator('.rd-pk-batt')).toHaveText('70%')
  await expect(packAlarms(page)).toHaveCount(1)
  // Its clearing takes the line off the pack.
  receiver.push('/api/channel/0/warnings', [])
  await expect(card.locator('.rd-pk-words')).toHaveText('Ready')
  await expect(card).toHaveAttribute('data-level', 'ok')
})

test('the page says whether every pack is ready, and changes as the receiver does', async () => {
  await receiverWithItsPack()
  const verdict = packsPage(page).locator('.rd-lead p')
  const card = packCard(page, '37')
  await expect(verdict).toHaveText('The one pack is ready.')

  // Clipping is worth a look and not worth stopping for.
  receiver.push('/api/channel/0/warnings', ['AfPeak'])
  await expect(verdict).toHaveText('37 needs a look.')
  await expect(card).toHaveAttribute('data-level', 'look')
  await expect(card.locator('.rd-pk-words')).toHaveText('Audio clipping')

  // A key that does not match is not ready, and it outranks the clipping beside it.
  receiver.push('/api/channel/0/warnings', ['AfPeak', 'Aes256Error'])
  await expect(verdict).toHaveText('37 is not ready.')
  await expect(card).toHaveAttribute('data-level', 'broken')
  await expect(card.locator('.rd-pk-words')).toHaveText('Encryption error — no audio')
  // The lesser thing is still said, on the pack itself.
  const pack = await openPack(page, '37')
  await expect(pack.locator('.rd-pk-also')).toHaveText('Audio clipping')
  await closeSheet(pack)

  // Fixed, and it goes green without anybody pressing anything.
  receiver.push('/api/channel/0/warnings', [])
  await expect(verdict).toHaveText('The one pack is ready.')
  await expect(card).toHaveAttribute('data-level', 'ok')
})

test('a pack that a show would use up is flagged, from what it used last time', async () => {
  // Last time this pack was worn it went from 95% to 35% over three hours, on this machine.
  await closeApp(app)
  const userData = mkdtempSync(join(tmpdir(), 'cuerunner-e2e-battery-'))
  const startedAt = Date.now() - 2 * 24 * 3600 * 1000
  writeFileSync(join(userData, 'rf-battery.json'), JSON.stringify({
    version: 1,
    packs: {
      [`ew-dx:${FIXTURE_SERIAL}:0`]: {
        finished: [{ start: 95, floor: 35, startedAt, endedAt: startedAt + 3 * 3600 * 1000 }]
      }
    }
  }))
  ;({ app, page, userDataDir } = await launchApp({
    userDataDir: userData,
    env: { CUERUNNER_TEST_EWDX_ANNOUNCED: JSON.stringify([address()]) }
  }))

  await receiverWithItsPack()
  const card = packCard(page, '37')
  await expect(card.locator('.rd-pk-batt')).toHaveText('76%')

  // 76% looks healthy, and a show cost this pack 60%: it would be at the urgent line before the end.
  await expect(packsPage(page).locator('.rd-lead p')).toHaveText('37 needs a look.')
  await expect(card).toHaveAttribute('data-level', 'look')
  await expect(card.locator('.rd-pk-words')).toHaveText('Battery 76%, and a show used 60% last time')
  const pack = await openPack(page, '37')
  await expect(pack.locator('.rd-pk-read')).toContainText('used 60% of a battery')
})

test('a pack that drops out is reported against the cue that was playing, with no list entered', async () => {
  test.setTimeout(45_000)
  // Interval is a 30 s wait: long enough to still be playing when a pack goes quiet six seconds on.
  await addCue(page, 'Wait')
  await typeWord(word(sentence(page), '2s'), 30)
  await nameCue(page, 'Interval')
  const interval = press(page, 'Interval')
  const number = await interval.getAttribute('data-number')

  await receiverWithItsPack()
  // Nobody said whose pack it is: it is on the page because it is on the air.
  await expect(packCard(page, '37')).toHaveAttribute('data-listed', 'false')

  await goToPage(page, 'Order')
  await selectPress(interval)
  await go(page)
  await expectRunning(interval)
  await goToPage(page, 'Packs')

  // The transmitter is switched off: the channel loses its link and, six seconds on, the pack
  // is gone as far as the show can tell.
  receiver.push('/api/channel/0/warnings', ['NoLink'])
  await expect(packCard(page, '37').locator('.rd-pk-words')).toHaveText('Stopped reporting', { timeout: 20_000 })
  await expect(packCard(page, '37').locator('.rd-pk-past')).toHaveText('1 dropout')

  // What a pack has been through is on the pack: when, what, and what was playing.
  const pack = await openPack(page, '37')
  await expect(pack.locator('.rd-pk-events li')).toHaveText(new RegExp(`^\\d\\d:\\d\\dWent quiet during cue ${number} Interval$`))
  await closeSheet(pack)

  // And in the report that is copied for whoever is on the deck.
  await packsPage(page).getByRole('button', { name: 'Copy', exact: true }).click()
  await packsPage(page).getByRole('menuitem', { name: /^The report/ }).click()
  await expect(packsPage(page).getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
  const report = await app.evaluate(({ clipboard }) => clipboard.readText())
  expect(report).toMatch(new RegExp(`\\d\\d:\\d\\d:\\d\\d went quiet during cue ${number} Interval`))
})

/** A receiver added, a pack reporting, and a Mic cue made and aimed at it by the words of its sentence. */
async function receiverWithMicCue(): Promise<void> {
  await receiverWithItsPack()
  await goToPage(page, 'Order')
  // This file presses GO more than once, and each press is meant.
  await setGuardWindow(page, 0)
  await addCue(page, 'Mic')
  await chooseWord(word(sentence(page), 'a mic to choose'), '37')
  await expect(sentence(page)).toContainText('Mute 37 at its receiver.')
}

/** Fires the mic cue, which GO leaves behind it: it is selected again first. */
async function fireMicCue(): Promise<void> {
  await selectPress(pressAt(page, 0))
  await go(page)
}

test('a mic cue mutes the pack at its receiver when GO fires it, and the page shows it muted', async () => {
  await receiverWithMicCue()
  expect(receiver.writes).toEqual([])

  await fireMicCue()

  // One request, one boolean, to the channel the cue names: nothing wider.
  await expect.poll(() => receiver.writes).toEqual(['PUT /api/channel/0 {"mute":true}'])
  await goToPage(page, 'Packs')
  await expect(packCard(page, '37').locator('.rd-pk-words')).toHaveText('Muted at the receiver')
  await openActivity(page)
  await expect(logLine(page, 'muted 37')).toHaveCount(1)
})

test('a mic cue unmutes it again, and a mute run twice is not an error', async () => {
  await receiverWithMicCue()
  await fireMicCue()
  await expect.poll(() => receiver.writes).toHaveLength(1)
  await goToPage(page, 'Packs')
  await expect(packCard(page, '37').locator('.rd-pk-words')).toHaveText('Muted at the receiver')

  // The same cue fired again: the state it asks for, so nothing to complain about.
  await goToPage(page, 'Order')
  await fireMicCue()
  await expect.poll(() => receiver.writes).toHaveLength(2)
  await openActivity(page)
  await expect(logLine(page, 'muted 37')).toHaveCount(2)
  await expect(logLine(page, 'is not muted')).toHaveCount(0)

  // The same cue, told to do the other thing.
  await goToPage(page, 'Order')
  await selectPress(pressAt(page, 0))
  await chooseWord(word(sentence(page), 'Mute'), 'Unmute')
  await expect(sentence(page)).toContainText('Unmute 37 at its receiver.')
  await go(page)
  await expect.poll(() => receiver.writes.at(-1)).toBe('PUT /api/channel/0 {"mute":false}')
  expect(receiver.writes).toHaveLength(3)
  await goToPage(page, 'Packs')
  await expect(packCard(page, '37').locator('.rd-pk-words')).toHaveText('Ready')
})

test('a mic cue says so on its row and in the log when the receiver said yes and did not mute', async () => {
  await receiverWithMicCue()
  // The receiver answers 200 and does nothing: a mic that is still open.
  receiver.ignoreWrites(true)

  await fireMicCue()

  await expect.poll(() => receiver.writes).toEqual(['PUT /api/channel/0 {"mute":true}'])
  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'true')
  await openActivity(page)
  // Said as something that went wrong, by the cue and by the receiver's own service.
  await expect(logProblems(page).filter({ hasText: 'receiver said yes and is not muted' })).not.toHaveCount(0)
  await expect(logLine(page, 'muted 37')).toHaveCount(0)
  // And the pack's own card still says the mic is open.
  await goToPage(page, 'Packs')
  await expect(packCard(page, '37').locator('.rd-pk-words')).toHaveText('Ready')
})

test('a mic cue aimed at nothing does nothing and says so, rather than guessing which pack was meant', async () => {
  const opened = await addReceiver()
  await closeSheet(opened)

  await goToPage(page, 'Order')
  await addCue(page, 'Mic')
  await go(page)

  await openActivity(page)
  await expect(logLine(page, 'no mic chosen')).toHaveCount(1)
  expect(receiver.writes).toEqual([])
})

test('a wrong password is refused by name, and nothing is shown as a pack', async () => {
  const opened = await addReceiver()
  await enterPassword(opened, 'not the password')

  await expect(opened.locator('.rd-pk-verdict')).toHaveText('Password rejected.')
  await expect(opened.locator('.rd-pk-verdict')).toHaveAttribute('data-level', 'broken')
  await closeSheet(opened)

  const row = receiverRow(page, BY_HAND)
  await expect(row).toContainText('Password rejected.')
  await expect(lampOf(row)).toHaveAttribute('data-level', 'broken')
  await expect(packCards(page)).toHaveCount(0)
  await expect(packsPage(page).locator('.rd-lead p')).toHaveText('No pack has been heard from yet.')
})

/** One receiver's entry in the machine's credentials file, as it is written to disk. */
interface StoredEntry {
  password: string
  encrypted: boolean
  fingerprint?: string
  serial?: string
}

/**
 * A receiver let in and the show saved with it, so a relaunch can open the same show: what the
 * machine wrote for it, and where. The source's id is the one key of the file.
 */
async function savedShowWithReceiver(): Promise<{ showPath: string; stored: string; sourceId: string; written: StoredEntry }> {
  await receiverWithItsPack()
  const showPath = join(mkdtempSync(join(tmpdir(), 'cuerunner-e2e-keychain-')), 'Keychain.cuerunner')
  await answerSaveDialog(app, showPath)
  await fileMenu(page, 'save')
  await expect.poll(() => existsSync(showPath) && readFileSync(showPath, 'utf-8').includes(address())).toBe(true)
  const stored = join(userDataDir, 'ew-dx.json')
  const sources = (JSON.parse(readFileSync(stored, 'utf-8')) as { sources: Record<string, StoredEntry> }).sources
  const [sourceId] = Object.keys(sources)
  return { showPath, stored, sourceId, written: sources[sourceId] }
}

/** Quits, puts this entry in the credentials file as another release or machine left it, and opens the show again. */
async function relaunchWith(saved: { showPath: string; stored: string; sourceId: string }, entry: StoredEntry): Promise<void> {
  await closeApp(app)
  writeFileSync(saved.stored, JSON.stringify({ version: 1, sources: { [saved.sourceId]: entry } }, null, 2))
  ;({ app, page, userDataDir } = await launchApp({
    userDataDir,
    env: { CUERUNNER_TEST_EWDX_ANNOUNCED: JSON.stringify([address()]) }
  }))
  await openFromRecent(page, userDataDir, saved.showPath)
  await goToPage(page, 'Packs')
}

test('a password kept by the release before still lets the receiver in, and one kept now reads in that release', async () => {
  // Up to 0.19.0 the password went through safeStorage's synchronous half, which Electron 46
  // removes; this build uses the asynchronous one. What 0.19.0 wrote has to read back here, or every
  // receiver would ask for its password again after the update. What this build writes has to read
  // in 0.19.0 too, so going back to it (restore-latest) is still a way back. Both are the
  // platform's own keychain, so this is a real-Electron check: on a Linux runner with no keyring
  // both releases keep the password as typed, and the Mac and Windows lanes carry the weight.
  // When Electron 46 arrives the synchronous calls below go, and so does the second half of this.
  test.setTimeout(60_000)
  const saved = await savedShowWithReceiver()
  const { written } = saved
  expect(written.password).not.toBe('')

  const old = await app.evaluate(({ safeStorage }, { entry, password }) => {
    const available = safeStorage.isEncryptionAvailable()
    return {
      backend: process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : process.platform,
      available,
      // How 0.19.0 reads what this build wrote.
      reads: entry.encrypted ? safeStorage.decryptString(Buffer.from(entry.password, 'base64')) : entry.password,
      // What 0.19.0 would have written for the same password on this machine.
      legacy: available ? safeStorage.encryptString(password).toString('base64') : null
    }
  }, { entry: written, password: PASSWORD })
  // Which path this lane took, in its log: the case is only as good as the keychain it ran on.
  const verdict = `${old.backend}, encrypted: ${written.encrypted}`
  test.info().annotations.push({ type: 'keychain', description: verdict })
  console.log(`keychain: ${verdict}`)
  // A Mac has its Keychain and Windows its DPAPI as soon as the app is ready, so these lanes must
  // have taken the encrypted path both ways; were they ever to keep it as typed, this case would
  // have proved nothing where it counts, and it fails rather than passing quietly.
  if (process.platform === 'darwin' || process.platform === 'win32') expect(old.available).toBe(true)

  // This build calls the machine what 0.19.0 called it: protected where it was, and kept as typed,
  // and said so, where it was not.
  expect(written.encrypted).toBe(old.available)
  expect(old.reads).toBe(PASSWORD)

  // The machine as 0.19.0 left it, then this build started on it.
  await relaunchWith(saved, { ...written, password: old.legacy ?? PASSWORD, encrypted: old.legacy !== null })

  // The receiver refuses a wrong password by name, so a receiver that answers is one that was
  // sent the password 0.19.0 kept.
  const row = receiverRow(page, BY_HAND)
  await expect(lampOf(row)).toHaveAttribute('data-level', 'ok', { timeout: 20_000 })
  await expect(packCard(page, '37').locator('.rd-pk-batt')).toHaveText('76%')
  await row.click()
  const opened = sheet(page, BY_HAND)
  await expect(opened.locator('.rd-pk-held')).toContainText('This computer holds its password.')
  await expect(opened.locator('.rd-pk-verdict')).toHaveCount(0)
})

test('a password this computer cannot unlock is no password, said on its lamp, and the sheet asks for it again', async () => {
  // A credentials file carried from another computer, or another user's: the entry is there and
  // locked with a keychain that is not this one.
  test.setTimeout(60_000)
  const saved = await savedShowWithReceiver()
  await relaunchWith(saved, { ...saved.written, password: Buffer.from('locked elsewhere').toString('base64'), encrypted: true })

  // Not a receiver still being set up, which waits quietly: one given a password that is no use
  // here is not being watched, and the lamp says so.
  const row = receiverRow(page, BY_HAND)
  await expect(lampOf(row)).toHaveAttribute('data-level', 'broken', { timeout: 20_000 })
  await expect(row).toContainText('It needs its password.')
  await expect(packCards(page)).toHaveCount(0)

  // Entering it again is the way back: the receiver lets it in, and nothing else needs doing.
  await row.click()
  const opened = sheet(page, BY_HAND)
  await expect(opened.locator('.rd-pk-verdict')).toHaveText('It needs its password.')
  await enterPassword(opened)
  await closeSheet(opened)
  await expect(lampOf(row)).toHaveAttribute('data-level', 'ok', { timeout: 20_000 })
  await expect(packCard(page, '37').locator('.rd-pk-batt')).toHaveText('76%')
})

test('a receiver that goes away is reported, and comes back by itself', async () => {
  // An outage has to outlast a poll to be reported, and the way back is the client's own retry.
  test.setTimeout(60_000)
  const opened = await addReceiver()
  await enterPassword(opened)
  await closeSheet(opened)
  const row = receiverRow(page, BY_HAND)
  await expect(lampOf(row)).toHaveAttribute('data-level', 'ok')

  // A receiver that is down, not one that blinked: the client reopens a dropped session in
  // about a second, quicker than a poll can notice, and that is as it should be. Stalled, it
  // cannot answer, so the outage outlasts the poll and has to be reported.
  receiver.stall(true)
  receiver.dropStreams()
  await expect(lampOf(row)).toHaveAttribute('data-level', 'broken', { timeout: 20_000 })
  await expect(row).toContainText(/Connection lost|did not answer/)

  // It comes back by itself: no restart, no re-entering the password.
  receiver.stall(false)
  await expect(lampOf(row)).toHaveAttribute('data-level', 'ok', { timeout: 30_000 })
  await expect(row).not.toContainText(/Connection lost|did not answer/)
})

test('a receiver on the network is found when looked for, added in one press, and shown without a list', async () => {
  await goToPage(page, 'Packs')
  await packsPage(page).getByRole('button', { name: 'Look for receivers', exact: true }).click()

  // Nobody typed an address: the receiver is offered by the model it identified itself as.
  const found = packsPage(page).locator('.rd-row').filter({ hasText: 'Found a' })
  await expect(found).toHaveCount(1)
  await expect(found).toContainText(FOUND)
  await expect(found).toContainText('127.0.0.1')

  await found.getByRole('button', { name: 'Add', exact: true }).click()

  // It is a receiver of the show now and no longer offered; its sheet is open, and the cursor
  // is where the one missing thing goes.
  const opened = sheet(page, FOUND)
  await expect(opened.locator('.rd-pk-sentence')).toContainText(`${FOUND} is a Sennheiser EW-DX receiver at 127.0.0.1:`)
  await expect(opened.getByLabel('Receiver password')).toBeFocused()

  await page.keyboard.type(PASSWORD)
  await page.keyboard.press('Enter')
  await expect(opened.locator('.rd-pk-held')).toContainText('This computer holds its password.')
  await closeSheet(opened)
  await expect(packsPage(page).locator('.rd-row').filter({ hasText: 'Found a' })).toHaveCount(0)
  await expect(lampOf(receiverRow(page, FOUND))).toHaveAttribute('data-level', 'ok')

  // No list was entered, and the page is not empty: a reporting channel shows by itself.
  const card = packCard(page, '37')
  await expect(card.locator('.rd-pk-batt')).toHaveText('76%')
  await expect(card).toHaveAttribute('data-listed', 'false')
  await expect(packsPage(page).getByRole('heading', { name: 'No packs yet' })).toHaveCount(0)
})

test('a machine with nothing configured has nothing to say about wireless, and looks for nothing until asked', async () => {
  // No receiver, no list: the wireless service is off, nothing is on the page but how to start,
  // and no alarm has been raised about a receiver nobody asked it to watch.
  await goToPage(page, 'Packs')
  await expect(packsPage(page).getByRole('heading', { name: 'No packs yet' })).toBeVisible()
  await expect(packCards(page)).toHaveCount(0)
  await expect(packAlarms(page)).toHaveCount(0)

  await openActivity(page)
  // Whatever else this desk has to say, none of it is about a radio mic or its receiver.
  await expect(page.locator('.rd-page[data-page="activity"] .rd-lead')).toBeVisible()
  await expect(page.locator('.rd-page[data-page="activity"]')).not.toContainText(/Mic packs|EW-DX|receiver/i)
  // The receiver the harness announced was not looked for, so it was not added or logged into:
  // the page being open is not a reason to go on the network.
  await goToPage(page, 'Packs')
  expect(receiver.requests).toEqual([])
  expect(receiver.sawCredentials()).toBe(false)

  // Asked, it looks: the receiver is asked who it is, and is still not logged into.
  await packsPage(page).getByRole('button', { name: 'Look for receivers', exact: true }).click()
  await expect(packsPage(page).locator('.rd-row').filter({ hasText: 'Found a' })).toHaveCount(1)
  expect(receiver.requests.length).toBeGreaterThan(0)
  expect(receiver.sawCredentials()).toBe(false)
})

/** Looks for the announced receiver, adds it and lets it in. Gives back its sheet, still open. */
async function addFoundReceiver(): Promise<Locator> {
  await goToPage(page, 'Packs')
  await packsPage(page).getByRole('button', { name: 'Look for receivers', exact: true }).click()
  await packsPage(page).locator('.rd-row').filter({ hasText: 'Found a' }).getByRole('button', { name: 'Add', exact: true }).click()
  const opened = sheet(page, FOUND)
  await expect(opened.getByLabel('Receiver password')).toBeFocused()
  await page.keyboard.type(PASSWORD)
  await page.keyboard.press('Enter')
  await expect(opened.locator('.rd-pk-held')).toContainText('This computer holds its password.')
  // Reaching it is how this machine learns which receiver it is.
  await expect(opened.locator('.rd-pk-read')).toContainText(FIXTURE_SERIAL)
  await expect(opened.locator('.rd-pk-verdict')).toHaveCount(0)
  return opened
}

test('a receiver whose address changes is found again by its serial, with nothing touched', async () => {
  test.setTimeout(60_000)
  const opened = await addFoundReceiver()
  const there = moved.origin.replace(/^https:\/\//, '')

  // Its lease changes: nothing answers where it was, and the same unit answers somewhere else.
  await receiver.close()

  // The show still names the old address. The machine looked for the serial, went to the new one,
  // and says so; the receiver is answering again and nobody entered anything.
  await expect(opened.locator('.rd-pk-moved')).toContainText(`It is now at ${there}. The show still says ${address()}.`, {
    timeout: 30_000
  })
  await expect(opened.locator('.rd-pk-verdict')).toHaveCount(0)
  await expect(opened.locator('.rd-pk-sentence')).toContainText(`at ${address()}.`)
  expect(moved.sawCredentials()).toBe(true)

  // The show can be told where it is now, in one press.
  await opened.getByRole('button', { name: 'Use the new address', exact: true }).click()
  await expect(opened.locator('.rd-pk-sentence')).toContainText(`at ${there}.`)
  await expect(opened.locator('.rd-pk-moved')).toHaveCount(0)

  await closeSheet(opened)
  await expect(lampOf(receiverRow(page, FOUND))).toHaveAttribute('data-level', 'ok')
  await expect(packCard(page, '37').locator('.rd-pk-batt')).toHaveText('76%')
})

test('a different receiver at the address is refused before it is sent the password', async () => {
  test.setTimeout(60_000)
  const opened = await addFoundReceiver()
  await closeSheet(opened)
  const row = receiverRow(page, FOUND)
  await expect(lampOf(row)).toHaveAttribute('data-level', 'ok')

  // Somebody else's receiver takes the address: a different serial, on the same certificate.
  // The unit's other address goes first, so that when it stops answering here there is nowhere
  // for the app to find it again: found there for a moment, it would never come back to ask
  // who is at this one.
  await moved.close()
  await receiver.close()
  const stranger = await startFakeReceiver({
    password: PASSWORD,
    port: Number(new URL(receiver.origin).port),
    tls: { key: certificate.key, cert: certificate.cert },
    serial: '0000000099'
  })
  try {
    await expect(row).toContainText('A different receiver answers here', { timeout: 30_000 })
    await expect(lampOf(row)).toHaveAttribute('data-level', 'broken')
    expect(stranger.sawCredentials()).toBe(false)
  } finally {
    await stranger.close()
  }
})
