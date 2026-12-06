// Screenshots of the Packs page, driving its real controls: receivers added by hand and
// changed, the pretend rack for live readings, a pack opened and handed to someone else,
// the warning lines changed where the verdict is given, and both rooms.
//   node scripts/rd-shots/packs.mjs <out dir>
import { start } from '../redesign-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/rd-shots-packs'
const { app, page, shot, step, rail, dark, click } = await start({ outDir })

const P = '[data-page="packs"]'
const sheet = '.rd-sheet'
const tok = (scope, text) => page.locator(`${scope} .rd-tok`, { hasText: text }).first()
const type = async text => { await page.keyboard.press('Control+A'); await page.keyboard.type(text); await page.keyboard.press('Enter'); await page.waitForTimeout(250) }
const say = async (label, locator) => console.log(`  ${label}: ${(await locator.first().innerText().catch(() => '(missing)')).replace(/\s+/g, ' ').slice(0, 220)}`)

await step('blank', async () => {
  await rail('Packs')
  await shot('01-blank')
  await click(`${P} .rd-blank .rd-pk-menu > button`)
  await shot('02-blank-by-hand')
  await page.keyboard.press('Escape')
})

await step('by-hand-http', async () => {
  await click(`${P} .rd-blank .rd-pk-menu > button`)
  await click(`${P} .rd-pk-choice`, { hasText: 'A web page of readings' })
  await page.waitForTimeout(400)
  await shot('03-http-new-address-open')
  await type('http://10.0.0.20/telemetry')
  await say('sentence', page.locator(`${sheet} .rd-sentence`))
  // The quiet "+": how often it is asked.
  await click(`${sheet} .rd-tok-add`)
  await shot('04-http-plus')
  await click(`${sheet} .rd-tok-pop button`, { hasText: 'How often' })
  await page.waitForTimeout(200)
  await shot('05-http-poll-open')
  await type('5')
  await click(`${sheet} .rd-tok-add`)
  await click(`${sheet} .rd-tok-pop button`, { hasText: 'How long' })
  await type('3')
  await say('sentence', page.locator(`${sheet} .rd-sentence`))
  await tok(sheet, 'Receiver rack').click()
  await type('Stage left rack')
  await page.waitForTimeout(2500)
  await shot('06-http-set')
  await say('standing', page.locator(`${sheet} .rd-pk-verdict`))
  // Back to the usual takes the clause away again.
  await tok(sheet, '5 seconds').click()
  await click(`${sheet} .rd-tok-pop .rd-link`)
  await say('sentence after back', page.locator(`${sheet} .rd-sentence`))
  // Another kind of thing altogether.
  await tok(sheet, 'a web page of readings').click()
  await shot('07-kind-open')
  await click(`${sheet} .rd-tok-pop button`, { hasText: 'A file of readings' })
  // Another kind is reached another way: its address is open, waiting to be typed.
  await shot('07b-kind-changed-address-open')
  await type('/tmp/no-such-readings.json')
  await say('sentence as file', page.locator(`${sheet} .rd-sentence`))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1200)
  await shot('08-page-one-receiver')
  await say('row', page.locator(`${P} .rd-pk-rx`))
})

await step('by-hand-ewdx', async () => {
  await click(`${P} .rd-part-h .rd-pk-menu > button`)
  await shot('09-add-by-hand-menu')
  await click(`${P} .rd-pk-choice`, { hasText: 'Sennheiser' })
  await page.waitForTimeout(300)
  await type('192.0.2.10')
  await page.waitForTimeout(500)
  await shot('10-ewdx-needs-password')
  await page.locator(`${sheet} .rd-pk-pass input`).fill('not-a-real-password')
  await click(`${sheet} .rd-pk-pass .rd-btn`)
  await page.waitForTimeout(1500)
  await shot('11-ewdx-password-held')
  await say('held', page.locator(`${sheet} .rd-pk-held`))
  await say('standing', page.locator(`${sheet} .rd-pk-verdict`))
  await click(`${sheet} .rd-pk-remove`)
  await page.waitForTimeout(400)
  // And the file one goes too, back to nothing.
  await click(`${P} .rd-pk-rx`)
  await click(`${sheet} .rd-pk-remove`)
  await page.waitForTimeout(400)
  await say('after removing both', page.locator(`${P} .rd-blank h2`))
})

