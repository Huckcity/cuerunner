// The show's own set-up, on the Mics page: the desk the mics are sent to, how many of its
// inputs and DCAs the show uses, who wears each mic, and the groups that go on together. The
// desk is one sentence over the grid and one sheet behind it; the scenes the grid holds are
// `scenes-view.spec.ts`, and who wears which pack is the Packs page (`mic-plot.spec.ts`).
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { buildDeskShow, closeApp, freePort, launchApp, listenOsc, liveRack, pointDeskAtOsc } from './helpers'
import {
  addGroup, addScene, allOff, chooseDesk, dcaInList, dcaList, dcaWord, deskHolds, deskSentence, expectOnNow,
  groupRow, inputsSentence, micNames, micSwitch, micsListed, micsNote, micsPage, nameMics, openCast, openDesk,
  openGroup, putSceneInShow, sceneHead, sendScene, setMic, sheetRow, showEveryMic
} from './mics'
import {
  chooseWord, closeSheet, currentPage, go, goToPage, logAbout, logLines, openActivity, openFileMenu, openWord,
  sheet, typeWord, word, wordEditor
} from './window'

let app: ElectronApplication
let page: Page

test.beforeEach(async () => {
  ;({ app, page } = await launchApp())
})

test.afterEach(async () => {
  await closeApp(app)
})

/** Two frames of the window: long enough for an edit to be drawn, and for a send it caused to have left. */
async function drawn(): Promise<void> {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

test('the Mics page is where a show’s mics, its cast and its desk are set up', async () => {
  // The show's set-up is a page of the window and not a dialog behind the file menu: the
  // menu behind the mark has no entry for it.
  const menu = await openFileMenu(page)
  await expect(menu.locator('button[data-action="new"]')).toBeVisible()
  await expect(menu.locator('button[data-action="show-settings"]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  // The application menu still carries the item, and it lands on the page.
  await app.evaluate(({ Menu, BrowserWindow }) => {
    Menu.getApplicationMenu()
      ?.getMenuItemById('file-show-settings')
      ?.click(undefined, BrowserWindow.getAllWindows()[0])
  })
  await expect.poll(() => currentPage(page)).toBe('Mics')

  // A show is set up starting from who has a mic, so on a new show that is all the page asks.
  await expect(micsPage(page).getByRole('heading', { name: 'Who has a mic?' })).toBeVisible()
  await expect(micNames(page)).toHaveCount(0)
  await nameMics(page, ['Narrator'])

  // The first name makes the page: the mic is a row, the desk is a sentence over it, and the
  // desk is counted for already, twelve inputs of which one has somebody on it.
  expect(await micsListed(page)).toEqual(['Narrator'])
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes OSC at this computer.')
  await expect(inputsSentence(page)).toContainText('Mics take the first 12 inputs on the desk.')
  await expect(micsPage(page).getByRole('button', { name: 'Show the 11 nobody is on' })).toBeVisible()

  // The cast is behind the head of the names. Someone new is given the first mic nobody is
  // on, and naming them is what the grid then calls that mic.
  const cast = await openCast(page)
  const someone = cast.getByRole('textbox', { name: 'Someone new', exact: true })
  await someone.fill('Ruth')
  await someone.press('Enter')
  await expect(cast.locator('.rd-row')).toHaveCount(1)
  await expect(cast.locator('.rd-row .rd-row-say')).toHaveText('Ruth wears mic 2.')
  await closeSheet(cast)
  expect(await micsListed(page)).toEqual(['Narrator', 'Ruth'])
})

test('the desk is one sentence and one sheet, read back as the address it will send', async () => {
  await nameMics(page, ['Narrator'])

  // Where the desk is the one thing about a show the app cannot know, so a new show points
  // at this computer, on the port and the pattern most desks take.
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes OSC at this computer.')
  let desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'The desk' })).toBeVisible()
  await expect(sheetRow(desk, 'It listens for OSC')).toHaveText('It listens for OSC on port 8000.')
  await expect(sheetRow(desk, 'A mic is switched at').locator('.rd-tok')).toHaveText('/dca/{n}/on')
  await expect(sheetRow(desk, 'A mic is switched at').locator('small'))
    .toHaveText('Mic 1 goes on with /dca/1/on 1 and off with /dca/1/on 0.')
  await closeSheet(desk)

  // Moving the desk is typing over three words: its address in the sentence, its port and
  // its pattern in the sheet. The read-back is the address the show will actually be sent to:
  // the pattern is what a mic's number is turned into.
  const port = freePort()
  await typeWord(word(deskSentence(page), 'this computer'), '10.0.0.7')
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes OSC at 10.0.0.7.')

  desk = await openDesk(page)
  await typeWord(word(desk, '8000'), port)
  await expect(sheetRow(desk, 'It listens for OSC')).toHaveText(`It listens for OSC on port ${port}.`)
  await typeWord(word(desk, '/dca/{n}/on'), '/mixer/dca/{n}')
  await expect(sheetRow(desk, 'A mic is switched at').locator('small'))
    .toHaveText('Mic 1 goes on with /mixer/dca/1 1 and off with /mixer/dca/1 0.')
  // A pattern with no place for the number has it put on the end.
  await typeWord(word(desk, '/mixer/dca/{n}'), '/mute')
  await expect(sheetRow(desk, 'A mic is switched at').locator('small'))
    .toHaveText('Mic 1 goes on with /mute/1 1 and off with /mute/1 0.')

  // An address nobody typed is a desk nobody can reach, and the sentence says that.
  await closeSheet(desk)
  const address = word(deskSentence(page), '10.0.0.7')
  const editor = await openWord(address)
  await editor.locator('input').fill('')
  await editor.locator('input').press('Enter')
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes OSC at an address not typed yet.')
})

