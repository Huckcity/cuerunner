// Running a show's scenes from the desk's own buttons.
//
// A console reports a key press only when the key has been assigned to a console function —
// which is why a show's GO and BACK keys are spare mute groups: the group is assigned to a key
// at the desk, the key toggles it, and the desk transmits the mute message the group would have
// sent if a hand had muted it. The operator sets four fields and touches nothing else.
//
// A key that latches is not what every press means, so the same show names two MIDI notes
// beside its groups: an SQ's soft key set to MIDI Note transmits note on at 7F while it is held
// and note off at 00 when it is let go, so that press steps the show once and leaves nothing
// lit at the desk. Both routes run the one show, and a note writes nothing back — a latch is
// the desk's to own.
//
// What is asserted is the *desk* moving — the mute the peer records, and the desk's own state —
// from messages it sends the way a hand on the surface sends them, never from the app's account
// of itself. The app's own messages are the other half of the cases: a recall writes the mic's
// mute on page 00, at the channel's own number, and the reader takes a button only from the
// mute-group page 04 — so a show that ran itself on every recall would be the failure this
// holds off, the way it did when the app's own message was a DCA's.
import { test, expect } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { startDeskPeer, type DeskPeer } from '../peers/desk'
import { closeApp, launchApp } from '../../e2e/helpers'
import { logAbout, logProblems, openActivity, openFromRecent } from '../../e2e/window'
import {
  BACK_GROUP,
  BACK_NOTE,
  CHANNEL,
  DESK_BUTTONS_HOST,
  GO_GROUP,
  GO_NOTE,
  writeDeskButtonsShow
} from './deskButtonsFixture'

/** The SQ's mute-group page: page 04, parameter <group - 1>, absolute form. */
const MUTE_GROUP_PAGE = 0x04
/** The one mic's own mute, as the peer keys it: the input page 00 at the channel's own number. */
const MIC_KEY = '00:00'

let app: ElectronApplication
let page: Page
let userDataDir: string
let peer: DeskPeer

/**
 * A hand on one of the desk's keys: the desk transmits the group's mute, toggling it.
 * `on` is the state the group lands in, which is what a press alternates.
 */
function pressKey(group: number, on: boolean): void {
  peer.setMute(CHANNEL, group - 1, on, MUTE_GROUP_PAGE)
}

/** The desk's own record of the mic's mute, which a scene recall moves. */
function micMuted(): boolean | undefined {
  return peer.state.mutes[MIC_KEY]?.on
}

/**
 * The lines a scene recall wrote in the log at the foot of the Activity page, each under the
 * name of the button that caused it. The summary is a plain line; a recall that could not write
 * its membership also leaves a problem line under the same name on this route — no peer in this
 * lane answers the service on 51326 — so what a case counts is the summary, and the scene it
 * names when the case is about where the walk landed.
 */
function recalls(from: string, scene?: string): Promise<number> {
  const summaries = logAbout(page, from).and(page.locator('[data-problem="false"]'))
  return (scene === undefined
    ? summaries
    : summaries.filter({ hasText: `Scene "${scene}"` })
  ).count()
}

/**
 * What the app read off the wire, as the log says it: one line for each MIDI message that came
 * in, under "MIDI" — the desk's own, whether or not the show has anything to do about it.
 */
function heard(): Promise<number> {
  return logAbout(page, 'MIDI').count()
}

/**
 * How long a case that says "nothing came of it" looks for something to come of it. There is
 * nothing to wait on when the right answer is no line at all, so the message is waited for
 * where it does leave a mark — the log's own line for it having arrived — and the show is then
 * given this long to do what it must not.
 */
const QUIET_MS = 400

/** The app has read at least this many more messages than `before`, and nothing followed in the quiet after. */
async function heardAndQuiet(before: number): Promise<void> {
  await expect.poll(heard).toBeGreaterThan(before)
  await page.waitForTimeout(QUIET_MS)
}