await step('look', async () => {
  await click(`${P} .rd-blank .rd-btn-main`)
  await page.waitForTimeout(4500)
  await shot('12-looked')
})

await step('rack', async () => {
  await click(`${P} .rd-blank .rd-btn:not(.rd-btn-main)`)
  await page.waitForTimeout(2600)
  await shot('20-rack')
  await say('lead', page.locator(`${P} .rd-lead p`))
  await say('levels', page.locator(`${P} .rd-pk-levels`))
})

await step('pack', async () => {
  await click(`${P} .rd-pk-tile-main`)
  await shot('21-pack-open')
  await page.locator(`${sheet} .rd-tok`).nth(1).click().catch(() => {})
  await page.waitForTimeout(200)
  await shot('22-pack-who-open')
  // Hand it to somebody else: that is a swap, and the pack remembers it.
  await page.locator(`${sheet} .rd-pk-people button:not([data-on="true"])`).nth(3).click()
  await page.waitForTimeout(300)
  await say('sentence', page.locator(`${sheet} .rd-sentence`))
  await page.locator(`${sheet} .rd-tok`).nth(2).click()
  await page.waitForTimeout(200)
  await shot('23-pack-channel-open')
  // Escape closes the open word and leaves the sheet up; the readings have moved on meanwhile.
  await page.waitForTimeout(2500)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  console.log(`  sheet still up after Escape on an open word: ${await page.locator(sheet).count() === 1}`)
  await page.locator(`${sheet} .rd-tok`).nth(0).click()
  await type('Pack A')
  await page.locator(`${sheet} .rd-pk-notes`).fill('Tape the aerial down')
  await page.locator(`${sheet} h2`).click()
  await page.waitForTimeout(300)
  await shot('24-pack-swapped')
  await say('events', page.locator(`${sheet} .rd-pk-events`))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await shot('25-rack-after-swap')
  await say('tile past', page.locator(`${P} .rd-pk-past`))
})

await step('stray', async () => {
  // A pack taken off the list is still on the air: it stays as a card, and joins the list
  // again the moment somebody is said to be wearing it.
  await click(`${P} .rd-pk-tile-main`, { hasText: 'Pack 12' })
  await click(`${sheet} .rd-pk-remove`)
  await page.waitForTimeout(500)
  await page.locator(`${P} .rd-pk-tile[data-listed="false"]`).scrollIntoViewIfNeeded()
  await shot('26-stray')
  await click(`${P} .rd-pk-tile[data-listed="false"] .rd-pk-tile-main`)
  await shot('27-stray-open')
  await page.locator(`${sheet} .rd-tok`).nth(1).click()
  await page.locator(`${sheet} .rd-pk-people input`).fill('Understudy')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  await say('sentence', page.locator(`${sheet} .rd-sentence`))
  await shot('28-stray-listed')
  await page.keyboard.press('Escape')
  console.log(`  cards not in the list: ${await page.locator(`${P} .rd-pk-tile[data-listed="false"]`).count()}`)
})

await step('levels', async () => {
  await tok(`${P} .rd-pk-levels`, '25%').click()
  await page.waitForTimeout(200)
  await shot('30-level-open')
  await type('96')
  await page.waitForTimeout(600)
  await say('lead at 96', page.locator(`${P} .rd-lead p`))
  await shot('31-level-96')
  await click(`${P} .rd-pk-levels .rd-tok-add`)
  await shot('32-levels-plus')
  await click(`${P} .rd-pk-levels .rd-tok-pop button`, { hasText: 'signal' })
  await page.waitForTimeout(200)
  await shot('33-weak-open')
  await type('70')
  await click(`${P} .rd-pk-levels .rd-tok-add`)
  await click(`${P} .rd-pk-levels .rd-tok-pop button`, { hasText: 'gone' })
  await type('12')
  await say('levels', page.locator(`${P} .rd-pk-levels`))
  await shot('34-levels-all')
  await tok(`${P} .rd-pk-levels`, '96%').click()
  await type('25')
  await tok(`${P} .rd-pk-levels`, 'dBm').click()
  await click(`${P} .rd-pk-levels .rd-tok-pop .rd-link`)
  await tok(`${P} .rd-pk-levels`, '12 seconds').click()
  await click(`${P} .rd-pk-levels .rd-tok-pop .rd-link`)
  await page.waitForTimeout(300)
  await say('levels back', page.locator(`${P} .rd-pk-levels`))
})

