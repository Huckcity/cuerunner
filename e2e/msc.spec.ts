// MIDI Show Control: a cue that tells the console at the other end of the room to go, and
// a trigger that lets that console's own go fire a cue here.
//
// What this lane holds is the surface and the app's account of itself: the sentence a new
// cue is born saying, which of its words the command in it takes, and what the operator is told
// when the show's desk is one that cannot carry the message. What goes on the wire is the
// integration harness's job (`integration/specs/msc.spec.ts`), which has a desk to say so
// and a peer that answers.
import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { defaultShowSettings } from '../src/shared/show'
import { closeApp, launchApp } from './helpers'
import {
  addClause, addCue, addLine, chooseWord, cuePanel, go, goToPage, lastRan, line, logProblems, openActivity,
  openFromRecent, openWord, press, pressAt, removeLine, selectPress, sentence, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let root: string

/** The desk's own socket: the port an SQ and an Avantis serve MIDI over TCP on. */
const DESK_PORT = 51325
/**
 * Where this lane's desk is: a loopback address of its own rather than 127.0.0.1. The desk's
 * ports are the machine's — an SQ show dials 51326 and 51321 whatever it is pointed at — and
 * the unit job holds 127.0.0.3 and 127.0.0.4, so an address shared with another lane is a show
 * dialling whatever that lane has there.
 */
const DESK_HOST = '127.0.0.8'
/** The cue the show names on the desk's list — the one it sends to, and the one it hears. */
const CUE = '12'

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'cuerunner-msc-'))
  ;({ app, page } = await launchApp())
})

test.afterAll(async () => {
  await closeApp(app)
  fs.rmSync(root, { recursive: true, force: true })
})

/** What the cue panel says when the show's desk cannot carry the command. */
const NO_MIDI_DESK = 'This show’s desk takes OSC, which cannot carry this. Choose a MIDI port for it.'

/**
 * A show whose desk is on its own socket and whose second cue answers that desk's own go.
 *
 * Written as a workspace file rather than typed into the window, as the integration harness
 * writes one: what this case is about is the file being read back (the desk's socket as
 * "host:port", every part of the command) rather than the setting being made.
 */
function writeTriggerShow(): string {
  const showPath = path.join(root, 'Show Control Triggers.cuerunner')
  // Every section this build declares, then what this show says about them: the load funnel
  // refuses a settings object that leaves one out, so a fixture carrying a hand-picked few
  // would be a file this build cannot read at all.
  const settings = defaultShowSettings()
  fs.writeFileSync(showPath, `${JSON.stringify({
    version: 1,
    id: 'w-msc-e2e',
    name: 'Show Control Triggers',
    createdAt: '2026-01-01T00:00:00.000Z',
    audioSettings: { outputDeviceId: 'default' },
    midiSettings: { outputPortName: '' },
    showSettings: {
      ...settings,
      desk: {
        ...settings.desk,
        kind: 'midi-tcp',
        profile: 'sq',
        midiPort: '',
        midiChannel: 1,
        host: DESK_HOST,
        port: 8000,
        tcpPort: DESK_PORT,
        address: '/dca/{n}/on'
      }
    },
    cues: [
      {
        id: 'm-1',
        number: '1',
        name: 'LX Go',
        type: 'msc',
        colorLabel: 'none',
        parentId: null,
        preWait: 0,
        postWait: 0,
        timelineOffset: 0,
        duration: 0,
        advance: 'none',
        isArmed: true,
        notes: '',
        command: 'go',
        format: 'all',
        deviceId: 127,
        cueNumber: CUE,
        cueList: '',
        destination: 'desk',
        portName: ''
      },
      {
        id: 'w-1',
        number: '2',
        name: 'Desk called a cue',
        type: 'wait',
        colorLabel: 'none',
        parentId: null,
        preWait: 0,
        postWait: 0,
        timelineOffset: 0,
        duration: 200,
        advance: 'none',
        isArmed: true,
        notes: '',
        triggers: [
          {
            // The desk's own socket, reported the way the desk service names it.
            id: 't-msc',
            kind: 'msc',
            device: `${DESK_HOST}:${DESK_PORT}`,
            deviceId: 127,
            format: 'all',
            command: 'go',
            cueNumber: CUE,
            cueList: ''
          }
        ]
      }
    ]
  }, null, 2)}\n`)

  return showPath
}

