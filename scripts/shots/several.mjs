// Several cues held at once: picked with Shift and Ctrl, spoken of together in the panel, and
// copied, moved, skipped and deleted as one. Each step is checked by what the show then holds.
//   node scripts/shots/several.mjs <out dir>
import { start } from '../window-shots-lib.mjs'

const outDir = process.argv[2] ?? '/tmp/cuerunner-shots-several'
const { page, shot, step, press, finish } = await start({ outDir })

const panel = page.locator('.rd-cue')
const bad = []
const check = (name, ok, detail = '') => {
  if (!ok) bad.push(name)
  console.log(`  ${ok ? 'ok ' : 'BAD'} ${name}${detail === '' ? '' : `: ${detail}`}`)
}
const names = () => page.locator('.rd-press .rd-title').allInnerTexts()
const numbers = () => page.locator('.rd-press').evaluateAll(rows => rows.map(row => row.dataset.number))
const heldNames = () => page.locator('.rd-press[data-sel="true"] .rd-title').allInnerTexts()
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
// The menu's own Ctrl+Z never reaches a window driven from outside, so undo is pressed on the bar.
const undo = async () => { await page.locator('button[title="Undo"]').click(); await page.waitForTimeout(250) }

await step('picking', async () => {
  await press('Rain').click()
  await press('Doorbell').click({ modifiers: ['Shift'] })
  check('Shift takes every row between', (await heldNames()).join('|') === 'Rain|Thunder|Doorbell', (await heldNames()).join('|'))
  check('the panel speaks of them together', (await panel.locator('.rd-cue-count').innerText()) === '3 cues', await panel.locator('.rd-cue-count').innerText())
  check('no press lies open while several are held', await page.locator('.rd-press[data-open="true"]').count() === 0)
  await shot('01-three-held')
  await press('Phone').click({ modifiers: [mod] })
  check('Ctrl adds one', (await heldNames()).length === 4, (await heldNames()).join('|'))
  await press('Thunder').click({ modifiers: [mod] })
  check('Ctrl lets one go', (await heldNames()).join('|') === 'Rain|Doorbell|Phone', (await heldNames()).join('|'))
  await press('Thunder').click()
  check('a plain press holds one again', (await heldNames()).join('|') === 'Thunder' && await panel.locator('.rd-cue-name').count() === 1)
  await press('Thunder').click()
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  check('Shift and the arrows take rows too', (await heldNames()).join('|') === 'Thunder|Doorbell|Phone', (await heldNames()).join('|'))
})

