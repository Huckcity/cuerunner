// The desk a show drives over its own MIDI socket: an SQ or an Avantis on 51325.
//
// What this lane holds is the surface and the app's own account of the connection: the
// sentence about the desk on the Mics page and the sheet behind it, a show read back from a
// file written before the kind existed, and what the operator is told when nobody is at the
// other end. What goes on the wire is the integration harness's job
// (`integration/specs/desk-*.spec.ts`), which has a desk to say so and a peer that answers.
import { test, expect } from '@playwright/test'
import type { ElectronApplication, Locator, Page } from '@playwright/test'
import fs from 'fs'
import net from 'net'
import os from 'os'
import path from 'path'
import { buildDeskShow, closeApp, launchApp, openFromRecent, pointDeskAtTcp } from './helpers'
import {
  addScene, chooseDesk, dcaWord, deskSentence, micsNote, micsPage, nameMics, openDesk, sceneHead, sendScene, setMic,
  sheetRow
} from './mics'
import {
  chooseWord, closeSheet, logLines, notice, noticeAct, openActivity, openWord, showName, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  ;({ app, page } = await launchApp())
  // The desk's sentence is on the page once somebody has a mic, and a mic that is on in a
  // scene is where a DCA would be said.
  await nameMics(page, ['Narrator'])
  await addScene(page)
  await setMic(page, 'Narrator', 'Scene 1', true)
})

test.afterAll(async () => {
  await closeApp(app)
})

/** A port with nothing behind it, which is what a desk that is switched off looks like. */
async function deadPort(): Promise<number> {
  const server = net.createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no port')
  const { port } = address
  await new Promise<void>(resolve => server.close(() => resolve()))
  return port
}

/** How the link to a desk on the network stands, as the sentence ends: nothing is at the address these cases use. */
const LINK = '(connecting|not answering|not connected)'

/** The row of the desk's sheet that says which keys on the desk step the scenes. */
function keys(desk: Locator): Locator {
  return sheetRow(desk, 'sends the next scene')
}

/** Gives one of the two keys a mute group: the first word of the row is the key that goes on, the second the one that goes back. */
async function giveKey(desk: Locator, which: 'next' | 'before', group: number): Promise<void> {
  const editor = await openWord(keys(desk).locator('.rd-tok').nth(which === 'next' ? 0 : 1))
  await editor.getByRole('button', { name: `Mute group ${group}`, exact: true }).click()
  await expect(wordEditor(page)).toHaveCount(0)
}

test('the desk’s sentence takes an address, and says how the link to it stands', async () => {
  // A change of desk restarts the desk's services; the default 20 s is the wrong budget for
  // a case that walks the sentence and the sheet.
  test.setTimeout(60_000)

  // A desk that takes notes is reached through a MIDI port until it is said to be on the
  // network, and a new show's desk is this computer.
  await chooseDesk(page, 'A desk that takes MIDI notes')
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes MIDI notes through a MIDI port, no port chosen yet.')
  await chooseWord(word(deskSentence(page), 'through a MIDI port'), 'Over the network')
  await expect(deskSentence(page)).toHaveText(new RegExp(`^Mics are sent to a desk that takes MIDI notes over the network at this computer, ${LINK}\\.$`))

  // The port is the one both ranges serve their MIDI on, and the channel the one they come
  // set to: the two things an operator should not have to look up.
  const desk = await openDesk(page)
  await expect(sheetRow(desk, 'It listens on port')).toContainText('It listens on port 51325 and MIDI channel 1.')
  // What a desk that takes notes is sent is said where its port is.
  await expect(sheetRow(desk, 'It listens on port').locator('small'))
    .toHaveText('Mic 1 is note 1, mic 2 is note 2 and so on. Note on turns a mic on and note off turns it off.')
  await closeSheet(desk)

  // An address nobody typed is a desk nobody can reach, and the sentence says that rather
  // than how a link that cannot be made is doing.
  const editor = await openWord(word(deskSentence(page), 'this computer'))
  await editor.locator('input').fill('')
  await editor.locator('input').press('Enter')
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes MIDI notes over the network at an address not typed yet.')
  await expect(micsPage(page).locator('.rd-lead .rd-lampdot')).toHaveAttribute('data-level', 'look')

  await typeWord(word(deskSentence(page), 'an address not typed yet'), '10.0.0.5')
  await expect(deskSentence(page)).toHaveText(new RegExp(`^Mics are sent to a desk that takes MIDI notes over the network at 10\\.0\\.0\\.5, ${LINK}\\.$`))
})

