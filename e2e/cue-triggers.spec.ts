// Triggers: a cue that answers to a message from a desk rather than to GO. The path
// exercised here is the whole one: a datagram arrives, lands on the bus, reaches the
// window, and the cue's own work actually happens. A way of firing is a sentence under the
// cue ("Also fires when the OSC message … arrives."), written by typing the address or by
// sending the message while the cue is listening for it.
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { closeApp, launchApp, sendOsc, startServer, type TestServer } from './helpers'
import {
  addCue, addLine, goToPage, line, logAbout, openActivity, oscPortOfItsOwn, removeLine, sentence, typeWord, word,
  wordEditor
} from './window'

let app: ElectronApplication
let page: Page
let server: TestServer | undefined
let port: number

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
  // A message that does nothing proves nothing if it went to another app in the run.
  port = await oscPortOfItsOwn(page)
})

test.afterEach(async () => {
  await closeApp(app)
  await server?.close()
  server = undefined
})

/** A web request cue aimed at the test server: the request that lands is proof it ran. */
async function requestCueTo(baseUrl: string): Promise<void> {
  await addCue(page, 'Web request')
  await typeWord(word(sentence(page), 'a web address'), `${baseUrl}/triggered`)
  await expect(sentence(page)).toContainText(`Send a GET to ${baseUrl}/triggered`)
}

/** The sentence that says this address fires the cue. */
function firedBy(address: string): Locator {
  return line(page, `Also fires when the OSC message ${address} arrives.`)
}

/** Writes an OSC trigger by typing its address: the line that listens, then "or write it: OSC". */
async function addOscTrigger(address: string): Promise<void> {
  await addLine(page, 'A message from other gear')
  await wordEditor(page).getByRole('button', { name: 'OSC', exact: true }).click()
  const field = wordEditor(page).locator('input')
  await field.fill(address)
  await field.press('Enter')
  await expect(firedBy(address)).toHaveCount(1)
}

/** What came in over OSC, as Activity writes it: the address and who sent it. */
function heard(address: string): Locator {
  return logAbout(page, 'Remote control').filter({ hasText: `${address} from 127.0.0.1` })
}

function hits(): number {
  return server?.hits.length ?? 0
}

test('a cue fires when the message it answers to arrives', async () => {
  server = await startServer()
  await requestCueTo(server.baseUrl)
  await addOscTrigger('/eos/cue/12/fire')

  // Writing a trigger is not firing one.
  expect(hits()).toBe(0)

  await sendOsc(port, '/eos/cue/12/fire')

  await expect.poll(hits).toBe(1)
  expect(server?.hits[0].url).toBe('/triggered')

  // The log says what fired it, so a triggered cue reads differently from a GO.
  await openActivity(page)
  await expect(logAbout(page, '1 Web request').filter({ hasText: 'Triggered by OSC /eos/cue/12/fire' })).toHaveCount(1)
})

test('the message is taken from the desk as it is sent, and from then on it fires the cue', async () => {
  server = await startServer()
  await requestCueTo(server.baseUrl)

  // The line waits for the next message: nothing is typed.
  await addLine(page, 'A message from other gear')
  await expect(wordEditor(page)).toContainText(`Listening for OSC on port ${port}`)
  await sendOsc(port, '/desk/macro/7')
  await expect(firedBy('/desk/macro/7')).toHaveCount(1)
  await expect(wordEditor(page)).toHaveCount(0)
  // The message that taught the cue its trigger is not a firing of it.
  await openActivity(page)
  await expect(heard('/desk/macro/7')).toHaveCount(1)
  await expect(logAbout(page, '1 Web request')).toHaveCount(0)
  expect(hits()).toBe(0)

  // A different argument makes it a second message and not a bounce of the first.
  await sendOsc(port, '/desk/macro/7', 1)
  await expect.poll(hits).toBe(1)
  await expect(logAbout(page, '1 Web request').filter({ hasText: 'Triggered by OSC /desk/macro/7' })).toHaveCount(1)
})

test('removing the trigger stops the cue answering to it', async () => {
  server = await startServer()
  await requestCueTo(server.baseUrl)
  await addOscTrigger('/eos/cue/12/fire')

  await removeLine(firedBy('/eos/cue/12/fire'))
  await expect(line(page, /Also fires/)).toHaveCount(0)

  await openActivity(page)
  await sendOsc(port, '/eos/cue/12/fire')
  // The datagram arrived, and a firing is written down the moment its message is: none was.
  await expect(heard('/eos/cue/12/fire')).toHaveCount(1)
  await expect(logAbout(page, '1 Web request')).toHaveCount(0)
  expect(hits()).toBe(0)

  // And the cue itself is as it was: GO still sends its request.
  await goToPage(page, 'Order')
  await page.keyboard.press('Space')
  await expect.poll(hits).toBe(1)
})

test('a message nothing answers to leaves the cue alone', async () => {
  server = await startServer()
  await requestCueTo(server.baseUrl)
  await addOscTrigger('/eos/cue/12/fire')

  await openActivity(page)
  await sendOsc(port, '/eos/cue/13/fire')
  await expect(heard('/eos/cue/13/fire')).toHaveCount(1)
  await expect(logAbout(page, '1 Web request')).toHaveCount(0)
  expect(hits()).toBe(0)

  // The one it does answer still fires it.
  await sendOsc(port, '/eos/cue/12/fire')
  await expect.poll(hits).toBe(1)
})
