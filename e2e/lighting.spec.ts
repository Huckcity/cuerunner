// Lighting from the running order, through the real window and the real main process: lights
// are added on the Lights page, their line is pointed at a listener this spec holds, a look is
// made on the stage and saved as a cue, and GO sends it. What the listener reads is the sACN
// packets the app actually put on the loopback, decoded with the same reader a receiver uses —
// not the app's account of itself — and what the page says each light is being sent is held to
// the same values. A light taken out of a cue's look is one the cue then leaves as it was.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { createSocket, type Socket } from 'node:dgram'
import { closeApp, launchApp } from './helpers'
import { decodeSacnData, encodeSacnData, encodeSacnDiscovery, type SacnDataPacket } from '../src/main/dmx/packets'
import {
  chooseWord, closeSheet, cueName, cuePanel, go, goToPage, mainPage, openWord, press, presses, selectPress, sentence,
  setGuardWindow, sheet, typeWord, word
} from './window'

let app: ElectronApplication
let page: Page

test.afterEach(async () => {
  await closeApp(app)
})

/** A receiver on the loopback, bound to a port of its own, keeping every sACN packet it hears. */
async function listen(): Promise<{ socket: Socket; port: number; packets: SacnDataPacket[] }> {
  const socket = createSocket('udp4')
  const packets: SacnDataPacket[] = []
  socket.on('message', message => {
    const packet = decodeSacnData(message)
    if (packet !== null) packets.push(packet)
  })
  await new Promise<void>(resolve => socket.bind(0, '127.0.0.1', () => resolve()))
  return { socket, port: socket.address().port, packets }
}

// ── The Lights page, as an operator works it ─────────────────────────────────

/** The Lights page. */
function lightsPage(page: Page): Locator {
  return page.locator('.rd-page[data-page="lights"]')
}

/** A light on the stage, by its name. `aria-pressed` is whether it is in the hand, `data-held` whether it is held. */
function light(page: Page, name: string): Locator {
  return lightsPage(page).locator('.rd-lx-light').filter({ has: page.locator('.rd-lx-name', { hasText: new RegExp(`^${name}$`) }) })
}

/** The sentence that adds lights: "Add 4 colour (RGB) lights called Par, from address 1." */
function adding(page: Page): Locator {
  return lightsPage(page).locator('.rd-lx-add')
}

/** The bar that says what is held on the stage, or which cue's look is being changed. */
function heldBar(page: Page): Locator {
  return lightsPage(page).locator('.rd-lx-held')
}