test('a new Show control cue is born addressed to whoever is listening', async () => {
  await addCue(page, 'Show control')

  // The cue that was just added is the one the panel is on, and it says the whole command:
  // who is told, what, and which of that desk's cues. Left unnamed, the cue is the desk's
  // next one, which is what the word says where the operator leaves it.
  await expect(sentence(page)).toHaveText('Tell the show’s desk to GO its next cue. Then wait for GO.')
  // A cue number this app has nothing to check against, so it is typed rather than picked.
  const editor = await openWord(word(sentence(page), 'its next cue'))
  await expect(editor.locator('input')).toHaveValue('')
  await expect(editor.locator('input')).toHaveAttribute('placeholder', 'Empty is its next cue')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  // The all-call and the all-types, which is the pair a desk's own document writes for
  // "go, whoever is listening": a cue nobody has addressed yet still reaches the console
  // in the room. It is not said until somebody asks to address one desk, and then it reads
  // as what the cue already was.
  await expect(line(page, /It is addressed to/)).toHaveCount(0)
  await addLine(page, 'Address one desk')
  await expect(wordEditor(page).locator('input')).toHaveValue('127')
  await page.keyboard.press('Escape')
  await expect(line(page, /It is addressed to/))
    .toHaveText('It is addressed to every kind of gear with device ID 127, which is everyone.')
  await removeLine(line(page, /It is addressed to/))

  // The show's desk is an OSC one, and the panel says so while the cue is being set up
  // rather than when GO is pressed.
  await expect(line(page, /This show’s desk/)).toHaveText(NO_MIDI_DESK)
})

