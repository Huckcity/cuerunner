// Screenshots of the Lights page, driven through its own controls: lights are added with the
// sentence, a kind is made and another opened from a file, a clash is made and sorted out,
// groups are made and changed on their chips, and the lights are reached through the sheet.
//   node scripts/shots/lights.mjs <out dir>
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { start } from '../window-shots-lib.mjs'

const outDir = path.resolve(process.argv[2] ?? '/tmp/cuerunner-shots-lights')
const { app, page, shot, step, rail, dark } = await start({ outDir })
page.setDefaultTimeout(6000)

const P = '[data-page="lights"]'
const at = (selector, options) => page.locator(`${P} ${selector}`, options)
const tile = name => at('.rd-lx-light').filter({ has: page.locator('.rd-lx-name', { hasText: new RegExp(`^${name}$`) }) })
const word = (scope, text) => page.locator(`${scope} .rd-tok`, { hasText: text }).first()
/** Opens a word, types into its field and keeps it with Enter. */
const type = async (locator, text) => {
  await locator.click()
  await page.locator('.rd-tok-pop input').first().fill(String(text))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
}
const pick = async (locator, option) => {
  await locator.click()
  await page.locator('.rd-tok-pop button', { hasText: option }).first().click()
  await page.waitForTimeout(150)
}
/** Drags a slider to a value, the way React hears it. */
const slide = (locator, value) => locator.evaluate((input, next) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(next))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, value)
const say = async (label, locator) => console.log(`  ${label}: ${(await locator.innerText()).replace(/\s+/g, ' ').trim()}`)

await step('empty', async () => {
  await rail('Lights')
  await shot('lights-01-empty')
  await word(`${P} .rd-lx-add`, 'colour (RGB)').click()
  await shot('lights-02-kinds')
  await page.keyboard.press('Escape')
  // How the lights are reached can be set before there is a light.
  await word(`${P} .rd-blank`, 'to begin with').click()
  await page.waitForTimeout(300)
  await shot('lights-02b-empty-reach')
  await page.keyboard.press('Escape')
})

await step('add', async () => {
  await type(word(`${P} .rd-lx-add`, '4'), 6)
  await at('.rd-lx-add .rd-btn-main').click()
  await page.waitForTimeout(400)
  await say('lead', at('.rd-lead p'))
  // Two moving heads, from the same sentence.
  await at('.rd-lead-aside .rd-btn', { hasText: 'Add lights' }).click()
  await pick(word(`${P} .rd-lx-add`, 'colour (RGB)'), 'moving-head')
  await type(word(`${P} .rd-lx-add`, '4'), 2)
  await type(word(`${P} .rd-lx-add`, 'Par'), 'Mover')
  await shot('lights-03-add-sentence')
  await at('.rd-lx-add .rd-btn-main').click()
  await page.waitForTimeout(300)
})