test('the DCA count is how many mics a scene can hold, and takes nobody’s mic away', async () => {
  await nameMics(page, ['Anna', 'Ben', 'Cal'])
  await addScene(page)

  // A desk that takes OSC is only told on and off, so there are no DCAs to count: its sheet
  // has no such part.
  let desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'DCAs' })).toHaveCount(0)
  await closeSheet(desk)

  // An SQ on the network is told which DCA each mic is on. It is given its own eight when it
  // is chosen, of the twelve a new show sets aside.
  await chooseDesk(page, 'Allen & Heath SQ')
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Allen & Heath SQ' })).toBeVisible()
  await expect(desk.getByRole('heading', { name: 'DCAs' })).toBeVisible()
  const count = sheetRow(desk, 'Mics are put on')
  await expect(count).toContainText('Mics are put on 8 of its DCAs.')

  // A show that uses two of them says so, and is offered no more than the desk has.
  const editor = await openWord(count.locator('.rd-tok'))
  await expect(editor.locator('.rd-mx-nums button')).toHaveText(['0', '1', '2', '3', '4', '5', '6', '7', '8'])
  await editor.getByRole('button', { name: '2 DCAs', exact: true }).click()
  await expect(count).toContainText('Mics are put on 2 of its DCAs.')
  await closeSheet(desk)

  // The mics stay: fewer DCAs drops nobody's mic.
  expect(await micsListed(page)).toEqual(['Anna', 'Ben', 'Cal'])
  await expect(inputsSentence(page)).toContainText('Mics take the first 12 inputs on the desk.')

  // A DCA holds one thing, so a scene on this show holds two mics. Each is put on the next
  // DCA nothing is on, and the third is refused in words rather than put somewhere unsent.
  await setMic(page, 'Anna', 'Scene 1', true)
  await setMic(page, 'Ben', 'Scene 1', true)
  await expect(dcaWord(page, 'Anna', 'Scene 1')).toHaveText('DCA 1')
  await expect(dcaWord(page, 'Ben', 'Scene 1')).toHaveText('DCA 2')
  await micSwitch(page, 'Cal', 'Scene 1').click()
  await expect(micsNote(page)).toContainText('Scene 1 already uses all 2 DCAs. Mics that go on together can share one as a group.')
  await expect(micSwitch(page, 'Cal', 'Scene 1')).not.toBeChecked()
})

test('the input count sizes the show’s mics, and a show set up too large is corrected in one move', async () => {
  await nameMics(page, ['Narrator'])

  // The show's own set, as the sentence under the grid reads it: twelve inputs, of which the
  // grid shows the one somebody is on until it is asked for the rest.
  await expect(inputsSentence(page)).toContainText('Mics take the first 12 inputs on the desk.')
  await expect(micNames(page)).toHaveCount(1)
  await showEveryMic(page)
  await expect(micNames(page)).toHaveCount(12)

  // Growing the show is one number typed rather than a name per mic: the inputs are added
  // after the last, and what was there keeps its number, its name and its place.
  await typeWord(word(inputsSentence(page), '12'), 14)
  await expect(inputsSentence(page)).toContainText('Mics take the first 14 inputs on the desk.')
  await expect(micNames(page)).toHaveCount(14)
  expect((await micsListed(page)).slice(0, 2)).toEqual(['Narrator', 'Mic 2'])
  await expect(micsPage(page).locator('.rd-mx-who:has(input[data-mic]) .rd-mx-n').last()).toHaveText('14')

  // And back: a mis-sized show is one number from the right size, rather than a cross per mic.
  await typeWord(word(inputsSentence(page), '14'), 12)
  await expect(inputsSentence(page)).toContainText('Mics take the first 12 inputs on the desk.')
  await expect(micNames(page)).toHaveCount(12)

  // The count is kept once, when the word is left: Escape leaves it as it was.
  const editor = await openWord(word(inputsSentence(page), '12'))
  await editor.locator('input').fill('3')
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(inputsSentence(page)).toContainText('Mics take the first 12 inputs on the desk.')
  await expect(micNames(page)).toHaveCount(12)
})