test('a command that carries no cue data is not offered any', async () => {
  // GO names a cue, and so can name the desk's list it is on.
  await typeWord(word(sentence(page), 'its next cue'), '12')
  await expect(sentence(page)).toContainText('Tell the show’s desk to GO cue 12.')
  await addClause(page, 'A cue list on that desk')
  await page.keyboard.press('Escape')

  // LOAD names a cue the way GO does: the desk is told which of its cues to arm.
  await chooseWord(word(sentence(page), 'GO'), 'LOAD')
  await expect(sentence(page)).toContainText('Tell the show’s desk to LOAD cue 12.')
  const plus = await openWord(sentence(page).locator('.rd-tok-add'))
  await expect(plus.getByRole('button', { name: 'A cue list on that desk' })).toBeVisible()
  await page.keyboard.press('Escape')

  // RESET takes none (the specification gives that command no data), so the words for a
  // cue and its list are not said, rather than being said and then dropped on the way out.
  await chooseWord(word(sentence(page), 'LOAD'), 'RESET')
  await expect(sentence(page)).toContainText('Tell the show’s desk to RESET.')
  const plusOnReset = await openWord(sentence(page).locator('.rd-tok-add'))
  await expect(plusOnReset.getByRole('button', { name: 'A delay first' })).toBeVisible()
  await expect(plusOnReset.getByRole('button', { name: 'A cue list on that desk' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // And back: which words a cue has is its command's business, not how far this session
  // happens to have walked, and the cue data itself is still where it was.
  await chooseWord(word(sentence(page), 'RESET'), 'GO')
  await expect(sentence(page)).toContainText('Tell the show’s desk to GO cue 12.')
  await typeWord(word(sentence(page), '12'), '')
  await expect(sentence(page)).toHaveText('Tell the show’s desk to GO its next cue. Then wait for GO.')
})

test('a cue pointed at a MIDI port says the port it goes out on', async () => {
  // A show has already been pointed at a desk, so that is where a new cue's command goes
  // until the operator says the console is on a cable of this machine's instead.
  const who = await openWord(word(sentence(page), 'the show’s desk'))
  const desk = who.getByRole('button', { name: /^The show’s desk/ })
  await expect(desk).toHaveAttribute('data-on', 'true')
  // The choice says why it is the wrong one for this show, before it is made.
  await expect(desk).toContainText('This show’s desk takes OSC, which cannot carry this')

  // A port by name: the console is on an interface that is not plugged in today.
  await who.getByRole('textbox', { name: 'Port name' }).fill('Console')
  await who.getByRole('textbox', { name: 'Port name' }).press('Enter')
  await expect(sentence(page)).toHaveText('Tell the desk on Console to GO its next cue. Then wait for GO.')
  // Nothing about the show's desk is in the way of a cue that does not use it.
  await expect(line(page, /This show’s desk/)).toHaveCount(0)
  const again = await openWord(word(sentence(page), /^the desk on Console$/))
  await expect(again.getByRole('button', { name: /^Console/ })).toContainText('not connected')
  await expect(again.getByRole('button', { name: /^Console/ })).toHaveAttribute('data-on', 'true')

  // The show's own MIDI port is the other answer, and none is chosen on this machine.
  await again.getByRole('button', { name: /^The show’s MIDI port/ }).click()
  await expect(sentence(page)).toHaveText('Tell the desk on a MIDI port to choose to GO its next cue. Then wait for GO.')

  await chooseWord(word(sentence(page), /^the desk on/), /^The show’s desk/)
  await expect(sentence(page)).toHaveText('Tell the show’s desk to GO its next cue. Then wait for GO.')
  await expect(line(page, /This show’s desk/)).toHaveText(NO_MIDI_DESK)
})

test('a command at a desk that cannot take it says so in the log', async () => {
  // The desk this show drives is an OSC one, and an address is not a MIDI message: there
  // is no honest way to put a show control command on that connection, and a run that
  // reported a send it did not make would be the operator's problem at the worst moment.
  await selectPress(pressAt(page, 0))
  await go(page, 'key')

  await openActivity(page)
  const refusal = logProblems(page).filter({
    hasText: 'the show’s desk is driven over OSC, which does not carry MIDI Show Control'
  })
  await expect(refusal).toHaveCount(1)
  // The line names the cue that refused, so it reads as this cue's and not as the show
  // saying something in general.
  await expect(refusal.locator('b')).toHaveText('1 Show control')

  // And the cue's own readout says the same, rather than the run having gone quietly. GO
  // hands the selection on and there is no cue after this one to hand it to, so the cue
  // is picked up again to read it.
  await goToPage(page, 'Order')
  await expect(pressAt(page, 0)).toHaveAttribute('data-failed', 'true')
  await selectPress(pressAt(page, 0))
  await expect(lastRan(page)).toHaveAttribute('data-failed', 'true')
  await expect(lastRan(page)).toContainText(
    'and it failed: the show’s desk is driven over OSC, which does not carry MIDI Show Control.'
  )

  // Sent by hand to try the connection, it is refused in the same words, beside the button.
  await cuePanel(page).getByRole('button', { name: 'Send it now' }).click()
  await expect(cuePanel(page).locator('.rd-sends-now [role="status"]'))
    .toHaveText('Not sent: the show’s desk is driven over OSC, which does not carry MIDI Show Control')
})

test('a show file’s own Show Control trigger reads back under its cue', async () => {
  const showPath = writeTriggerShow()
  const userDataDir = path.join(root, 'userdata')
  fs.mkdirSync(userDataDir, { recursive: true })

  // A fresh instance with a fresh profile: the trigger has to be the file's, not
  // something this machine learned by watching the desk earlier in the run.
  await closeApp(app)
  ;({ app, page } = await launchApp({ userDataDir }))
  await openFromRecent(page, userDataDir, showPath)

  // The cue the desk's own go answers to, rather than the cue that tells the desk to go.
  await selectPress(press(page, 'Desk called a cue'))

  // What the trigger reads as: the address it arrives from (the desk's own socket, as the
  // desk service names it), the command it answers and the cue it names.
  await expect(line(page, /^Also fires when/)).toHaveText(
    `Also fires when ${DESK_HOST}:${DESK_PORT} sends the show control command Go for everything to device 127, naming cue ${CUE} in no list.`
  )

  // And the cue that tells that desk to go is at a desk that takes MIDI: nothing is in its way.
  await selectPress(press(page, 'LX Go'))
  await expect(sentence(page)).toHaveText(`Tell the show’s desk to GO cue ${CUE}. Then wait for GO.`)
  await expect(line(page, /This show/)).toHaveCount(0)
})
