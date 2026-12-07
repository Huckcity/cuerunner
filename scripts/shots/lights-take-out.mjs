// Screenshots of a light being taken out of a cue's look on the Lights page: a look of three
// lights is saved as a cue, opened again from the cue's sentence, one light is taken in the
// hand and taken out, and the cue is updated. Each step is shot in the light and the dark room.
//   node scripts/shots/lights-take-out.mjs <out dir>
import path from 'node:path'
import { start } from '../window-shots-lib.mjs'

const outDir = path.resolve(process.argv[2] ?? '/tmp/cuerunner-shots-lights-take-out')
const { page, shot, step, rail, dark, finish } = await start({ outDir })
page.setDefaultTimeout(6000)

const P = '[data-page="lights"]'
const at = (selector, options) => page.locator(`${P} ${selector}`, options)
const tile = name => at('.rd-lx-light').filter({ has: page.locator('.rd-lx-name', { hasText: new RegExp(`^${name}$`) }) })
/** Drags a slider to a value, the way React hears it. */
const slide = (locator, value) => locator.evaluate((input, next) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(next))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, value)
const say = async (label, locator) => console.log(`  ${label}: ${(await locator.innerText()).replace(/\s+/g, ' ').trim()}`)
const both = async name => { await shot(name); await dark(); await shot(`${name}-dark`); await dark() }
const takeOut = () => at('.rd-lx-acts .rd-btn', { hasText: /^Take out of/ })

await step('a look of three lights, saved as a cue', async () => {
  await rail('Lights')
  await at('.rd-lx-add .rd-btn-main').click()
  await page.waitForTimeout(400)
  // What was just added is in the hand: three of the four are wanted.
  await tile('Par 4').click()
  await slide(at('.rd-lx-bright input'), 0.8)
  await at('.rd-lx-swatch[title="Blue"]').click()
  await page.waitForTimeout(400)
  // Nothing is being changed for a cue yet: the hand has no way to take a light out of one.
  console.log(`  offered with no cue open: ${await takeOut().count()}`)
  await at('.rd-lx-held .rd-btn-main', { hasText: 'Save as a cue' }).click()
  await page.waitForTimeout(300)
  await say('note', at('.rd-lx-note'))
  await at('.rd-lx-note .rd-link').click()
  await page.waitForTimeout(300)
  await say('cue', page.locator('.rd-cue .rd-sentence').first())
})

await step('its look opened, and one light taken out', async () => {
  await page.locator('.rd-cue .rd-sentence .rd-tok', { hasText: 'this look of 3 lights' }).click()
  await page.waitForTimeout(600)
  await say('bar', at('.rd-lx-held p'))
  await both('take-out-01-look-open')
  await at('.rd-lx-chip', { hasText: /^None$/ }).click()
  await tile('Par 3').click()
  await page.waitForTimeout(300)
  await say('offered', takeOut())
  console.log(`  its title: ${await takeOut().getAttribute('title')}`)
  await both('take-out-02-one-in-hand')
  // A light that is not in the look has nothing to be taken out of.
  await tile('Par 3').click()
  await tile('Par 4').click()
  await page.waitForTimeout(200)
  console.log(`  offered for a light outside the look: ${await takeOut().count()}`)
  await shot('take-out-03-not-in-look')
  await tile('Par 4').click()
  await tile('Par 3').click()
  await takeOut().click()
  await page.waitForTimeout(600)
  console.log(`  held after: ${JSON.stringify(await at('.rd-lx-light').evaluateAll(lights => lights.map(light => `${light.querySelector('.rd-lx-name').textContent} ${light.dataset.held} ${light.querySelector('.rd-lx-level').textContent}`)))}`)
  await both('take-out-04-taken-out')
})

await step('the cue, kept without it', async () => {
  await at('.rd-lx-held .rd-btn-main', { hasText: /^Update cue/ }).click()
  await page.waitForTimeout(400)
  await say('cue', page.locator('.rd-cue .rd-sentence').first())
  await both('take-out-05-cue')
})

await step('its last lights taken out', async () => {
  await page.locator('.rd-cue .rd-sentence .rd-tok', { hasText: 'this look of 2 lights' }).click()
  await page.waitForTimeout(600)
  await takeOut().click()
  await page.waitForTimeout(500)
  await say('bar', at('.rd-lx-held'))
  await both('take-out-06-none-left')
  await at('.rd-lx-held .rd-btn-main', { hasText: /^Update cue/ }).click()
  await page.waitForTimeout(400)
  await say('cue', page.locator('.rd-cue .rd-sentence').first())
  await shot('take-out-07-cue-to-set')
})

await finish()
