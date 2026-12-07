// Cuerunner and a sound desk: the show tells the desk's cue list to GO, and the desk's own
// button fires a cue in the show.
//
// The counterpart is `integration/peers/desk.ts`, whose SQ profile reads the specification's
// commands because that range's document says its cue list answers them ("SQ MIDI Protocol",
// firmware V1.6). What is asserted is the desk's view of the wire and the desk's own state,
// never the app's account of itself.
//
// Two things this lane deliberately does *not* hold, because neither is true of the desks:
//
//  - **The desk does not transmit MSC.** Nothing in the SQ's document says it sends a
//    command of its own, and neither range has a GO key: MSC is what the desk is *told*.
//    What a show listens to instead is a control somebody assigned at the desk — a soft key
//    set to "MIDI note On/Off" transmits on a press ("the SQ does not send note on/off
//    messages when a Soft Key is pressed unless the Soft Key is set to a MIDI note on/off
//    function"), and a mute key transmits its mute. The soft key is the case below.
//  - **A mute key is not reachable yet.** Its message is the NRPN sequence the desk's own
//    mutes are, and no trigger kind reads one; `INTEGRATION-HARNESS.md` §7 says so rather
//    than leaving a reader to find out on the night.
import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { startDeskPeer, type DeskPeer } from '../peers/desk'
import { closeApp, launchApp } from '../../e2e/helpers'
import { go, logAbout, logLine, openActivity, openFromRecent, pressAt, presses, selectPress } from '../../e2e/window'
import { MSC_HOST, SOFT_KEY, writeMscShow } from './mscFixture'

/** The cue the show names on the desk's list. */
const CUE = '12'

let app: ElectronApplication
let page: Page
let userDataDir: string
let peer: DeskPeer

/** How many firings the desk's button has caused, as the log at the foot of Activity shows them. */
function firings(): Promise<number> {
  return logLine(page, 'Triggered by MIDI').count()
}

/**
 * Longer than the show's firing window, which this show leaves as a new show has it (300 ms).
 * Two of this file's cases are about that window — a second press inside it, and nothing
 * arriving after it — so the time itself is what they wait on.
 */
const PAST_THE_WINDOW_MS = 400

test.beforeAll(async () => {
  peer = await startDeskPeer({ host: MSC_HOST, profile: 'sq' })
  const show = writeMscShow({ port: peer.port, cue: CUE })
  ;({ app, page, userDataDir } = await launchApp())
  await openFromRecent(page, userDataDir, show)
  // The show is in: the cue that tells the desk, and the cue the desk's key fires.
  await expect(presses(page)).toHaveCount(2)
})

test.afterAll(async () => {
  await closeApp(app)
  await peer.close()
})

test('a show control cue reaches the desk as the command it is', async () => {
  await selectPress(pressAt(page, 0))
  await go(page, 'key')

  await expect.poll(() => peer.received.length).toBeGreaterThan(0)
  // `F0 7F 7F 02 7F 01 31 32 00 F7` — the all-call and the all-types, Go, cue 12 — read by
  // the desk as the command rather than as a run of bytes.
  expect(peer.received[0]).toMatchObject({
    kind: 'msc',
    deviceId: 0x7f,
    format: 0x7f,
    command: 'go',
    cueNumber: CUE,
    cueList: ''
  })
  // And the desk's own list is standing where it was told to: what a cue list does with a
  // GO that names a cue.
  await expect.poll(() => peer.state.cue).toBe(CUE)
})

test('a soft key assigned at the desk fires the cue that answers to it', async () => {
  peer.pressSoftKey(SOFT_KEY)

  // The answering cue's own line in the log, which is the foot of the Activity page.
  await openActivity(page)
  await expect(logAbout(page, '2 Desk pressed a key').filter({
    hasText: `Triggered by MIDI noteOn note ${0x30 + SOFT_KEY - 1} on ch1 from "${MSC_HOST}:${peer.port}"`
  })).toHaveCount(1)
})

test('a key pressed twice in one breath fires once', async () => {
  await openActivity(page)
  // Past the press above: this case is about two presses inside one window, not about the
  // one before them — a first press inside that window would be refused for the right
  // reason and the count below would say nothing.
  await page.waitForTimeout(PAST_THE_WINDOW_MS)
  const before = await firings()

  peer.pressSoftKey(SOFT_KEY)
  peer.pressSoftKey(SOFT_KEY)

  await expect.poll(firings).toBe(before + 1)
  // Past the show's firing window, so a second firing would have arrived by now: this is
  // what makes the count above a statement about the guard rather than about timing.
  await page.waitForTimeout(PAST_THE_WINDOW_MS)
  expect(await firings()).toBe(before + 1)
})

test('a key nobody assigned sends nothing, so nothing fires', async () => {
  await openActivity(page)
  const before = await firings()
  const heard = await logAbout(page, 'MIDI').count()

  // A soft key set to a function — a mute group, say — does not send a note; the peer's
  // SQ sends notes for its keys the way a desk that was set up to does. Key 8 is not the
  // one this show listens to, and the show says nothing about it: the note is in the log as
  // something that came in, and no cue's line follows it.
  peer.pressSoftKey(8)

  await expect.poll(() => logAbout(page, 'MIDI').count()).toBeGreaterThan(heard)
  await page.waitForTimeout(PAST_THE_WINDOW_MS)
  expect(await firings()).toBe(before)
})