/** Drags a slider to a value: the value, then the input event React reads. */
async function slide(slider: Locator, value: number): Promise<void> {
  await slider.evaluate((input, next) => {
    const element = input as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, String(next))
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

/** The brightness of the lights in the hand. */
function brightness(page: Page): Locator {
  return lightsPage(page).getByRole('slider', { name: 'Brightness' })
}

/** Takes exactly these lights in the hand, letting go of any others. */
async function takeInHand(page: Page, ...names: string[]): Promise<void> {
  const none = lightsPage(page).locator('.rd-lx-chip', { hasText: /^None$/ })
  if (await none.count() > 0) await none.click()
  for (const name of names) {
    await light(page, name).click()
    await expect(light(page, name)).toHaveAttribute('aria-pressed', 'true')
  }
}

/** Two lights of a built-in kind with a dimmer and a colour, at the first free addresses: 1 to 4 and 5 to 8. */
async function addTwoPars(page: Page): Promise<void> {
  await goToPage(page, 'Lights')
  await chooseWord(word(adding(page), 'colour (RGB)'), 'colour (dimmer + RGB)')
  await typeWord(word(adding(page), '4'), 2)
  await expect(adding(page).locator('.rd-say')).toHaveText(/^Add 2 colour \(dimmer \+ RGB\) lights called Par, from address 1\b/)
  await adding(page).locator('button.rd-btn-main', { hasText: /^Add$/ }).click()
  await expect(lightsPage(page).locator('.rd-lx-light')).toHaveCount(2)
}

/** Sends line 1 to one address and nowhere else, through the sheet the page's first sentence opens. */
async function sendLineTo(page: Page, address: string): Promise<void> {
  await word(lightsPage(page).locator('.rd-lead'), 'sACN').click()
  const reach = sheet(page, 'How the lights are reached')
  await expect(reach).toBeVisible()
  const line = reach.locator('.rd-row').filter({ hasText: /^Line 1 goes out as sACN/ })
  const to = await openWord(word(line, 'everything listening'))
  await to.getByRole('button', { name: 'One address', exact: true }).click()
  const field = to.getByRole('textbox')
  await field.fill(address)
  await field.press('Enter')
  await expect(line).toContainText(`to ${address}`)
  await closeSheet(reach)
  await expect(lightsPage(page).locator('.rd-lead p')).toHaveText(`2 lights, sent over sACN to ${address}.`)
}

/** Saves what is held on the stage as a new cue, and waits for the page to say it has. */
async function saveAsCue(page: Page): Promise<void> {
  await heldBar(page).getByRole('button', { name: 'Save as a cue', exact: true }).click()
  await expect(lightsPage(page).locator('.rd-lx-note')).toContainText(/^Saved as cue \S+, /)
}

test('add lights, save a look made on the stage as a cue, GO, and the DMX arrives and shows', async () => {
  test.setTimeout(60_000)
  const listener = await listen()
  const last = (): SacnDataPacket | undefined => listener.packets.at(-1)
  /** The first five addresses of the last packet heard: Par 1's dimmer, red, green and blue, and Par 2's dimmer. */
  const firstFive = (): number[] | null => { const packet = last(); return packet === undefined ? null : Array.from(packet.slots.slice(0, 5)) }
  try {
    ;({ app, page } = await launchApp())
    await addTwoPars(page)
    await expect(light(page, 'Par 2')).toHaveAttribute('title', 'Address 5')
    // Their line was given somewhere to go as they were added.
    await expect(lightsPage(page).locator('.rd-lead p')).toHaveText('2 lights, sent over sACN.')

    // Line 1 goes to the listener, and only to it — pointed at loopback before testing clashes so
    // a runner with no multicast route does not keep a network warning alongside the clash check.
    await sendLineTo(page, `127.0.0.1:${listener.port}`)

    // A third put over the second is named as a clash before the show finds it, and goes.
    await lightsPage(page).getByRole('button', { name: 'Add lights', exact: true }).click()
    await chooseWord(word(adding(page), 'colour (RGB)'), 'plain')
    await typeWord(word(adding(page), '4'), 1)
    await typeWord(word(adding(page), 'Par'), 'Clash')
    await typeWord(word(adding(page), '9'), 6)
    await adding(page).locator('button.rd-btn-main', { hasText: /^Add$/ }).click()
    const trouble = lightsPage(page).locator('.rd-lx-trouble')
    await expect(trouble).toContainText('Par 2 and Clash share an address.')
    await expect(light(page, 'Par 2')).toHaveAttribute('data-warn', 'true')
    await expect(light(page, 'Par 1')).toHaveAttribute('data-warn', 'false')
    // What was just added is what is in the hand.
    await expect(light(page, 'Clash')).toHaveAttribute('aria-pressed', 'true')
    await lightsPage(page).getByRole('button', { name: 'Take this light out of the show' }).click()
    await expect(trouble).toHaveCount(0)
    await expect(lightsPage(page).locator('.rd-lx-light')).toHaveCount(2)

    // The look: Par 1 full and red, Par 2 at half.
    await takeInHand(page, 'Par 1')
    await slide(brightness(page), 1)
    await lightsPage(page).getByRole('button', { name: 'Red', exact: true }).click()
    await takeInHand(page, 'Par 2')
    await slide(brightness(page), 0.5)
    // The stage is live before anything is saved: on the wire, and on the light as it is drawn.
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([255, 255, 0, 0, 128])
    await expect(light(page, 'Par 1').locator('.rd-lx-level')).toHaveText('100%')
    await expect(light(page, 'Par 2').locator('.rd-lx-level')).toHaveText('50%')
    await expect(heldBar(page).locator('p')).toHaveText('2 lights are held like this until you let go.')

    await saveAsCue(page)
    // Saving let the stage go: the rig is back to what the cues hold, which is nothing yet.
    await expect(heldBar(page)).toHaveCount(0)
    await expect.poll(() => last()?.slots[0], { timeout: 10_000 }).toBe(0)

    // The cue the stage made, in the running order, with the look in it.
    await lightsPage(page).locator('.rd-lx-note').getByRole('button', { name: 'Show it', exact: true }).click()
    await expect(mainPage(page)).toHaveAttribute('data-view', 'order')
    await expect(presses(page)).toHaveCount(1)
    await expect(cuePanel(page)).toHaveAttribute('data-type', 'light')
    await expect(sentence(page)).toHaveText(/^Fade the lights to this look of 2 lights over 3s\./)
    // A quick fade, so the run is short.
    await typeWord(word(sentence(page), '3s'), 0.2)

    await go(page)
    await expect.poll(() => {
      const packet = last()
      return packet === undefined ? null : [packet.universe, packet.slots[0], packet.slots[1], packet.slots[4]]
    }, { timeout: 10_000 }).toEqual([1, 255, 255, 128])

    // What the page says each light is being sent is the bytes the wire carried.
    await goToPage(page, 'Lights')
    await light(page, 'Par 1').dblclick()
    const sent = lightsPage(page).getByRole('list', { name: 'What Par 1 is being sent' })
    const cell = (address: number): Locator => sent.locator('.rd-lx-cell').filter({ has: page.locator('i', { hasText: new RegExp(`^${address}$`) }) }).locator('b')
    await expect(cell(1)).toHaveText('255')
    await expect(cell(2)).toHaveText('255')
    await expect(cell(3)).toHaveText('0')
    await expect(lightsPage(page).locator('.rd-lx-sent-say')).toHaveText('Sent now over sACN')
    await takeInHand(page, 'Par 2')
    await expect(lightsPage(page).getByRole('list', { name: 'What Par 2 is being sent' }).locator('.rd-lx-cell b').first()).toHaveText('128')

    // Blackout takes every slot to zero on the wire, says so, and gives them back.
    const blackout = lightsPage(page).getByRole('switch', { name: 'Blackout' })
    await blackout.click()
    await expect.poll(() => last()?.slots[0], { timeout: 10_000 }).toBe(0)
    await expect(blackout).toHaveAttribute('aria-checked', 'true')
    await expect(lightsPage(page).locator('.rd-lx-dark')).toHaveText('Blackout is on, so nothing reaches the stage.')
    await expect(light(page, 'Par 1').locator('.rd-lx-level')).toHaveText('off')
    await blackout.click()
    await expect.poll(() => last()?.slots[0], { timeout: 10_000 }).toBe(255)
    await expect(light(page, 'Par 1').locator('.rd-lx-level')).toHaveText('100%')
  } finally {
    listener.socket.close()
  }
})

test('a light taken out of a cue’s look is left as it was when the cue runs', async () => {
  test.setTimeout(60_000)
  const listener = await listen()
  const last = (): SacnDataPacket | undefined => listener.packets.at(-1)
  /** The first five addresses of the last packet heard: Par 1's dimmer, red, green and blue, and Par 2's dimmer. */
  const firstFive = (): number[] | null => { const packet = last(); return packet === undefined ? null : Array.from(packet.slots.slice(0, 5)) }
  try {
    ;({ app, page } = await launchApp())
    await setGuardWindow(page, 0)
    await addTwoPars(page)
    await sendLineTo(page, `127.0.0.1:${listener.port}`)

    // Cue 1 has Par 2 alone at half. Cue 2 has both: Par 1 full and red, Par 2 full.
    await takeInHand(page, 'Par 2')
    await slide(brightness(page), 0.5)
    await saveAsCue(page)
    await takeInHand(page, 'Par 1', 'Par 2')
    await slide(brightness(page), 1)
    await takeInHand(page, 'Par 1')
    await lightsPage(page).getByRole('button', { name: 'Red', exact: true }).click()
    await saveAsCue(page)
    await lightsPage(page).locator('.rd-lx-note').getByRole('button', { name: 'Show it', exact: true }).click()
    await expect(presses(page)).toHaveCount(2)
    await expect(cueName(page)).toHaveValue('Lights')
    await typeWord(word(sentence(page), '3s'), 0)

    // Its look is opened from its sentence, on the stage: both lights held, both in the hand.
    await word(sentence(page), /this look of 2 lights/).click()
    await expect(mainPage(page)).toHaveAttribute('data-view', 'lights')
    await expect(heldBar(page).locator('p')).toHaveText('Changing cue 2, Lights.')
    await expect(light(page, 'Par 1')).toHaveAttribute('data-held', 'true')
    await expect(light(page, 'Par 2')).toHaveAttribute('data-held', 'true')
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([255, 255, 0, 0, 255])
    const takeOut = lightsPage(page).getByRole('button', { name: 'Take out of cue 2', exact: true })

    // Par 2 is taken out: it is let go at once, and Par 1 stays as the cue has it.
    await takeInHand(page, 'Par 2')
    await takeOut.click()
    await expect(light(page, 'Par 2')).toHaveAttribute('data-held', 'false')
    await expect(light(page, 'Par 2')).toHaveAttribute('aria-pressed', 'false')
    await expect(light(page, 'Par 1')).toHaveAttribute('data-held', 'true')
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([255, 255, 0, 0, 0])
    // A light that is not in the look has nothing to be taken out of.
    await takeInHand(page, 'Par 2')
    await expect(lightsPage(page).getByRole('button', { name: 'Flash', exact: true })).toBeVisible()
    await expect(takeOut).toHaveCount(0)

    // Kept, the cue says so where it is read, and the stage is let go.
    await heldBar(page).getByRole('button', { name: 'Update cue 2', exact: true }).click()
    await expect(mainPage(page)).toHaveAttribute('data-view', 'order')
    await expect(sentence(page)).toHaveText(/^Fade the lights to this look of 1 light over 0s\./)
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([0, 0, 0, 0, 0])

    // Opened a second time, the look on the stage is the one just kept: Par 1, and no Par 2.
    await word(sentence(page), /this look of 1 light/).click()
    await expect(heldBar(page).locator('p')).toHaveText('Changing cue 2, Lights.')
    await expect(light(page, 'Par 1')).toHaveAttribute('data-held', 'true')
    await expect(light(page, 'Par 2')).toHaveAttribute('data-held', 'false')
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([255, 255, 0, 0, 0])
    await heldBar(page).getByRole('button', { name: 'Let go', exact: true }).click()
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([0, 0, 0, 0, 0])
    await goToPage(page, 'Order')

    // Cue 1 brings Par 2 to half. Cue 2 brings Par 1 up and leaves Par 2 where cue 1 put it.
    await selectPress(press(page, 'Par 2 white'))
    await typeWord(word(sentence(page), '3s'), 0)
    await go(page)
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([0, 0, 0, 0, 128])
    await go(page)
    await expect.poll(() => firstFive(), { timeout: 10_000 }).toEqual([255, 255, 0, 0, 128])
  } finally {
    listener.socket.close()
  }
})

test('a desk that says what it is sending is offered by name, and pressing its universe hears it', async () => {
  test.setTimeout(60_000)
  // A desk on the loopback: it announces itself to E1.31's discovery group and sends its levels
  // to universe 7001's, as real multicast that stays on this machine.
  const desk = createSocket('udp4')
  await new Promise<void>(resolve => desk.bind(0, '127.0.0.1', () => resolve()))
  desk.setMulticastInterface('127.0.0.1')
  desk.setMulticastLoopback(true)
  const from = { cid: Buffer.alloc(16, 0x5d), sourceName: 'Front of house desk' }
  const slots = new Uint8Array(512)
  slots[0] = 201
  let sequence = 0
  const sending = setInterval(() => {
    for (const packet of encodeSacnDiscovery({ ...from, universes: [7001, 7002] })) desk.send(packet, 5568, '239.255.250.214')
    desk.send(encodeSacnData({ ...from, priority: 100, syncAddress: 0, sequence: sequence++ & 0xff, options: 0, universe: 7001, slots }), 5568, '239.255.27.89')
  }, 250)
  try {
    ;({ app, page } = await launchApp())
    await goToPage(page, 'Lights')
    await word(lightsPage(page), 'as sACN to begin with').click()
    const reach = sheet(page, 'How the lights are reached')
    // The lights leave by the loopback, so nothing here depends on the runner's network.
    await (await openWord(word(reach, 'whichever network port it chooses'))).getByRole('button', { name: /, 127\.0\.0\.1$/ }).click()
    await expect(reach).toContainText(/leaves the computer by lo|leaves the computer by Loopback/i)

    await reach.getByRole('button', { name: 'More it can do', exact: true }).click()
    await reach.getByRole('button', { name: 'Listen to a lighting desk', exact: true }).click()
    const row = reach.locator('.rd-row').filter({ hasText: /^A lighting desk on sACN/ })
    const universe = await openWord(word(row, '1').first())
    await universe.getByRole('button', { name: 'Look for desks on the network', exact: true }).click()
    await expect(universe.getByRole('button', { name: 'Listening for ten seconds…', exact: true })).toBeDisabled()
    const found = universe.getByRole('group', { name: 'Front of house desk', exact: true })
    await expect(found).toContainText('Front of house desk at 127.0.0.1, sending universes', { timeout: 20_000 })
    await found.getByRole('button', { name: 'Universe 7001', exact: true }).click()
    await expect(row).toContainText('A lighting desk on sACN universe 7001 is heard as line 1')

    // What it is sending is then on the page.
    await row.getByRole('button', { name: 'See what it is sending' }).click()
    await expect(reach.locator('.rd-lx-heard p')).toHaveText('Hearing Front of house desk.')
    await expect(reach.getByRole('list', { name: 'Heard on line 1' }).getByRole('listitem').first()).toHaveText('1201')
  } finally {
    clearInterval(sending)
    desk.close()
  }
})