test('a show larger than the desk has inputs says so under the grid, and is not cut down', async () => {
  await nameMics(page, ['Narrator'])

  // No desk model is in force yet, so the count goes as far as the widest any desk states,
  // 96, and no further; then a show of 49 mics is set up on a desk that takes OSC.
  await typeWord(word(inputsSentence(page), '12'), 200)
  await expect(inputsSentence(page)).toContainText('Mics take the first 96 inputs on the desk.')
  await typeWord(word(inputsSentence(page), '96'), 49)
  await expect(inputsSentence(page)).toContainText('Mics take the first 49 inputs on the desk.')

  // Point it at an SQ, which has 48 inputs: the page names the gap.
  await chooseDesk(page, 'Allen & Heath SQ')
  const past = micsPage(page).locator('.rd-mx-foot .rd-mx-warn')
  await expect(past).toHaveText('An SQ has 48 inputs, so the last mic is past its end.')

  // Said, never refused: the show keeps all 49 mics, and its own count stays within reach
  // while nothing larger is.
  await expect(inputsSentence(page)).toContainText('Mics take the first 49 inputs on the desk.')
  await showEveryMic(page)
  await expect(micNames(page)).toHaveCount(49)
  await typeWord(word(inputsSentence(page), '49'), 60)
  await expect(inputsSentence(page)).toContainText('Mics take the first 49 inputs on the desk.')

  // Brought inside the desk, the gap is gone, and the count then stops at the desk's own.
  await typeWord(word(inputsSentence(page), '49'), 48)
  await expect(past).toHaveCount(0)
  await typeWord(word(inputsSentence(page), '48'), 60)
  await expect(inputsSentence(page)).toContainText('Mics take the first 48 inputs on the desk.')
})

test('a show that keeps a mic to one DCA moves it, where one that does not can add a second', async () => {
  await nameMics(page, ['Anna', 'Ben'])
  await addScene(page)
  await chooseDesk(page, 'Allen & Heath SQ')
  await setMic(page, 'Anna', 'Scene 1', true)
  await expect(dcaWord(page, 'Anna', 'Scene 1')).toHaveText('DCA 1')

  // On unless said otherwise (a chorus master on one DCA and its members spread across
  // others is how a show is usually built), and said in the sheet of the desk it is about.
  let desk = await openDesk(page)
  const rule = sheetRow(desk, 'A mic can be on')
  await expect(rule).toHaveText('A mic can be on more than one DCA in a scene.')
  await closeSheet(desk)

  // So the list a DCA opens offers a second one beside each that is free.
  await dcaWord(page, 'Anna', 'Scene 1').click()
  await expect(dcaList(page).getByRole('button', { name: 'On DCA 3 as well', exact: true })).toBeVisible()
  await dcaList(page).getByRole('button', { name: 'On DCA 3 as well', exact: true }).click()
  await expect(dcaWord(page, 'Anna', 'Scene 1')).toHaveText('DCA 1, 3')
  // A press on one it is on takes it off that one.
  await dcaInList(page, 3).click()
  await expect(dcaWord(page, 'Anna', 'Scene 1')).toHaveText('DCA 1')
  await page.keyboard.press('Escape')
  await expect(dcaList(page)).toHaveCount(0)

  // Turned off, a mic is on one DCA in a scene.
  desk = await openDesk(page)
  await chooseWord(word(sheetRow(desk, 'A mic can be on'), 'more than one DCA'), 'One DCA')
  await expect(sheetRow(desk, 'A mic can be on')).toContainText('A mic can be on one DCA in a scene.')
  await closeSheet(desk)

  // The list offers no second DCA, and a press on another moves the mic there: the one it
  // was on loses it in the same press.
  await dcaWord(page, 'Anna', 'Scene 1').click()
  await expect(dcaList(page).locator('.rd-mx-also')).toHaveCount(0)
  await dcaInList(page, 2).click()
  await expect(dcaList(page)).toHaveCount(0)
  await expect(dcaWord(page, 'Anna', 'Scene 1')).toHaveText('DCA 2')

  // Moved onto a DCA somebody is on, the two swap places, because a DCA holds one thing.
  await setMic(page, 'Ben', 'Scene 1', true)
  await expect(dcaWord(page, 'Ben', 'Scene 1')).toHaveText('DCA 1')
  await dcaWord(page, 'Ben', 'Scene 1').click()
  await expect(dcaInList(page, 2)).toHaveAttribute('title', 'Swap places with Anna')
  await dcaInList(page, 2).click()
  await expect(dcaWord(page, 'Ben', 'Scene 1')).toHaveText('DCA 2')
  await expect(dcaWord(page, 'Anna', 'Scene 1')).toHaveText('DCA 1')
})