test.beforeAll(async () => {
  peer = await startDeskPeer({ host: DESK_BUTTONS_HOST, profile: 'sq', midiChannel: CHANNEL, connectBurst: true })
  // The desk is already sitting with the GO group muted when the app arrives — a room that
  // was left that way — so its report at connect is a state and not a press.
  peer.setMute(CHANNEL, GO_GROUP - 1, true, MUTE_GROUP_PAGE)
  const show = writeDeskButtonsShow({ port: peer.port })
  ;({ app, page, userDataDir } = await launchApp())
  await openFromRecent(page, userDataDir, show)
  await openActivity(page)
})

test.afterAll(async () => {
  await closeApp(app)
  await peer.close()
})

test('the desk reporting its own state does not run the show', async () => {
  // The desk reports where its groups stand as soon as a client connects, and the GO group is
  // muted in this room: without priming, that report would read as a key press and recall a
  // scene the moment the show opened. What says the report arrived is the log's own line for
  // what came in — the peer answers a get without recording one, so an assertion about the
  // app's question would be an assertion about something the desk does not keep.
  await heardAndQuiet(0)
  expect(await recalls('Desk GO')).toBe(0)
  expect(await recalls('Desk BACK')).toBe(0)
  // Nothing has been sent to the desk either: a recall is the app's own messages, and this
  // show has not recalled anything.
  expect(micMuted()).toBeUndefined()
})

test('the desk’s GO key recalls the next scene, and the desk moves with it', async () => {
  // The group is muted at the desk, so the operator's press takes it off — the first scene is
  // still what a GO from the top of the list means. This group was primed by the desk's report;
  // the BACK key in the next case is the one the report never mentions, so that press is what
  // proves the app's own question was answered.
  const before = await recalls('Desk GO', 'Wedding')
  pressKey(GO_GROUP, false)

  // The first scene's own line: the recall's summary names it, and the refusal that follows on
  // the same label (the membership needs the service on 51326, which no peer in this lane
  // answers) does not.
  await expect.poll(() => recalls('Desk GO', 'Wedding')).toBe(before + 1)
  // And that refusal is a row of its own under the same label — which is the only place this
  // lane can see it, because the write it is about goes to a service nothing here answers. It
  // names the write that did not go and the reason, because an operator reading "could not
  // reach the desk" alone would not know what did not land or what to do about it.
  const refused = logAbout(page, 'Desk GO').and(logProblems(page))
  await expect(refused).toHaveCount(1)
  await expect(refused).toContainText('SQ assign ch1 onto DCA 1')
  await expect(refused).toContainText('the SQ session is not up')
  // The desk is where the scene says: the mic open on its own page, which is the app's own
  // message and not a key press — the next GO is what moves the show on.
  await expect.poll(micMuted).toBe(false)
})

test('the next GO moves on, and BACK stands the show back', async () => {
  const beforeGo = await recalls('Desk GO', 'Interval')
  pressKey(GO_GROUP, true)
  await expect.poll(() => recalls('Desk GO', 'Interval')).toBe(beforeGo + 1)
  // The second scene places nobody, so the recall mutes the mic rather than opening it.
  await expect.poll(micMuted).toBe(true)

  // The desk's other key walks the same list backwards, and the scene it lands on is recalled.
  const beforeBack = await recalls('Desk BACK', 'Wedding')
  pressKey(BACK_GROUP, true)
  await expect.poll(() => recalls('Desk BACK', 'Wedding')).toBe(beforeBack + 1)
  await expect.poll(micMuted).toBe(false)
})

test('a mute the app sent itself is not a key press', async () => {
  // The recall above wrote the mic's mute on page 00, and the desk reporting a mic's mute is
  // the same message. Reading either as a button would make the show run itself on every
  // recall it makes.
  const before = await recalls('Desk GO')
  const heardBefore = await heard()

  peer.emit([0xb0, 0x63, 0x00, 0xb0, 0x62, 0x00, 0xb0, 0x06, 0x00, 0xb0, 0x26, 0x00])

  await heardAndQuiet(heardBefore)
  expect(await recalls('Desk GO')).toBe(before)
})

