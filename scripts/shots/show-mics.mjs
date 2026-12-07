// The mics from the dark rooms: the scene the desk is on is one sentence beside the show, and
// its word sends another scene by hand. Each step is checked by what the sentence then says.
//   node scripts/shots/show-mics.mjs <out dir>
import { start } from '../window-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/cuerunner-shots-show-mics'
const { page, shot, step, rail, finish } = await start({ outDir })
page.setDefaultTimeout(5000)

const mx = '[data-page="mics"]'
const bad = []
const check = (name, ok, detail = '') => {
  if (!ok) bad.push(name)
  console.log(`  ${ok ? 'ok ' : 'BAD'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}
const line = page.locator('.rd-showmics')
const said = async () => (await line.locator('.rd-sentence').innerText()).replace(/\s+/g, ' ').trim()
const room = async name => { await page.locator('.rd-modes button', { hasText: name }).click(); await page.waitForTimeout(1100) }

await step('nothing-sent', async () => {
  await room('Show')
  check('before anything is sent it says so', (await said()) === 'Mics are on no scene yet.', await said())
  await shot('01-nothing-sent')
})

await step('sent-from-build', async () => {
  await room('Build')
  await rail('Mics')
  await page.locator(`${mx} .rd-mx-send`).first().click(); await page.waitForTimeout(500)
  await room('Show')
  check('a scene sent in Build is the one it names', (await said()) === 'Mics are on Act One.', await said())
  check('and it offers nothing to send again', await line.locator('.rd-showmics-again').count() === 0)
  await shot('02-on-act-one')
})

await step('sending-by-hand', async () => {
  await line.locator('.rd-tok').click()
  await shot('03-scenes-open')
  const offered = await page.locator('.rd-showmics .rd-tok-pop button').allInnerTexts()
  check('its word is every scene, and all mics off', offered.length >= 2 && offered[offered.length - 1] === 'All mics off', offered.join(' | '))
  await page.locator('.rd-showmics .rd-tok-pop button').nth(1).click(); await page.waitForTimeout(500)
  check('choosing one sends it', (await said()) === `Mics are on ${offered[1]}.`, await said())
  check('and the word closes', await page.locator('.rd-tok-pop').count() === 0)
  await line.locator('.rd-tok').click()
  await page.locator('.rd-showmics .rd-tok-pop button', { hasText: 'All mics off' }).click(); await page.waitForTimeout(500)
  check('all mics off is said plainly', (await said()) === 'Mics are all off.', await said())
  await shot('04-all-off')
})

await step('rehearse', async () => {
  await room('Rehearse')
  check('the Rehearse room has the same line', (await said()) === 'Mics are all off.', await said())
  await line.locator('.rd-tok').click()
  await shot('05-rehearse-open')
  await page.keyboard.press('Escape')
})

console.log(bad.length === 0 ? 'a scene is sent by hand from the dark rooms' : `BAD: ${bad.join('; ')}`)
await finish()