test('which DCA a mic follows is asked only of an SQ on the network that lets a mic be on several', async () => {
  await nameMics(page, ['Narrator'])
  const follows = (desk: ReturnType<typeof sheet>): ReturnType<typeof sheet> => sheetRow(desk, 'A mic on several DCAs follows')

  // Not on offer to a desk whose DCA levels CueRunner cannot read: a desk that takes OSC has
  // no DCAs here at all.
  let desk = await openDesk(page)
  await expect(follows(desk)).toHaveCount(0)
  await closeSheet(desk)

  // An SQ over the network that lets a mic be on more than one DCA is asked, and follows all
  // of them until told otherwise.
  await chooseDesk(page, 'Allen & Heath SQ')
  desk = await openDesk(page)
  await expect(follows(desk)).toContainText('A mic on several DCAs follows all of them.')
  await expect(follows(desk).locator('small')).toHaveText('Pulling any one of them down takes the mic down with it.')
  await chooseWord(word(follows(desk), 'all of them'), 'The highest one')
  await expect(follows(desk)).toContainText('A mic on several DCAs follows the highest one.')
  await expect(follows(desk).locator('small')).toHaveText('CueRunner moves the mic as the DCAs cross.')

  // One DCA per mic leaves nothing to choose between, so the question goes; and it comes
  // back as it was answered.
  await chooseWord(word(sheetRow(desk, 'A mic can be on'), 'more than one DCA'), 'One DCA')
  await expect(follows(desk)).toHaveCount(0)
  await chooseWord(word(sheetRow(desk, 'A mic can be on'), 'one DCA'), 'More than one DCA')
  await expect(follows(desk)).toContainText('A mic on several DCAs follows the highest one.')
  await closeSheet(desk)

  // An Avantis is told its DCAs and is not asked: only an SQ's levels can be read.
  await chooseDesk(page, 'Allen & Heath Avantis')
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'Allen & Heath Avantis' })).toBeVisible()
  await expect(sheetRow(desk, 'A mic can be on')).toContainText('A mic can be on more than one DCA in a scene.')
  await expect(follows(desk)).toHaveCount(0)
  await closeSheet(desk)

  // And an SQ reached through a MIDI port is only told on and off, which its sheet says in
  // place of any DCAs.
  await chooseDesk(page, 'Allen & Heath SQ')
  await chooseWord(word(deskSentence(page), 'over the network'), 'Through a MIDI port')
  desk = await openDesk(page)
  await expect(desk.getByRole('heading', { name: 'DCAs' })).toHaveCount(0)
  await expect(desk).toContainText('Through a MIDI port an SQ is only told on and off. Over the network it is told each mic’s DCA as well.')
})