await step('one-word-for-all', async () => {
  const before = (await names()).length
  await press('Rain').click()
  await press('Doorbell').click({ modifiers: ['Shift'] })
  const sentence = panel.locator('.rd-sentence')
  console.log(`  it reads: ${(await sentence.innerText()).replace(/\s+/g, ' ')}`)
  await sentence.locator('.rd-tok').first().click()
  await shot('02-what-next-open')
  await page.locator('.rd-tok-pop button', { hasText: 'start the next one too' }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  // Three cues that each start the next are one press of GO with the cue after them.
  check('the word was written to each of them', (await names()).length === before - 3 && (await sentence.innerText()).includes('start the next one too'), `${before} → ${(await names()).length} presses`)
  check('they are still held', (await panel.locator('.rd-cue-count').innerText()) === '3 cues')
  await undo()
  check('and one undo takes it back from all', (await names()).length === before, `${(await names()).length} presses`)
})

await step('levels-and-waits', async () => {
  await press('Rain').click()
  await press('Doorbell').click({ modifiers: ['Shift'] })
  const sentence = panel.locator('.rd-sentence')
  await sentence.locator('.rd-tok', { hasText: /%|levels/ }).first().click()
  await page.locator('.rd-tok-pop input').fill('55')
  await page.keyboard.press('Escape')
  check('a level is said once for all three', (await sentence.innerText()).includes('55%'), (await sentence.innerText()).replace(/\s+/g, ' '))
  await panel.locator('.rd-adder-open').click().catch(() => {})
  await panel.locator('.rd-adder button', { hasText: 'A wait before each' }).click()
  await panel.locator('.rd-line .rd-tok').first().click()
  await page.locator('.rd-tok-pop input').fill('2')
  await page.keyboard.press('Escape')
  await shot('03-level-and-wait')
  await press('Doorbell').click()
  const said = (await panel.innerText()).replace(/\s+/g, ' ')
  check('each cue took the level and the wait', said.includes('55%') && /2s/.test(said), said.slice(0, 200))
})

await step('new-numbers', async () => {
  await press('Rain').click()
  await press('Doorbell').click({ modifiers: ['Shift'] })
  await panel.locator('.rd-adder-open').click().catch(() => {})
  await panel.locator('.rd-adder button', { hasText: 'New numbers' }).click()
  const line = panel.locator('.rd-line', { hasText: 'Numbered from' })
  await line.locator('.rd-tok').nth(0).click()
  await page.locator('.rd-tok-pop input').fill('20')
  await page.keyboard.press('Escape')
  await line.locator('.rd-tok').nth(1).click()
  await page.locator('.rd-tok-pop input').fill('5')
  await page.keyboard.press('Escape')
  await line.locator('button', { hasText: 'Renumber' }).click()
  await shot('04-renumbered')
  const all = await numbers()
  check('they are numbered from 20 in fives', ['20', '25', '30'].every(n => all.includes(n)), all.join(' '))
  // A number another cue keeps is refused, in words.
  await line.locator('.rd-tok').nth(0).click()
  await page.locator('.rd-tok-pop input').fill('1')
  await page.keyboard.press('Escape')
  await line.locator('.rd-tok').nth(1).click()
  await page.locator('.rd-tok-pop input').fill('1')
  await page.keyboard.press('Escape')
  check('a number already taken is refused in words as it is typed', await line.locator('.rd-warn').count() === 1 && await line.locator('button', { hasText: 'Renumber' }).isDisabled(), await line.innerText())
  await shot('05-refused')
})

await step('copy-and-paste', async () => {
  const before = (await names()).length
  await press('Rain').click()
  await press('Thunder').click({ modifiers: ['Shift'] })
  await page.locator('.rd-order').focus()
  await page.keyboard.press(`${mod}+c`)
  await press('Clock strikes three').click()
  await page.locator('.rd-order').focus()
  await page.keyboard.press(`${mod}+v`)
  await page.waitForTimeout(300)
  const after = await names()
  check('two copied cues are pasted after the one stood on', after.length === before + 2 && after.filter(name => name === 'Rain').length === 2, `${before} → ${after.length}`)
  await undo()
  check('and the paste is one undo', (await names()).length === before, String((await names()).length))
})

await step('skip-fade-and-delete', async () => {
  await press('Rain').click()
  await press('Thunder').click({ modifiers: ['Shift'] })
  await page.locator('.rd-order').focus()
  await page.keyboard.press(`${mod}+Shift+a`)
  check('Ctrl+Shift+A skips the held cues tonight', await page.locator('.rd-press[data-disarmed="true"]').count() >= 2, String(await page.locator('.rd-press[data-disarmed="true"]').count()))
  await page.keyboard.press(`${mod}+Shift+a`)
  const before = (await names()).length
  await press('Rain').click()
  await press('Thunder').click({ modifiers: ['Shift'] })
  await panel.locator('button', { hasText: 'Fade them out later' }).click()
  await page.waitForTimeout(300)
  const withFade = await names()
  check('one fade is made for both', withFade.length === before + 1 && withFade.some(name => name === 'Fade out 2 cues'), withFade.join(' | ').slice(0, 160))
  await shot('06-fade-for-both')
  await undo()
  await press('Rain').click()
  await press('Thunder').click({ modifiers: ['Shift'] })
  await page.locator('.rd-order').focus()
  await page.keyboard.press('Delete')
  await page.waitForTimeout(200)
  check('Delete takes all that are held', (await names()).length === before - 2, `${before} → ${(await names()).length}`)
  await undo()
  check('and one undo brings them back', (await names()).length === before)
})

await step('moving-a-set', async () => {
  await press('Doorbell').click()
  await press('Phone').click({ modifiers: ['Shift'] })
  const before = await names()
  await press('Doorbell').locator('.rd-title').dragTo(press('House music out'))
  await page.waitForTimeout(400)
  const after = await names()
  const at = after.indexOf('Doorbell')
  check('dragging one of the held rows moves them all, in order', after[at + 1] === 'Phone' && at < before.indexOf('Doorbell'), after.slice(0, 6).join(' | '))
  await shot('07-set-moved')
})

await step('dark', async () => {
  // The dark rooms pick one press at a time; a set held in Build is still spoken of together there.
  await press('Rain').click()
  await press('Thunder').click({ modifiers: ['Shift'] })
  await page.locator('.rd-modes button', { hasText: 'Rehearse' }).click()
  await page.waitForTimeout(1100)
  await page.getByRole('tab', { name: 'Cue' }).or(page.locator('button', { hasText: /^Cue$/ })).first().click()
  await page.waitForTimeout(200)
  check('the set held in Build is spoken of together in Rehearse', await panel.locator('.rd-cue-count').count() === 1 && (await panel.locator('.rd-cue-count').innerText()) === '2 cues')
  await shot('08-rehearse')
})

console.log(bad.length === 0 ? 'several cues are held and edited as one' : `BAD: ${bad.join('; ')}`)
await finish()