test('a group nobody assigned does nothing', async () => {
  const before = await recalls('Desk GO') + await recalls('Desk BACK')
  const heardBefore = await heard()

  pressKey(7, true)

  await heardAndQuiet(heardBefore)
  expect(await recalls('Desk GO') + await recalls('Desk BACK')).toBe(before)
})

test('the same state arriving twice is one step, not two', async () => {
  // A desk with two sends, or a message repeated on the wire: the second says nothing the
  // first did not, so the show stands where the first press left it.
  const before = await recalls('Desk GO')

  pressKey(GO_GROUP, false)
  pressKey(GO_GROUP, false)

  await expect.poll(() => recalls('Desk GO')).toBe(before + 1)
  await page.waitForTimeout(QUIET_MS)
  expect(await recalls('Desk GO')).toBe(before + 1)
})

test('a soft key on the BACK note stands the show back, and the release does nothing', async () => {
  // The same walk from the desk's other kind of button: a soft key set to MIDI Note
  // transmits note on at 7F while it is held and note off at 00 when it is let go. The
  // show is on the last scene, so this is a step rather than a refusal — and the press is
  // sent on its own so the release can be shown to be silent rather than assumed.
  const before = await recalls('Desk BACK', 'Wedding')
  const writesBefore = peer.received.length

  peer.emit([0x90, BACK_NOTE, 0x7f])

  await expect.poll(() => recalls('Desk BACK', 'Wedding')).toBe(before + 1)
  // The desk is where the scene says, which is the app's own message for the mic — the note
  // press writes nothing to the desk's own groups, so no latch is set and none has to be
  // cleared.
  await expect.poll(micMuted).toBe(false)

  // The hand comes off: the release is half of the same event, so it adds no line of its own.
  const heardBefore = await heard()
  peer.emit([0x80, BACK_NOTE, 0x00])
  await heardAndQuiet(heardBefore)
  expect(await recalls('Desk BACK')).toBe(before + 1)
  expect(peer.received.slice(writesBefore)
    .filter(message => message.kind === 'mute' && message.page === MUTE_GROUP_PAGE)).toEqual([])
})

test('a soft key on the GO note moves the show on', async () => {
  const before = await recalls('Desk GO', 'Interval')

  peer.pressSoftKey(1)

  await expect.poll(() => recalls('Desk GO', 'Interval')).toBe(before + 1)
  // The scene places nobody, so the recall mutes the mic — the app's own message again.
  await expect.poll(micMuted).toBe(true)
})

test('a note held down is one press, not a repeat', async () => {
  // A key that is held repeats its note-on; the desk transmits on every one of them, and
  // the show must not walk two scenes on one press. The show is on the last scene, so this
  // BACK is a step to the first — and a second press there would have nowhere to go, which
  // it would say in a line of its own rather than quietly.
  const before = await recalls('Desk BACK', 'Wedding')
  const beforeLabel = await recalls('Desk BACK')

  peer.emit([0x90, BACK_NOTE, 0x7f])
  peer.emit([0x90, BACK_NOTE, 0x7f])

  await expect.poll(() => recalls('Desk BACK', 'Wedding')).toBe(before + 1)
  // The repeat is what the second note-on would be, and a repeat that stepped the show would
  // land nowhere: "already at the first scene" is a plain line under this name with no scene
  // named in it, so the name is what is counted — a second line here is the step that must not
  // happen, where a count of the scene's own name would read the same either way.
  await page.waitForTimeout(QUIET_MS)
  expect(await recalls('Desk BACK')).toBe(beforeLabel + 1)

  peer.emit([0x80, BACK_NOTE, 0x00])
})

test('a note nobody assigned is silent', async () => {
  // A soft key set to another number, a note some other program on the wire sends: the
  // reader reports it like any MIDI message, and the show has no action for it.
  const before = await recalls('Desk GO') + await recalls('Desk BACK')
  const heardBefore = await heard()

  peer.emit([0x90, GO_NOTE + 8, 0x7f])

  await heardAndQuiet(heardBefore)
  expect(await recalls('Desk GO') + await recalls('Desk BACK')).toBe(before)
})