await step('new kind', async () => {
  await at('.rd-lead-aside .rd-btn', { hasText: 'Add lights' }).click()
  await word(`${P} .rd-lx-add`, 'colour (RGB)').click()
  await page.locator('.rd-lx-kind-new').click()
  await type(word(`${P} .rd-lx-newkind`, 'Custom light'), 'LED bar')
  await at('.rd-lx-chan-add').click()
  for (const name of ['Dimmer', 'Red', 'Green', 'Blue']) await page.locator('.rd-lx-chanpick button', { hasText: new RegExp(`^${name}$`) }).click()
  await shot('lights-04-new-kind-channels')
  await page.locator('.rd-lx-chanpick input').fill('Strobe')
  await page.keyboard.press('Enter')
  await shot('lights-05-new-kind')
  await at('.rd-lx-newkind .rd-btn-main').click()
  await page.waitForTimeout(200)
  await type(word(`${P} .rd-lx-add`, '4'), 1)
  await type(word(`${P} .rd-lx-add`, 'Par'), 'Bar')
  await say('add sentence', at('.rd-lx-add .rd-say'))
  await at('.rd-lx-add .rd-btn-main').click()
  await page.waitForTimeout(300)

  // A kind opened from an Open Fixture Library file.
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rd-lights-')), 'wash-140.json')
  fs.writeFileSync(file, JSON.stringify({
    name: 'Wash 140',
    availableChannels: {
      Dimmer: { capability: { type: 'Intensity' } },
      Red: { capability: { type: 'ColorIntensity', color: 'Red' } },
      Green: { capability: { type: 'ColorIntensity', color: 'Green' } },
      Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } },
      White: { capability: { type: 'ColorIntensity', color: 'White' } },
      Zoom: { capability: { type: 'Zoom' } },
      Strobe: { capability: { type: 'ShutterStrobe', shutterEffect: 'Strobe' } },
      Focus: { capability: { type: 'Focus' } },
      Macro: { capability: { type: 'Effect' } }
    },
    modes: [
      { name: '6 channel', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Zoom'] },
      { name: '9 channel', channels: ['Dimmer', 'Red', 'Green', 'Blue', 'White', 'Zoom', 'Strobe', 'Focus', 'Macro'] }
    ]
  }))
  await at('.rd-lead-aside .rd-btn', { hasText: 'Add lights' }).click()
  await word(`${P} .rd-lx-add`, 'colour (RGB)').click()
  await page.locator('.rd-lx-kind-new').click()
  await at('.rd-lx-newkind input[aria-label="Open Fixture Library file"]').setInputFiles(file)
  await page.waitForTimeout(400)
  await say('after file', at('.rd-lx-add .rd-say'))
  // Opened a second time by mistake: the spare one is forgotten from the list of kinds.
  await word(`${P} .rd-lx-add`, 'Wash 140').click()
  await page.locator('.rd-lx-kind-new').click()
  await at('.rd-lx-newkind input[aria-label="Open Fixture Library file"]').setInputFiles(file)
  await page.waitForTimeout(400)
  await word(`${P} .rd-lx-add`, 'Wash 140').click()
  await shot('lights-06-kinds-with-own')
  console.log(`  kinds before forgetting: ${await page.locator('.rd-lx-kind').count()}`)
  await page.locator('.rd-lx-kind-x:not([disabled])').last().click()
  console.log(`  kinds after forgetting: ${await page.locator('.rd-lx-kind').count()}`)
  await page.keyboard.press('Escape')
  await at('.rd-lead-aside .rd-btn', { hasText: 'Add lights' }).click()
})

await step('hand', async () => {
  await tile('Par 1').click()
  await tile('Par 2').click()
  await tile('Par 3').click()
  await slide(at('.rd-lx-bright input'), 0.8)
  await at('.rd-lx-swatch[title="Blue"]').click()
  await page.waitForTimeout(500)
  await shot('lights-10-hand')
  // A group of the three, named on the chip that makes it.
  await at('.rd-lx-chip-new', { hasText: 'Group' }).click()
  await page.locator('.rd-lx-pop input').fill('Front wash')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  await at('.rd-lx-chip', { hasText: 'None' }).click()
  await tile('Par 4').click(); await tile('Par 5').click(); await tile('Par 6').click()
  await at('.rd-lx-swatch[title="Warm"]').click()
  await at('.rd-lx-chip-new', { hasText: 'Group' }).click()
  await page.locator('.rd-lx-pop input').fill('Back')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  await shot('lights-11-groups')
})

await step('group chip', async () => {
  const back = at('.rd-lx-group').filter({ hasText: 'Back' })
  await back.locator('.rd-lx-chip-more').click()
  await shot('lights-12-group-open')
  await page.locator('.rd-lx-pop input').fill('Back wash')
  await page.keyboard.press('Enter')
  await at('.rd-lx-group').filter({ hasText: 'Back wash' }).locator('.rd-lx-chip-more').click()
  await page.locator('.rd-lx-pop button', { hasText: 'Change its lights' }).click()
  await tile('Mover 1').click()
  await tile('Par 4').click()
  await page.waitForTimeout(300)
  await shot('lights-13-group-lights')
  await at('.rd-lx-hand .rd-btn-main', { hasText: 'Done' }).click()
  await at('.rd-lx-group .rd-lx-chip', { hasText: 'Back wash' }).first().click()
  await say('back wash selects', at('.rd-lx-who'))
  // A third group, made and deleted.
  await at('.rd-lx-chip-new', { hasText: 'Group' }).click()
  await page.locator('.rd-lx-pop input').fill('Spare')
  await page.keyboard.press('Enter')
  await at('.rd-lx-group').filter({ hasText: 'Spare' }).locator('.rd-lx-chip-more').click()
  await page.locator('.rd-lx-pop button', { hasText: 'Delete the group' }).click()
  await page.waitForTimeout(200)
  console.log(`  groups: ${(await at('.rd-lx-group').allInnerTexts()).join(', ')}`)
})