test('a DCA carries another number on the desk, for a show whose first is not the desk’s first', async () => {
  test.setTimeout(60_000)
  await nameMics(page, ['Narrator'])
  // The numbering is the desk's own fact, so the case is run on a desk that is told its DCAs.
  await chooseDesk(page, 'Allen & Heath SQ')
  const desk = await openDesk(page)

  // Until it is said otherwise a DCA of the show is the desk's DCA of the same number, and
  // none of them has a row of its own.
  const numbered = sheetRow(desk, /^DCA \d+ here is/)
  await expect(numbered).toHaveCount(0)

  // A show told its desk numbers its DCAs differently says which one, from the ones the show
  // uses…
  const editor = await openWord(desk.locator('.rd-mx-quiet .rd-tok'))
  await expect(editor.locator('.rd-mx-nums button')).toHaveCount(8)
  await editor.getByRole('button', { name: 'DCA 1', exact: true }).click()
  // …and then which of the desk's it is: the desk's own eight and no others, so a number
  // that would address something else on the desk entirely cannot be given.
  await expect(numbered.locator('.rd-tok')).toHaveText('DCA 1')
  await expect(wordEditor(page).locator('.rd-mx-nums button')).toHaveCount(8)
  await wordEditor(page).getByRole('button', { name: 'DCA 4 on the desk', exact: true }).click()
  await expect(numbered).toHaveText('DCA 1 here is DCA 4 on the desk.')
  // Two of the show's DCAs given the same one on the desk would be told over each other.
  await expect(desk.locator('.rd-mx-warn')).toHaveText('DCA 1 and 4 here are both DCA 4 on the desk.')

  // And the cross at its end goes back to the number its place makes.
  await numbered.getByRole('button', { name: 'Send DCA 1 as DCA 1 again', exact: true }).click()
  await expect(numbered).toHaveCount(0)
  await expect(desk.locator('.rd-mx-warn')).toHaveCount(0)
})

test('the defaults take a show nobody wired to a desk of its own', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    // Nothing here but the desk's own port, and one scene with the first mic on: everything
    // else is what the defaults do. The pretend rack's cast is on the mics, so the first is
    // called by the performer wearing it.
    await liveRack(page)
    await pointDeskAtOsc(page, desk.port)
    await addScene(page)
    await setMic(page, 'Aldonza', 'Scene 1', true)
    await sendScene(sceneHead(page, 'Scene 1'))

    // The desk has not been told anything yet, so the first send says the whole show: the mic
    // the scene has on is on and the eleven it says nothing about are off, each by its own
    // number, at the address that number makes.
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received.map(message => message.address)).toEqual(
      Array.from({ length: 12 }, (_, index) => `/dca/${index + 1}/on`)
    )
    expect(desk.received.map(message => message.args[0])).toEqual([1, ...Array(11).fill(0)])

    // Now the desk is where the show says it is: there is nothing left to say, and the head
    // of the scene offers nothing to press.
    await expectOnNow(sceneHead(page, 'Scene 1'))
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk: Aldonza.')
    await drawn()
    expect(desk.received).toHaveLength(12)

    // What was sent is written down once, with what it did.
    await openActivity(page)
    await expect(logLines(page).filter({ hasText: 'Scene "Scene 1" — 1 opened, 11 closed' })).toHaveCount(1)
  } finally {
    await desk.close()
  }
})

test('a show with no desk sends nothing, however the scene moves', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // Until it is told otherwise, this show drives the test's listener: the whole show, the
    // mic that is on turned on and the rest off.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })

    // A show pointed at no desk says so in its opening sentence, and has no desk to set up.
    await chooseDesk(page, 'No desk')
    await expect(deskSentence(page)).toHaveText('This show sends its mics to no desk.')
    await expect(micsPage(page).getByRole('button', { name: 'The desk', exact: true })).toHaveCount(0)

    // There is nothing to send to: All off, which would turn the mic off, cannot be pressed,
    // and neither can the send a changed scene would be owed.
    await expect(allOff(page)).toBeDisabled()
    await setMic(page, 'Sancho', 'Scene 1', true)
    const send = sceneHead(page, 'Scene 1').locator('.rd-mx-send')
    await expect(send).toBeDisabled()
    await expect(send).toHaveAttribute('title', 'This show has no desk to send to')

    // A cue that sends the scene still runs when GO reaches it, and puts nothing on the wire.
    await putSceneInShow(page, 'Scene 1')
    await go(page)
    await openActivity(page)
    await expect(logAbout(page, '1 Scene 1').filter({ hasText: 'Scene "Scene 1"' })).toHaveCount(1)
    await drawn()
    expect(desk.received).toHaveLength(12)
  } finally {
    await desk.close()
  }
})