test('the desk is called by its own name, and its sheet holds what that desk is told', async () => {
  test.setTimeout(60_000)

  // The same show, three desks. What changes is what the desk can be told, which is the
  // difference between a scene that moves it and one it ignores, so the page shows which is
  // in force rather than leaving it to the wire.
  // An SQ on the network is told each mic's DCA as well as whether it is on: the DCA is said
  // beside the mic, and the sheet, under the desk's own name, has the DCAs to set up.
  await chooseDesk(page, 'Allen & Heath SQ')
  await expect(deskSentence(page)).toHaveText(new RegExp(`^Mics are sent to an Allen & Heath SQ over the network at 10\\.0\\.0\\.5, ${LINK}\\.$`))
  await expect(dcaWord(page, 'Narrator', 'Scene 1')).toHaveText('DCA 1')
  let desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Allen & Heath SQ' })).toBeVisible()
  await expect(sheetRow(desk, 'It listens on port')).toContainText('It listens on port 51325 and MIDI channel 1.')
  // What this desk is told is said where its port is, as it is for a desk that takes notes.
  await expect(sheetRow(desk, 'It listens on port').locator('small')).toHaveText('It is told each mic on or off, and the DCA each mic is on.')
  // It has eight DCAs, so the show is given those and offered no more.
  await expect(sheetRow(desk, 'Mics are put on')).toContainText('Mics are put on 8 of its DCAs.')
  let editor = await openWord(sheetRow(desk, 'Mics are put on').locator('.rd-tok'))
  await expect(editor.locator('.rd-mx-nums button')).toHaveCount(9)
  await page.keyboard.press('Escape')
  await closeSheet(desk)

  // An Avantis is told the same things and has sixteen, which is more than a show holds: all
  // twelve of the show's are offered.
  await chooseDesk(page, 'Allen & Heath Avantis')
  await expect(dcaWord(page, 'Narrator', 'Scene 1')).toHaveText('DCA 1')
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Allen & Heath Avantis' })).toBeVisible()
  editor = await openWord(sheetRow(desk, 'Mics are put on').locator('.rd-tok'))
  await expect(editor.locator('.rd-mx-nums button')).toHaveCount(13)
  await expect(editor.getByRole('button', { name: '12 DCAs', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await closeSheet(desk)

  // A desk that takes a note on and a note off is told nothing else: no DCA is said in the
  // grid, and its sheet has none to set up.
  await chooseDesk(page, 'A desk that takes MIDI notes')
  await expect(micsPage(page).locator('.rd-mx-dca')).toHaveCount(0)
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'The desk' })).toBeVisible()
  await expect(desk.getByRole('heading', { name: 'DCAs' })).toHaveCount(0)
  await expect(sheetRow(desk, 'It listens on port').locator('small'))
    .toHaveText('Mic 1 is note 1, mic 2 is note 2 and so on. Note on turns a mic on and note off turns it off.')
  await closeSheet(desk)
})

