// The remote: the transport run from a tablet or a console over OSC, in CueRunner's own
// namespace and in QLab's, on the port the show already listens on. The whole path is the
// one exercised: a datagram lands on the socket, reaches the window, and the show moves.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, launchApp, sendOsc } from './helpers'
import {
  addCue, chooseWord, closeSheet, expectRunning, expectSelected, logAbout, logLine, openActivity, openSetup, openWord,
  oscPortOfItsOwn, pressNumbered, presses, runningPresses, selectPress, sentence, standby, transport, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page
let port: number

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  port = await oscPortOfItsOwn(page)
})

test.afterEach(async () => {
  await closeApp(app)
})

/** Three wait cues, long enough to be seen running, with the show standing on the first. */
async function threeWaits(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await addCue(page, 'Wait')
    await typeWord(word(sentence(page), '2s'), 30)
  }
  await expect(presses(page)).toHaveCount(3)
  await selectPress(pressNumbered(page, '1'))
}

/** What came in over OSC, as Activity writes it: the address and who sent it. */
function heard(address: string): Locator {
  return logAbout(page, 'Remote control').filter({ hasText: `${address} from 127.0.0.1` })
}

/**
 * A changed OSC setting restarts the listener, and a datagram sent while it rebinds is lost,
 * which would make "nothing happened" prove nothing. So a probe is sent until Activity has
 * heard one: the listener is up, and what is sent after it is heard or refused on its merits.
 */
async function untilHeard(): Promise<void> {
  await openActivity(page)
  await expect.poll(async () => {
    await sendOsc(port, '/probe/listening')
    return heard('/probe/listening').count()
  }).toBeGreaterThan(0)
}

test('a QLab remote’s /go fires the cue the show stands on and moves the selection on', async () => {
  await threeWaits()

  await sendOsc(port, '/go')

  await expectRunning(pressNumbered(page, '1'))
  await expectSelected(pressNumbered(page, '2'))
  await expectRunning(pressNumbered(page, '2'), false)

  // The log says who pressed GO, so a remote press reads differently from the operator's.
  await openActivity(page)
  await expect(logLine(page, 'GO from OSC /go from 127.0.0.1')).toHaveCount(1)
})

test('/cue/{n}/start fires that cue where it is, and /stop stops everything', async () => {
  await threeWaits()

  await sendOsc(port, '/workspace/ANY-ID/cue/3/start')
  await expectRunning(pressNumbered(page, '3'))
  // The selection is the operator's: firing a cue by number does not move it.
  await expectSelected(pressNumbered(page, '1'))
  await expect(standby(page)).toHaveText('1 Wait')

  await sendOsc(port, '/cuerunner/stop')
  await expectRunning(pressNumbered(page, '3'), false)
  await expect(transport(page)).toHaveAttribute('data-running', '0')
})

test('next, previous and /select/{n} move the selection without firing anything', async () => {
  await threeWaits()

  await sendOsc(port, '/select/next')
  await expectSelected(pressNumbered(page, '2'))
  // A different address, so the repeat guard does not take it for the same press twice.
  await sendOsc(port, '/playhead/next')
  await expectSelected(pressNumbered(page, '3'))
  await sendOsc(port, '/select/previous')
  await expectSelected(pressNumbered(page, '2'))
  await sendOsc(port, '/select/1')
  await expectSelected(pressNumbered(page, '1'))
  // GO follows the selection a remote moved.
  await expect(standby(page)).toHaveText('1 Wait')

  await expect(runningPresses(page)).toHaveCount(0)
})

test('with the remote turned off the transport is deaf to it', async () => {
  await threeWaits()
  const remote = await openSetup(page, 'Remote control')
  const runs = remote.locator('.rd-row').filter({ hasText: 'run the show' })
  await chooseWord(word(runs, 'can'), 'Cannot run the show')
  await expect(runs).toContainText('A remote cannot run the show: GO, Stop and cues by number.')
  await closeSheet(remote)
  await untilHeard()

  await sendOsc(port, '/go')
  // The datagram arrived, Activity shows it, and it moved nothing.
  await expect(heard('/go')).toHaveCount(1)
  await expect(transport(page)).toHaveAttribute('data-running', '0')
  await expect(standby(page)).toHaveText('1 Wait')
  await expect(logLine(page, /GO from OSC/)).toHaveCount(0)
})

test('a sender off the allow list is not heard at all, and is named once', async () => {
  await threeWaits()
  const remote = await openSetup(page, 'Remote control')
  const orders = remote.locator('.rd-row').filter({ hasText: 'It takes orders from' })
  // An entry that is not an address is refused where it was typed, and nothing is written.
  const editor = await openWord(word(orders, 'anyone'))
  const field = editor.locator('input')
  await field.fill('the lighting desk')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(editor).toContainText('“the” is not an address or a range like 10.0.0.0/24.')
  // The spec's datagrams come from 127.0.0.1; this list names someone else.
  await field.fill('10.99.0.0/16')
  await field.press('Enter')
  await expect(orders).toHaveText('It takes orders from 10.99.0.0/16.')
  await closeSheet(remote)

  // The refusal is what says the listener is up and turned this sender away.
  await openActivity(page)
  const refusal = logLine(page, 'ignored 127.0.0.1, which is not on the allow list')
  await expect.poll(async () => {
    await sendOsc(port, '/go')
    return refusal.count()
  }).toBeGreaterThan(0)
  await sendOsc(port, '/go')
  await sendOsc(port, '/go')

  // The list is opened to this machine again, and a probe is sent until one is heard: by
  // then everything sent before it has been dealt with, and none of it was heard or ran.
  const again = await openSetup(page, 'Remote control')
  await typeWord(word(again.locator('.rd-row').filter({ hasText: 'It takes orders from' }), '10.99.0.0/16'), '127.0.0.1')
  await closeSheet(again)
  await untilHeard()

  // Named once, however many datagrams were turned away: one line, and no count on it.
  await expect(refusal).toHaveCount(1)
  await expect(refusal.locator('em')).toHaveCount(0)
  await expect(heard('/go')).toHaveCount(0)
  await expect(logLine(page, /GO from OSC/)).toHaveCount(0)
  await expect(transport(page)).toHaveAttribute('data-running', '0')
  await expect(standby(page)).toHaveText('1 Wait')
})