await step('channels', async () => {
  await at('.rd-lx-chip', { hasText: 'None' }).click()
  await tile('Mover 1').click(); await tile('Mover 2').click()
  await slide(at('.rd-lx-bright input'), 1)
  await slide(at('.rd-lx-channel input[aria-label="Pan"]'), 0.25)
  await slide(at('.rd-lx-channel input[aria-label="Colour wheel"]'), 0.5)
  await page.waitForTimeout(500)
  await shot('lights-14-channels')
  await at('.rd-lx-chip', { hasText: 'None' }).click()
  // The file's light has more channels than are shown at once: the rest are asked for. It
  // goes on a second line, said with the plus at the end of the sentence.
  await at('.rd-lead-aside .rd-btn', { hasText: 'Add lights' }).click()
  await pick(word(`${P} .rd-lx-add`, 'colour (RGB)'), 'Wash 140')
  await pick(word(`${P} .rd-lx-add`, '6 channel'), '9 channel')
  await type(word(`${P} .rd-lx-add`, '4'), 1)
  await type(word(`${P} .rd-lx-add`, 'Par'), 'Wash')
  await at('.rd-lx-add .rd-tok-add').click()
  await page.locator('.rd-tok-pop input').fill('2')
  await shot('lights-15-add-on-line')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  await say('add sentence', at('.rd-lx-add .rd-say'))
  await at('.rd-lx-add .rd-btn-main').click()
  await page.waitForTimeout(400)
  await at('.rd-lx-chip-new', { hasText: 'Channel' }).click()
  await shot('lights-16-more-channels')
  await page.locator('.rd-lx-pop button', { hasText: 'Zoom' }).click()
  await slide(at('.rd-lx-channel input[aria-label="Zoom"]'), 0.4)
  await page.waitForTimeout(300)
  await say('wash hand', at('.rd-lx-channels'))
})

await step('about', async () => {
  await at('.rd-lx-chip', { hasText: 'None' }).click()
  await tile('Par 2').dblclick()
  await page.waitForTimeout(400)
  await shot('lights-20-about-one')
  await type(word(`${P} .rd-lx-about`, 'Par 2'), 'Centre')
  await say('fact', at('.rd-lx-fact .rd-say'))
  // Its address is moved onto another light's: both are marked, and one press sorts it out.
  await at('.rd-lx-fact .rd-tok', { hasText: /^4$/ }).click()
  await page.locator('.rd-tok-pop input').fill('2')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await shot('lights-21-clash')
  await say('trouble', at('.rd-lx-trouble'))
  await at('.rd-lx-trouble .rd-btn').click()
  await page.waitForTimeout(300)
  await say('fact after', at('.rd-lx-fact .rd-say'))
  console.log(`  trouble left: ${await at('.rd-lx-trouble').count()}`)
  await at('.rd-lx-fact .rd-tok', { hasText: 'colour (RGB)' }).click()
  await shot('lights-22-about-kind')
  await page.keyboard.press('Escape')
  await at('.rd-lx-chip', { hasText: /^All$/ }).click()
  await page.waitForTimeout(400)
  await shot('lights-23-about-all')
  await dark(); await shot('lights-24-about-all-dark'); await dark()
  await at('.rd-lx-who').click()
})