test('a group’s mics are changed in its own sheet, and the desk is told each one that moved', async () => {
  test.setTimeout(60_000)
  const desk = await listenOsc(freePort())

  try {
    await buildDeskShow(page, desk.port)

    // A group is mics that go on together. It turns nothing on itself: putting it on in a
    // scene is what does, and its row stands for the whole group, its name and who is in it.
    await setMic(page, 'Ruth', 'Scene 1', false)
    await addGroup(page, 'Principals', ['Ruth', 'Sancho'])
    await setMic(page, 'Principals', 'Scene 1', true)

    // A send writes each member's mic by its own number, at the address that number makes:
    // the two the group brings are on and the ten the scene says nothing about are off.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(12)
    expect(desk.received[0]).toEqual({ address: '/dca/1/on', args: [1] })
    expect(desk.received[1]).toEqual({ address: '/dca/2/on', args: [1] })
    expect(desk.received.slice(2).map(message => message.args[0])).toEqual(Array(10).fill(0))
    await expectOnNow(sceneHead(page, 'Scene 1'))

    // Who is in it is changed in the group's own sheet, which says where the group is on.
    // A third mic pressed in is on in every scene the group is on in, and the scene the desk
    // is in is owed a send for it.
    const group = await openGroup(page, 'Principals')
    await expect(group.locator('.rd-say')).toHaveText('These 2 mics go on and off together in Scene 1.')
    await group.getByRole('switch', { name: /Cervantes$/ }).click()
    await expect(group.locator('.rd-say')).toHaveText('These 3 mics go on and off together in Scene 1.')
    await closeSheet(group)
    await expect(groupRow(page, 'Principals').locator('.rd-mx-members-of')).toHaveText('3 mics')
    await expect(micSwitch(page, 'Cervantes', 'Scene 1')).toBeChecked()
    await expect(sceneHead(page, 'Scene 1').locator('.rd-mx-send')).toHaveText('Send again')
    await drawn()
    expect(desk.received).toHaveLength(12)

    // The send says the one mic that moved.
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(13)
    expect(desk.received[12]).toEqual({ address: '/dca/3/on', args: [1] })
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk: Ruth, Sancho and Cervantes.')

    // Removing the group takes it out of the scene it was on in, and its mics with it.
    const again = await openGroup(page, 'Principals')
    await again.getByRole('button', { name: 'Remove this group', exact: true }).click()
    await expect(again).toHaveCount(0)
    await expect(groupRow(page, 'Principals')).toHaveCount(0)
    for (const member of ['Ruth', 'Sancho', 'Cervantes']) await expect(micSwitch(page, member, 'Scene 1')).not.toBeChecked()
    await sendScene(sceneHead(page, 'Scene 1'))
    await expect.poll(() => desk.received.length).toBe(16)
    expect(desk.received.slice(13).map(message => message.args[0])).toEqual([0, 0, 0])
    await expect(deskHolds(page)).toHaveText('Scene 1 is on the desk.')
  } finally {
    await desk.close()
  }
})

test('a sheet closes from Escape, its cross and a press behind it, and keeps what was half typed', async () => {
  await nameMics(page, ['Narrator'])
  const button = micsPage(page).getByRole('button', { name: 'The desk', exact: true })

  // The sheet takes the keyboard as it opens: Escape closes it from wherever the cursor is
  // inside, without stopping the show, and the keyboard goes back to the press that opened it.
  let desk = await openDesk(page)
  await expect(desk).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(desk).toHaveCount(0)
  await expect(button).toBeFocused()

  // An open word takes the first Escape and the sheet the next, so a number half typed is
  // dropped by the one press that says so and by no other.
  desk = await openDesk(page)
  let editor = await openWord(word(desk, '8000'))
  await editor.locator('input').fill('9001')
  await page.keyboard.press('Escape')
  await expect(wordEditor(page)).toHaveCount(0)
  await expect(desk).toBeVisible()
  await expect(sheetRow(desk, 'It listens for OSC')).toHaveText('It listens for OSC on port 8000.')

  // So does the cross in its head. Half typed is a state a sheet can be in, and closing it is
  // not a way to lose that: the port typed and not yet kept is kept as the sheet goes.
  editor = await openWord(word(desk, '8000'))
  await editor.locator('input').fill('9002')
  await closeSheet(desk)
  desk = await openDesk(page)
  await expect(sheetRow(desk, 'It listens for OSC')).toHaveText('It listens for OSC on port 9002.')

  // And so does a press on the dimmed page behind it, which loses nothing either.
  editor = await openWord(word(desk, '9002'))
  await editor.locator('input').fill('9003')
  await page.locator('.rd-veil').click({ position: { x: 5, y: 5 } })
  await expect(desk).toHaveCount(0)
  desk = await openDesk(page)
  await expect(sheetRow(desk, 'It listens for OSC')).toHaveText('It listens for OSC on port 9003.')
  await closeSheet(desk)

  // The page behind was only ever looked at: it is still the Mics page.
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes OSC at this computer.')
  await goToPage(page, 'Order')
})
