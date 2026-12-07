// An OSC cue that sends several messages, one to a place the show names once in Remote
// control's set-up and one to an address of its own, and the named place moved in one spot.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, freePort, launchApp, listenOsc } from './helpers'
import {
  addCue, addLine, closeSheet, go, goToPage, line, logAbout, openActivity, openSetup, openWord, pressAt, selectPress,
  sentence, setGuardWindow, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** The row of Remote control's set-up that says where a named place is. */
function place(remote: Locator, name: string): Locator {
  return remote.locator('.rd-row').filter({ hasText: new RegExp(`^${name} is `) })
}

/** Names a place the show sends to, in Remote control's set-up, and leaves the sheet closed. */
async function namePlace(name: string, port: number): Promise<void> {
  const remote = await openSetup(page, 'Remote control')
  await remote.getByRole('button', { name: 'A place to send to', exact: true }).click()
  // It arrives with a name of its own and that word open, to be called what the operator calls it.
  await typeWord(word(remote, 'Place 1'), name)
  await typeWord(word(place(remote, name), '8000'), port)
  await expect(place(remote, name)).toHaveText(`${name} is 127.0.0.1, port ${port}.`)
  await closeSheet(remote)
  await goToPage(page, 'Order')
}

/** Sends a message's "to" word to a named place, from the list the word opens. */
async function sendTo(scope: Locator, from: string | RegExp, name: string): Promise<void> {
  const editor = await openWord(word(scope, from))
  await editor.getByRole('button', { name: new RegExp(`^${name}`) }).click()
  await expect(editor).toHaveCount(0)
}

/** Adds a second message under the cue and gives it this address. It arrives with its address open. */
async function alsoSend(address: string): Promise<Locator> {
  await addLine(page, 'Another message')
  await typeWord(line(page, /^Also/).locator('.rd-tok[data-open="true"]'), address)
  return line(page, new RegExp(`^Also ${address}`))
}

/** Types where a message goes, for one that goes to no named place. */
async function sendToAddress(scope: Locator, from: string | RegExp, address: string): Promise<void> {
  const editor = await openWord(word(scope, from))
  const field = editor.getByRole('textbox', { name: 'Address and port' })
  await field.fill(address)
  await field.press('Enter')
  await expect(editor).toHaveCount(0)
}

test('a cue sends its messages in order, each to its named place or to an address of its own', async () => {
  const desk = await listenOsc(freePort())
  const video = await listenOsc(freePort())
  const moved = await listenOsc(freePort())
  try {
    // GO is pressed twice here, and the second press is not a bounce of the first.
    await setGuardWindow(page, 0)
    await namePlace('Lighting desk', desk.port)

    await addCue(page, 'OSC')
    await typeWord(word(sentence(page), '/cue/1/start'), '/eos/cue/12/fire')
    await sendTo(sentence(page), '127.0.0.1:53000', 'Lighting desk')
    await expect(sentence(page)).toContainText('Send /eos/cue/12/fire to Lighting desk.')
    // The second message starts where the first one goes, and is given an address of its own.
    const second = await alsoSend('/video/go')
    await expect(second).toContainText('Also /video/go to Lighting desk.')
    await sendToAddress(second, 'Lighting desk', `127.0.0.1:${video.port}`)
    await expect(second).toContainText(`Also /video/go to 127.0.0.1:${video.port}.`)

    await selectPress(pressAt(page, 0))
    await go(page, 'key')
    await expect.poll(() => desk.received.map(message => message.address)).toEqual(['/eos/cue/12/fire'])
    await expect.poll(() => video.received.map(message => message.address)).toEqual(['/video/go'])

    // The desk moves: one port in the set-up, and the cue follows it.
    const remote = await openSetup(page, 'Remote control')
    await typeWord(word(place(remote, 'Lighting desk'), String(desk.port)), moved.port)
    await expect(place(remote, 'Lighting desk')).toHaveText(`Lighting desk is 127.0.0.1, port ${moved.port}.`)
    await closeSheet(remote)
    await goToPage(page, 'Order')
    await selectPress(pressAt(page, 0))
    await go(page, 'key')
    await expect.poll(() => moved.received.map(message => message.address)).toEqual(['/eos/cue/12/fire'])
    await expect.poll(() => video.received.map(message => message.address)).toEqual(['/video/go', '/video/go'])
    expect(desk.received).toHaveLength(1)
  } finally {
    await desk.close()
    await video.close()
    await moved.close()
  }
})

test('a message whose place was removed is not sent, and the run says which', async () => {
  const listener = await listenOsc(freePort())
  const old = await listenOsc(freePort())
  try {
    await namePlace('Old desk', old.port)

    await addCue(page, 'OSC')
    await typeWord(word(sentence(page), '/cue/1/start'), '/gone')
    await sendTo(sentence(page), '127.0.0.1:53000', 'Old desk')
    const second = await alsoSend('/still/sent')
    await sendToAddress(second, 'Old desk', `127.0.0.1:${listener.port}`)

    // Removing a place a cue sends to asks first.
    const remote = await openSetup(page, 'Remote control')
    const row = place(remote, 'Old desk')
    await remote.getByRole('button', { name: 'Remove Old desk', exact: true }).click()
    await expect(row).toContainText('1 cue sends to it. Press the cross again to remove it.')
    await remote.getByRole('button', { name: 'Remove Old desk', exact: true }).click()
    await expect(row).toHaveCount(0)
    await closeSheet(remote)

    // The cue says its place is gone where it said the place's name, and cannot be sent to try it.
    await goToPage(page, 'Order')
    await selectPress(pressAt(page, 0))
    await expect(sentence(page)).toContainText('Send /gone to a place that is gone.')
    await expect(page.getByRole('button', { name: 'Send it now' })).toBeDisabled()

    await go(page, 'key')
    await expect.poll(() => listener.received.map(message => message.address)).toEqual(['/still/sent'])
    expect(old.received).toHaveLength(0)
    await openActivity(page)
    const said = logAbout(page, '1 OSC').filter({ hasText: 'message 1 (/gone): its OSC patch is not in this show' })
    await expect(said).toHaveCount(1)
  } finally {
    await listener.close()
    await old.close()
  }
})