await step('copy', async () => {
  await click(`${P} .rd-lead .rd-pk-menu > button`)
  await shot('40-copy-menu')
  await click(`${P} .rd-lead .rd-pk-choice`, { hasText: 'The check' })
  await page.waitForTimeout(300)
  console.log('  copied check:\n' + (await page.evaluate(() => navigator.clipboard.readText()).catch(e => String(e))).split('\n').slice(0, 4).map(line => '    ' + line).join('\n'))
  await page.waitForTimeout(1700)
  await click(`${P} .rd-lead .rd-pk-menu > button`)
  await click(`${P} .rd-lead .rd-pk-choice`, { hasText: 'The report' })
  await page.waitForTimeout(300)
  const report = await page.evaluate(() => navigator.clipboard.readText()).catch(e => String(e))
  console.log('  copied report:\n' + report.split('\n').slice(0, 3).concat(report.split('\n').slice(-2)).map(line => '    ' + line).join('\n'))
})

await step('new-pack', async () => {
  await page.locator(`${P} .rd-pk-new`).scrollIntoViewIfNeeded()
  await click(`${P} .rd-pk-new`)
  await page.waitForTimeout(300)
  await shot('50-new-pack')
  await page.locator(`${sheet} .rd-tok`).nth(2).click()
  await page.locator(`${sheet} .rd-pk-people input`).fill('stage-box-7')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  await shot('51-new-pack-typed-channel')
  await say('sentence', page.locator(`${sheet} .rd-sentence`))
  await click(`${sheet} .rd-pk-remove`)
  await page.waitForTimeout(300)
})

await step('receivers', async () => {
  await page.locator(`${P} .rd-pk-rx`).first().scrollIntoViewIfNeeded()
  await click(`${P} .rd-pk-rx`)
  await shot('60-pretend-rack-sheet')
  await page.keyboard.press('Escape')
  await click(`${P} .rd-part-h .rd-pk-menu > button`)
  await shot('61-by-hand-with-rack')
  await click(`${P} .rd-pk-choice`, { hasText: 'A file of readings' })
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1500)
  await page.locator(`${P} .rd-pk-rx`).last().scrollIntoViewIfNeeded()
  await shot('62-receivers-two')
  await say('second row', page.locator(`${P} .rd-pk-rx`).last())
})

await step('dark', async () => {
  await dark()
  await page.locator(`${P}`).evaluate(el => { el.scrollTop = 0 })
  await shot('70-dark-rack')
  await click(`${P} .rd-pk-tile-main`)
  await page.locator(`${sheet} .rd-tok`).nth(1).click()
  await shot('71-dark-pack')
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
  await tok(`${P} .rd-pk-levels`, '10%').click()
  await shot('72-dark-level-open')
  await page.keyboard.press('Escape')
  await page.locator(`${P} .rd-pk-rx`).last().scrollIntoViewIfNeeded()
  await click(`${P} .rd-pk-rx >> nth=-1`)
  await page.waitForTimeout(300)
  await shot('73-dark-receiver')
  await click(`${sheet} .rd-pk-remove`)
  await page.locator(`${P}`).evaluate(el => { el.scrollTop = el.scrollHeight })
  await shot('74-dark-foot')
  await dark()
})

await step('keys', async () => {
  // Space is still GO and Escape still Stop while the page is up: nothing here may swallow them.
  const fold = await page.locator(`${P} .rd-pfold, ${P} .rd-classic-host`).count()
  console.log(`  folds or classic hosts on the page: ${fold}`)
})

// Quitting asks whether to keep the changes, which nobody is here to answer: give it a
// moment, then stop this run's own app by its process id.
const pid = app.process().pid
await Promise.race([app.close().catch(() => {}), new Promise(resolve => setTimeout(resolve, 4000))])
try { process.kill(pid) } catch { /* already gone */ }
console.log(`Saved to ${outDir}`)
process.exit(0)