test('the desk’s own keys are given by mute group, and only on a desk that has them', async () => {
  test.setTimeout(60_000)

  // The desk this show drives takes a note on and a note off and has no mute groups, so there
  // is no key to give and the sheet has no such part.
  await chooseDesk(page, 'A desk that takes MIDI notes')
  let desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Keys on the desk' })).toHaveCount(0)
  await closeSheet(desk)

  // An SQ is told which of its mute groups the operator's keys are. Nothing else is set up
  // anywhere: the group is given to a key at the desk, and the message the key makes the desk
  // send is what the show listens to. What the keys move is said in the same sentence.
  await chooseDesk(page, 'Allen & Heath SQ')
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Keys on the desk' })).toBeVisible()
  await expect(keys(desk)).toHaveText('No key sends the next scene and no key the one before.')

  await giveKey(desk, 'next', 5)
  await giveKey(desk, 'before', 6)
  await expect(keys(desk)).toHaveText('Mute group 5 sends the next scene and mute group 6 the one before.')

  // One group cannot be both: the row says so rather than leaving a show that steps forward
  // and back on the same press.
  await giveKey(desk, 'before', 5)
  await expect(keys(desk).locator('small')).toHaveText('One mute group cannot be both keys.')
  await giveKey(desk, 'before', 6)
  await expect(keys(desk).locator('small')).toHaveCount(0)

  // A key can be taken back off its group.
  const editor = await openWord(keys(desk).locator('.rd-tok').nth(1))
  await editor.getByRole('button', { name: 'No mute group', exact: true }).click()
  await expect(keys(desk)).toHaveText('Mute group 5 sends the next scene and no key the one before.')
  await closeSheet(desk)

  await chooseDesk(page, 'A desk that takes MIDI notes')
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Keys on the desk' })).toHaveCount(0)
  await closeSheet(desk)
})