await step('reach', async () => {
  await at('.rd-lead .rd-tok').click()
  await page.waitForTimeout(300)
  await shot('lights-30-reach')
  const sheet = `${P} .rd-sheet`
  await page.locator(`${sheet} .rd-adder button`, { hasText: 'Send a line somewhere' }).click()
  await pick(page.locator(`${sheet} .rd-row`).nth(1).locator('.rd-tok', { hasText: 'sACN' }), 'Art-Net')
  await page.locator(`${sheet} .rd-row`).nth(1).locator('.rd-tok', { hasText: 'everything on the network' }).click()
  await page.locator('.rd-tok-pop button', { hasText: 'One address' }).click()
  await page.locator('.rd-tok-pop input').fill('10.0.0.40')
  await shot('lights-31-reach-to')
  await page.locator('.rd-tok-pop button', { hasText: 'Look for boxes' }).click()
  await page.waitForTimeout(3500)
  await shot('lights-32-reach-boxes')
  await page.keyboard.press('Enter')
  await page.locator(`${sheet} .rd-row`).nth(0).locator('.rd-tok-add').click()
  await page.locator('.rd-tok-pop input').fill('120')
  await shot('lights-33-reach-priority')
  await page.keyboard.press('Enter')
  await page.locator(`${sheet} .rd-adder button`, { hasText: 'Listen to a lighting desk' }).click()
  await page.locator(`${sheet} .rd-adder button`, { hasText: 'same instant' }).click()
  await pick(page.locator(`${sheet} .rd-tok`, { hasText: 'only watched' }), 'Mixed in')
  await pick(page.locator(`${sheet} .rd-tok`, { hasText: 'stay as they are' }), 'Fade out')
  await page.locator(`${sheet} .rd-lx-eye`).click()
  await page.waitForTimeout(1500)
  await shot('lights-34-reach-full')
  await page.locator(`${sheet} .rd-tok`, { hasText: 'whichever network port' }).click()
  await shot('lights-35-reach-port')
  await page.keyboard.press('Escape')
  for (const row of await page.locator(`${sheet} .rd-row-say`).allInnerTexts()) console.log(`  row: ${row.replace(/\s+/g, ' ').trim()}`)
  // Line 2, where the Wash is, is switched off: the page says so, and so does the light.
  await page.locator(`${sheet} .rd-row`).nth(1).locator('.rd-switch').click()
  await page.locator(`${sheet} .rd-row`).nth(2).locator('.rd-icon-btn[title="Stop sending it here"]').click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  console.log(`  sheet open after Escape: ${await page.locator(sheet).count()}`)
  await say('lead', at('.rd-lead p'))
  await at('.rd-lx-chip', { hasText: 'None' }).click()
  await tile('Wash').dblclick()
  await page.waitForTimeout(500)
  await shot('lights-37-not-connected')
  await say('wash fact', at('.rd-lx-fact'))
  await dark()
  await at('.rd-lead .rd-tok').click()
  await page.waitForTimeout(1200)
  await shot('lights-36-reach-dark')
  await page.keyboard.press('Escape')
  await dark()
  await at('.rd-lead-aside .rd-btn-main').click()
  await page.waitForTimeout(300)
  await say('lead', at('.rd-lead p'))
  await at('.rd-lx-who').click()
})

await step('save', async () => {
  await at('.rd-lx-held .rd-btn-main', { hasText: 'Save as a cue' }).click()
  await page.waitForTimeout(400)
  await shot('lights-40-saved')
  await at('.rd-lx-chip', { hasText: 'None' }).click().catch(() => {})
  await at('.rd-lx-group .rd-lx-chip', { hasText: 'Front wash' }).click()
  await at('.rd-lx-swatch[title="Red"]').click()
  await page.waitForTimeout(300)
  await at('.rd-lx-held .rd-btn', { hasText: 'Add to a cue' }).click()
  await shot('lights-41-add-to-cue')
  await page.locator('.rd-lx-held .rd-lx-pop button').first().click()
  await page.waitForTimeout(300)
  await say('note', at('.rd-lx-note'))
  await at('.rd-switch[aria-label="Blackout"]').click()
  await page.waitForTimeout(400)
  await at('.rd-lx-group .rd-lx-chip', { hasText: 'Front wash' }).click().catch(() => {})
  await at('.rd-lx-chip', { hasText: /^All$/ }).click()
  await tile('Par 1').click()
  await dark()
  await shot('lights-42-dark-blackout')
  await at('.rd-switch[aria-label="Blackout"]').click()
  await at('.rd-lx-chip', { hasText: 'None' }).click()
  await tile('Par 1').click(); await tile('Mover 1').click()
  await page.waitForTimeout(400)
  await shot('lights-43-dark')
  await dark()
  // Every line switched off: the first sentence says so, with the one press that undoes it.
  await at('.rd-lead .rd-tok').click()
  const sending = page.locator(`${P} .rd-sheet .rd-switch[aria-checked="true"][aria-label^="Send line"]`)
  while (await sending.count() > 0) await sending.first().click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await shot('lights-44-not-sent')
  await say('lead', at('.rd-lead'))
  await at('.rd-lead-aside .rd-btn-main').click()
  await page.waitForTimeout(300)
  await say('lead', at('.rd-lead'))
})

// The show has changes that are not saved, and closing can wait on being asked about them:
// the window is given a moment to close and then this run's own app is ended.
const running = app.process()
await Promise.race([app.close().catch(() => {}), new Promise(resolve => setTimeout(resolve, 4000))])
try { running.kill('SIGKILL') } catch { /* already gone */ }
console.log(`Saved to ${outDir}`)
process.exit(0)
