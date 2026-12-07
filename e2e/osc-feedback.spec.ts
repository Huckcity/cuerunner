// OSC feedback, read by a test client on a port of its own: a QLab-style query answered on
// /reply, a subscriber told the playhead and what runs, and the show's own destination pushed
// to once Remote control's set-up names it.
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { createSocket, type Socket } from 'node:dgram'
import { closeApp, decodeOscMessage, encodeOscMessage, launchApp, type OscMessage } from './helpers'
import {
  addCue, closeSheet, expectSelected, go, goToPage, openSetup, oscPortOfItsOwn, pressAt, runningPresses, selectPress,
  typeWord, word
} from './window'

let app: ElectronApplication
let page: Page
let port: number
let client: Socket
let received: OscMessage[]

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  port = await oscPortOfItsOwn(page)
  received = []
  client = createSocket('udp4')
  client.on('message', buffer => received.push(decodeOscMessage(buffer)))
  // Port 0: the system's choice, so nothing else in the run is listening here.
  await new Promise<void>(resolve => client.bind(0, '127.0.0.1', resolve))
})

test.afterEach(async () => {
  client.close()
  await closeApp(app)
})

function send(address: string, ...args: Array<number | string>): Promise<void> {
  return new Promise((resolve, reject) => {
    client.send(encodeOscMessage(address, ...args), port, '127.0.0.1', error => (error ? reject(error) : resolve()))
  })
}

const last = (address: string): OscMessage | undefined => [...received].reverse().find(message => message.address === address)

/** Two waits, standing on the first. */
async function twoWaits(): Promise<void> {
  await addCue(page, 'Wait')
  await addCue(page, 'Wait')
  await selectPress(pressAt(page, 0))
}

test('a QLab remote’s query is answered on /reply, to the port it asked from', async () => {
  await twoWaits()
  // The window publishes its state as it changes, a moment behind the click: a reply asked
  // for in that moment names the cue added last. Ask until the reply names the selection.
  await expect.poll(async () => {
    await send('/cue/selected/number')
    const reply = last('/reply/cue/selected/number')
    return reply ? (JSON.parse(String(reply.args[0])) as { data?: unknown }).data : null
  }).toBe('1')
  const body = JSON.parse(String(last('/reply/cue/selected/number')!.args[0]))
  expect(body).toMatchObject({ address: '/cue/selected/number', status: 'ok', data: '1' })
  expect(typeof body.workspace_id).toBe('string')

  // A query fires nothing and moves nothing.
  await expect(runningPresses(page)).toHaveCount(0)
  await expectSelected(pressAt(page, 0))
})

test('a subscriber is told where the playhead stands, what runs, and how far it has got', async () => {
  await twoWaits()
  await expect.poll(async () => {
    await send('/cuerunner/feedback/subscribe')
    return last('/cuerunner/playhead/number')?.args[0] ?? null
  }).toBe('1')

  await go(page, 'key')
  await expect.poll(() => last('/cuerunner/running/count')?.args[0]).toBe(1)
  await expect.poll(() => last('/cuerunner/running/0/number')?.args[0]).toBe('1')
  await expect.poll(() => last('/cuerunner/playhead/number')?.args[0]).toBe('2')
  // Progress follows, at the show's rate.
  await expect.poll(() => received.filter(message => message.address === '/cuerunner/running/0/progress').length).toBeGreaterThan(2)
})

test('the place Remote control’s set-up names is told without asking', async () => {
  await twoWaits()
  // Nobody has subscribed, and until the set-up names somewhere nothing is told to anyone.
  const remote = await openSetup(page, 'Remote control')
  await expect(remote.locator('.rd-row').filter({ hasText: 'It tells' })).toHaveCount(0)
  await remote.getByRole('button', { name: 'Tell a remote where the show is', exact: true }).click()
  const tells = remote.locator('.rd-row').filter({ hasText: 'It tells' })
  await expect(tells).toContainText('It tells 127.0.0.1, port 53001, where the show is')
  await typeWord(word(tells, '53001'), client.address().port)
  await expect(tells).toContainText(`It tells 127.0.0.1, port ${client.address().port},`)
  // Telling a remote changed nothing about what the show hears.
  await expect(remote.locator('.rd-st-standing')).toContainText(`listening on port ${port}`)
  await closeSheet(remote)

  await goToPage(page, 'Order')
  await selectPress(pressAt(page, 0))
  await go(page, 'key')
  await expect.poll(() => last('/cuerunner/running/0/name')?.args[0]).toBe('Wait')

  // Taken out again by its cross, the sentence goes.
  const again = await openSetup(page, 'Remote control')
  await again.getByRole('button', { name: 'Stop telling a remote', exact: true }).click()
  await expect(again.locator('.rd-row').filter({ hasText: 'It tells' })).toHaveCount(0)
  await expect(again.getByRole('button', { name: 'Tell a remote where the show is', exact: true })).toBeVisible()
})