test('the desk’s own note keys are given beside the groups, on the desk that sends them', async () => {
  test.setTimeout(60_000)

  await chooseDesk(page, 'Allen & Heath SQ')
  let desk = await openDesk(page)
  await giveKey(desk, 'next', 5)
  await giveKey(desk, 'before', 6)

  // An SQ's soft key set to MIDI Note transmits while it is held, which is a key that does
  // not stay lit. What it is for and the SQ's own note range are said where the number is typed.
  let editor = await openWord(keys(desk).locator('.rd-tok').first())
  await expect(editor.getByRole('spinbutton', { name: 'MIDI note', exact: true })).toHaveValue('')
  await expect(editor).toContainText('For a soft key set to MIDI Note, which does not stay lit. An SQ’s soft keys send 48 to 63.')
  await expect(editor).toContainText('The mute group the key is given at the desk.')

  // The number is the desk's own setting, typed and kept as the word is left. It is written
  // beside the group rather than over it: the two routes share one row and one show, so what
  // the groups were is what they still are.
  await editor.getByRole('spinbutton', { name: 'MIDI note', exact: true }).fill('48')
  await page.keyboard.press('Enter')
  await expect(wordEditor(page)).toHaveCount(0)
  await typeWord(keys(desk).locator('.rd-tok').nth(1), 49)
  await expect(keys(desk)).toHaveText('Mute group 5 or note 48 sends the next scene and mute group 6 or note 49 the one before.')

  // One note cannot be both: the row says so rather than leaving a show that steps forward
  // and back on the same press.
  await typeWord(keys(desk).locator('.rd-tok').nth(1), 48)
  await expect(keys(desk).locator('small')).toHaveText('One note cannot be both keys.')

  // A number outside the MIDI range cannot be kept: the last note there is, is.
  await typeWord(keys(desk).locator('.rd-tok').first(), 128)
  await expect(keys(desk)).toContainText('Mute group 5 or note 127 sends the next scene')
  await expect(keys(desk).locator('small')).toHaveCount(0)
  await closeSheet(desk)

  // A desk whose own mute groups are notes keeps the groups only: the route is not offered
  // where the app's own mutes are notes and a read could be its own echo.
  await chooseDesk(page, 'Allen & Heath Avantis')
  desk = await openDesk(page)
  await expect(keys(desk)).toHaveText('Mute group 5 sends the next scene and mute group 6 the one before.')
  editor = await openWord(keys(desk).locator('.rd-tok').first())
  await expect(editor.getByRole('button', { name: 'Mute group 5', exact: true })).toBeVisible()
  await expect(editor.getByRole('spinbutton')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // An Avantis reads its keys four MIDI channels above its own, so a channel that leaves no
  // room for that has no keys, and the sheet says the mics are still sent.
  await chooseWord(sheetRow(desk, 'It listens on port').locator('.rd-tok').nth(1), 'MIDI channel 13')
  await expect(keys(desk)).toHaveCount(0)
  await expect(desk).toContainText('An Avantis reads its keys four MIDI channels above its own, and channel 13 leaves none. Mics are still sent.')
  await chooseWord(sheetRow(desk, 'It listens on port').locator('.rd-tok').nth(1), 'MIDI channel 1')
  await expect(keys(desk)).toHaveCount(1)
  await closeSheet(desk)

  // The notes were the SQ's and are still the show's: back on an SQ they are as they were left.
  await chooseDesk(page, 'Allen & Heath SQ')
  desk = await openDesk(page)
  await expect(keys(desk)).toHaveText('Mute group 5 or note 127 sends the next scene and mute group 6 or note 48 the one before.')
  await closeSheet(desk)
})

test('a show whose settings carry one section and not the rest is refused, and says which', async () => {
  // A file written before the show's settings had every section this build declares: a desk
  // and nothing else. The load refuses it, naming the file and the section it is missing,
  // rather than filling the others in and handing the window a show nobody wrote.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-desk-tcp-'))
  const showPath = path.join(root, 'Socket Show.cuerunner')
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-socket',
    name: 'Socket Show',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    showSettings: {
      desk: {
        kind: 'midi-tcp',
        midiPort: '',
        midiChannel: 1,
        host: '10.0.0.5',
        port: 8000,
        address: '/dca/{n}/on'
      }
    },
    cues: []
  }, null, 2)}\n`)
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })

  await closeApp(app)
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)

  const refusal = notice(page, 'failure')
  await expect(refusal).toBeVisible()
  await expect(refusal).toContainText('Could not open')
  // The file, and the fact: the section this build writes that the file has not got.
  await expect(refusal).toContainText(showPath)
  await expect(refusal).toContainText('settings have no oscIn section')
  // Nothing half-read reached the window: the session is still the show it had.
  await expect(showName(page)).not.toContainText('Socket Show')
  // The notice goes before the next case drives the same window: it is the operator's to
  // put away.
  await noticeAct(page, 'OK').click()
  await expect(notice(page, 'failure')).toHaveCount(0)
})

test('a scene sent to a desk that is not there says so, and the show carries on', async () => {
  test.setTimeout(60_000)
  const port = await deadPort()
  await buildDeskShow(page, port, pointDeskAtTcp)

  await sendScene(sceneHead(page, 'Scene 1'))

  // The desk was dialled and refused, and the operator is told where they pressed, with the
  // address that did not answer, because that is what they would have to chase.
  await expect(micsNote(page)).toContainText('The desk did not take Scene 1.')
  await expect(micsNote(page)).toContainText(`127.0.0.1:${port}`)

  // And the show is still a show: the scene is still there to send, and a send after a failed
  // one is answered the same way rather than the app having given up on the desk.
  await micsNote(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(micsNote(page)).toHaveCount(0)
  await expect(sceneHead(page, 'Scene 1').locator('.rd-mx-send')).toBeEnabled()
  await sendScene(sceneHead(page, 'Scene 1'))
  await expect(micsNote(page)).toContainText('The desk did not take Scene 1.')

  // Both are in the log, as problems, for whoever reads the night back.
  await openActivity(page)
  // The desk is named there once, among what needs a look, with the address that refused: its
  // connection and its link are one thing to somebody looking for the desk, and the address an
  // earlier test pointed the desk at is not listed.
  const desks = page.locator('.rd-page[data-page="activity"] .rd-row-say').filter({ hasText: /^Sound desk/ })
  await expect(desks).toHaveCount(1)
  await expect(desks).toContainText('Sound desk is having trouble.')
  await expect(desks.locator('small')).toContainText(`127.0.0.1:${port}`)
  const failed = logLines(page).filter({ hasText: 'Could not reach the desk' })
  await expect(failed.first()).toContainText(`127.0.0.1:${port}`)
  await expect(failed.first()).toHaveAttribute('data-problem', 'true')
  expect(await failed.count()).toBeGreaterThanOrEqual(2)
})
