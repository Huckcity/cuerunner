/**
 * The Mics page, as an operator works it.
 *
 * The page is a grid: a row for every mic somebody is on, by the desk input it is plugged
 * into; a column for every scene; a switch where a mic is on in a scene. Over the grid is one
 * sentence about the desk the mics are sent to, whose words change which desk it is and where,
 * and a line saying what the desk holds now. What is set once is in three sheets: the desk's
 * (its port, its channel, its DCAs, the keys on it), the cast (who wears each mic), and one
 * for each group of mics that go on together.
 *
 * What the classic window kept in two places is all here: its Scenes view (a row per DCA, a
 * strip or an ensemble picked into a cell, a lock, an "Out" column) is this grid (a row per
 * mic, a switch, no lock, the All off button), and its Show Settings dialog (Channels, Cast)
 * is the desk's sentence, the two sheets and the sentence under the grid that counts the
 * inputs. The mic plot is the Packs page.
 *
 * The rest of the window is `window.ts`; launching, the fake desks and OSC are `helpers.ts`.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { chooseWord, closeSheet, goToPage, mainPage, packCards, sheet, typeWord, word } from './window.ts'

// ── The page ─────────────────────────────────────────────────────────────────

/** The Mics page. On a show where nobody has a mic yet it holds one question and one field. */
export function micsPage(page: Page): Locator {
  return page.locator('.rd-page[data-page="mics"]')
}

/** Goes to the Mics page by the rail, and leaves the window alone when it is already there. */
export async function openMics(page: Page): Promise<void> {
  if (await mainPage(page).getAttribute('data-view') !== 'mics') await goToPage(page, 'Mics')
  await expect(micsPage(page)).toBeVisible()
}

/**
 * The pretend rack: twelve packs that are not real, with twelve people wearing them, each on
 * one of the show's twelve mics (Aldonza on mic 1, Sancho on mic 2, …). It is added from the
 * Packs page of a show that has no packs, and the window is left on that page.
 */
export async function liveRack(page: Page): Promise<void> {
  await goToPage(page, 'Packs')
  await page.locator('.rd-page[data-page="packs"]').getByRole('button', { name: 'Try with a pretend rack', exact: true }).click()
  await expect(packCards(page)).toHaveCount(12)
}

// ── Mics: the rows ───────────────────────────────────────────────────────────

/**
 * Names mics in the order they are plugged into the desk, the way the page asks for them:
 * the first into the one field of a page with no mics, the rest into "Name the next mic",
 * Enter after each. A name goes on the first input nobody is on.
 */
export async function nameMics(page: Page, names: string[]): Promise<void> {
  await openMics(page)
  for (const name of names) {
    const first = micsPage(page).getByRole('textbox', { name: 'Name of the first mic', exact: true })
    const field = await first.count() > 0 ? first : micsPage(page).getByRole('textbox', { name: 'Name the next mic', exact: true })
    await field.fill(name)
    await field.press('Enter')
    await expect(micsPage(page).locator(`input[data-mic][value=${JSON.stringify(name)}]`)).toHaveCount(1)
  }
}

/** The name fields of the mics that have a row, top to bottom. A mic nobody has named shows who wears it, or "Mic 3". */
export function micNames(page: Page): Locator {
  return micsPage(page).locator('input[data-mic]')
}

/** The name of the mic on this desk input, where it is typed over. Kept on Enter or on leaving the field. */
export function micName(page: Page, input: number): Locator {
  return micsPage(page).getByRole('textbox', { name: `Name of mic ${input}`, exact: true })
}

/** What the rows call their mics, top to bottom: the name typed, else who wears it, else "Mic 3". */
export async function micsListed(page: Page): Promise<string[]> {
  return micNames(page).evaluateAll(fields => fields.map(field => (field as HTMLInputElement).value || (field as HTMLInputElement).placeholder))
}

/**
 * The sentence under the grid that counts the desk inputs the mics take ("Mics take the first
 * 12 inputs on the desk."). Its number is a word, and beside it is the press that shows the
 * mics nobody is on.
 */
export function inputsSentence(page: Page): Locator {
  return micsPage(page).locator('.rd-mx-foot p').first()
}

/** Shows every input, the ones nobody is on as well. A show whose mics all have somebody has no such press. */
export async function showEveryMic(page: Page): Promise<void> {
  await micsPage(page).getByRole('button', { name: /^Show the \d+ nobody is on$/ }).click()
  await expect(micsPage(page).getByRole('button', { name: 'Hide the ones nobody is on', exact: true })).toBeVisible()
}

// ── Scenes: the columns ──────────────────────────────────────────────────────

/**
 * The heads of the scenes' columns, left to right: the name, typed over where it stands, the
 * cross that removes the scene, and Send. `data-now` is "true" on the one the desk is in.
 */
export function sceneHeads(page: Page): Locator {
  return micsPage(page).locator('.rd-mx-head:not(.rd-mx-head-add)')
}

/** The head of the scene with this name. */
export function sceneHead(page: Page, name: string): Locator {
  return micsPage(page).locator(`.rd-mx-head:has(input[data-scene][value=${JSON.stringify(name)}])`)
}

/** A scene's name, in the head of its column. Kept on Enter or on leaving the field. */
export function sceneName(head: Locator): Locator {
  return head.getByRole('textbox', { name: 'Scene name', exact: true })
}

/** The scenes' names, left to right. */
export async function sceneNames(page: Page): Promise<string[]> {
  return sceneHeads(page).locator('input[data-scene]').evaluateAll(fields => fields.map(field => (field as HTMLInputElement).value))
}

/**
 * Adds a scene after the last one. It starts as a copy of the scene before it, called
 * "Scene 3" by its place, with the cursor in its name: the name passed is typed over that,
 * and Enter keeps it.
 */
export async function addScene(page: Page, name?: string): Promise<void> {
  const count = await sceneHeads(page).count()
  await micsPage(page).locator('.rd-mx-head-add').getByRole('button', { name: 'Scene', exact: true }).click()
  await expect(sceneHeads(page)).toHaveCount(count + 1)
  const field = sceneName(sceneHeads(page).nth(count))
  await expect(field).toBeFocused()
  if (name !== undefined) await field.fill(name)
  await field.press('Enter')
  if (name !== undefined) await expect(sceneHead(page, name)).toHaveCount(1)
}

/** Types a new name over a scene's and presses Enter. */
export async function renameScene(head: Locator, name: string): Promise<void> {
  const field = sceneName(head)
  await field.fill(name)
  await field.press('Enter')
}

/** Removes a scene by the cross in its head, which shows when the pointer is over the head. */
export async function removeScene(head: Locator): Promise<void> {
  await head.hover()
  await head.locator('.rd-mx-drop').click()
}

/**
 * Sends a scene to the desk by the press in its head: "Send", or "Send again" once the scene
 * has changed under the desk. The scene the desk is in, unchanged, has no such press: its head
 * reads "On now" (`expectOnNow`).
 */
export async function sendScene(head: Locator): Promise<void> {
  await head.locator('.rd-mx-send').click()
}

/** The desk is in this scene and holds all of it: the head reads "On now" and offers nothing to send. */
export async function expectOnNow(head: Locator): Promise<void> {
  await expect(head).toHaveAttribute('data-now', 'true')
  await expect(head.locator('.rd-mx-onnow')).toHaveText('On now')
  await expect(head.locator('.rd-mx-send')).toHaveCount(0)
}

/**
 * The line over the grid that says what the desk holds: "Scene 1 is on the desk: Ruth and
 * Sancho.", "Every mic is off.", or "Nothing has been sent to the desk yet."
 */
export function deskHolds(page: Page): Locator {
  return micsPage(page).locator('.rd-mx-now p')
}

/** All off: turns every mic off at the desk, now. What the classic window drew as the "Out" column. */
export function allOff(page: Page): Locator {
  return micsPage(page).locator('.rd-mx-now').getByRole('button', { name: 'All off', exact: true })
}

/** What the page says when a press could not be done, or the desk did not take a scene. */
export function micsNote(page: Page): Locator {
  return micsPage(page).locator('.rd-mx-note')
}

// ── Scenes in the show ───────────────────────────────────────────────────────

/**
 * The cues that send a scene, under its column in the row "In the show": each a chip with
 * the cue's number. Pressing one goes to the Order page standing on that cue.
 */
export function sceneCues(page: Page, scene: string): Locator {
  return micsPage(page).locator('.rd-mx-cue:not(.rd-mx-cue-add)')
    .and(page.getByTitle(new RegExp(` sends ${escape(scene)}\\. Show it in the order\\.$`)))
}

/**
 * Adds a cue that sends a scene, by the plus under its column: after the cue being stood on
 * in the order, or at the end. The new cue is the one stood on, named for the scene.
 */
export async function putSceneInShow(page: Page, scene: string): Promise<void> {
  const count = await sceneCues(page, scene).count()
  await micsPage(page).locator('.rd-mx-cue-add')
    .and(page.getByTitle(new RegExp(`^Add a cue that sends ${escape(scene)}(, after .*)?$`))).click()
  await expect(sceneCues(page, scene)).toHaveCount(count + 1)
}

/**
 * The mics, from the Rehearse and Show rooms: one sentence beside the show that says which
 * scene the desk is on ("Mics are on Scene 1.", "Mics are all off.", "Mics are on no scene
 * yet."). Its word is every scene of the show and "All mics off", and choosing one sends it by
 * hand (`chooseWord(showMics(page).locator('.rd-tok'), 'Scene 2')`). `data-behind` is "true"
 * when the scene has changed under the desk, and a "Send again" button is there then. A show
 * with no desk or no scenes has no such line.
 */
export function showMics(page: Page): Locator {
  return page.locator('.rd-showmics')
}

// ── A mic in a scene ─────────────────────────────────────────────────────────

/**
 * The switch of one mic, or one group, in one scene. `who` is what the row calls it: the
 * mic's name, else who wears it, else "Mic 3". It is checked when the mic is on in the scene,
 * by itself or with a group it is in (`data-group` is "true" then).
 */
export function micSwitch(page: Page, who: string, scene: string): Locator {
  return micsPage(page).getByRole('switch', { name: `${who} in ${scene}`, exact: true })
}

/** Turns a mic or a group on or off in a scene, and waits until the switch says so. */
export async function setMic(page: Page, who: string, scene: string, on: boolean): Promise<void> {
  const target = micSwitch(page, who, scene)
  if (await target.getAttribute('aria-checked') !== String(on)) await target.click()
  await expect(target).toHaveAttribute('aria-checked', String(on))
}

/**
 * The DCA said beside a switch ("DCA 2", "DCA 1, 3"). Only a desk that is told which DCA a
 * mic is on has these: an SQ or an Avantis over the network. Pressing it opens `dcaList`.
 */
export function dcaWord(page: Page, who: string, scene: string): Locator {
  return micsPage(page).locator('.rd-mx-dca').and(page.getByLabel(new RegExp(`^${escape(who)} is on DCA [\\d, and]+ in ${escape(scene)}$`)))
}

/**
 * What a DCA word opens: the scene's DCAs, each with who is on it. A press on one moves the
 * mic there (and whoever was there takes its place); the plus beside a free one puts the mic
 * on that DCA as well, where the show lets a mic be on more than one.
 */
export function dcaList(page: Page): Locator {
  return page.locator('.rd-mx-pop')
}

/** A DCA in the open list, by its number: the press that moves the mic there. */
export function dcaInList(page: Page, number: number): Locator {
  return dcaList(page).locator('.rd-mx-fader').nth(number - 1).locator('button').first()
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// ── Groups ───────────────────────────────────────────────────────────────────

/**
 * Makes a group of mics that go on together, the way the page does it: the press under the
 * grid adds a row with the cursor in its name, and the row's own button opens the sheet where
 * the mics are pressed in. The sheet is closed again. The group is off in every scene until
 * its switch is pressed (`setMic(page, 'Chorus', 'Scene 1', true)`).
 */
export async function addGroup(page: Page, name: string, mics: string[]): Promise<void> {
  const row = groupRow(page, name)
  await micsPage(page).getByRole('button', { name: 'A group of mics that go on together', exact: true }).click()
  const field = micsPage(page).locator('input[data-group]').last()
  await expect(field).toBeFocused()
  await field.fill(name)
  await field.press('Enter')
  const members = await openGroup(page, name)
  for (const mic of mics) {
    const member = members.getByRole('switch', { name: new RegExp(`^\\d+\\s*${escape(mic)}$`) })
    await member.click()
    await expect(member).toHaveAttribute('aria-checked', 'true')
  }
  await closeSheet(members)
  await expect(row.locator('.rd-mx-members-of')).toHaveText(mics.length === 1 ? '1 mic' : `${mics.length} mics`)
}

/** A group's row in the grid: its name, and a button that counts its mics and names them in its tooltip. */
export function groupRow(page: Page, name: string): Locator {
  return micsPage(page).locator(`.rd-mx-who:has(input[data-group][value=${JSON.stringify(name)}])`)
}

/** Opens a group's sheet from its row and gives it back: a switch for every mic, and Remove this group. */
export async function openGroup(page: Page, name: string): Promise<Locator> {
  await groupRow(page, name).locator('.rd-mx-members-of').click()
  const opened = sheet(page, name)
  await expect(opened).toBeVisible()
  return opened
}

// ── The cast ─────────────────────────────────────────────────────────────────

/**
 * Opens the cast from the head of the names and gives back the sheet: a sentence for each
 * person ("Ruth plays Aldonza and wears mic 1."), whose words are their name, their part and
 * their mic, and a field at its foot for someone new.
 */
export async function openCast(page: Page): Promise<Locator> {
  await openMics(page)
  await micsPage(page).getByRole('button', { name: 'Cast', exact: true }).click()
  const opened = sheet(page, 'The cast')
  await expect(opened).toBeVisible()
  return opened
}

// ── The desk ─────────────────────────────────────────────────────────────────

/**
 * The page's opening sentence: which desk the mics are sent to and how it is reached ("Mics
 * are sent to a desk that takes OSC at this computer."). The desk, the route and the address
 * are words: `chooseDesk`, `chooseWord(word(deskSentence(page), 'through a MIDI port'), …)`,
 * `typeWord(word(deskSentence(page), 'this computer'), '10.0.0.7')`.
 */
export function deskSentence(page: Page): Locator {
  return micsPage(page).locator('.rd-lead p')
}

/** The desks the sentence offers, as its list names them. */
export type Desk =
  | 'A desk that takes OSC' | 'Allen & Heath SQ' | 'Allen & Heath Avantis' | 'A desk that takes MIDI notes' | 'No desk'

const DESK_WORD: Record<Desk, string> = {
  'A desk that takes OSC': 'a desk that takes OSC',
  'Allen & Heath SQ': 'an Allen & Heath SQ',
  'Allen & Heath Avantis': 'an Allen & Heath Avantis',
  'A desk that takes MIDI notes': 'a desk that takes MIDI notes',
  'No desk': 'no desk'
}

/**
 * Says which desk the show has. A desk on the network asks where it is as soon as it is
 * chosen, with that word open; this closes it untouched, so the address stays what it was
 * (`typeWord` on the sentence's address word changes it).
 */
export async function chooseDesk(page: Page, desk: Desk): Promise<void> {
  const sentence = deskSentence(page)
  const now = sentence.locator('.rd-tok').first()
  if ((await now.textContent())?.trim() !== DESK_WORD[desk]) await chooseWord(now, desk)
  await expect(word(sentence, DESK_WORD[desk])).toBeVisible()
}

/**
 * Opens the desk's sheet by the button beside the sentence, and gives it back. It is titled
 * "The desk", or by the desk's own name for an SQ or an Avantis, and holds what is set once:
 * the port, the address or the MIDI channel; on a desk that is told DCAs, how many the show
 * uses and whether a mic may be on more than one; the keys on the desk that step the scenes.
 * A show with no desk has no such sheet.
 */
export async function openDesk(page: Page): Promise<Locator> {
  await openMics(page)
  await micsPage(page).getByRole('button', { name: 'The desk', exact: true }).click()
  const opened = sheet(page)
  await expect(opened).toBeVisible()
  return opened
}

/** A row of a sheet by what it says: a sentence with words to press. */
export function sheetRow(opened: Locator, text: string | RegExp): Locator {
  return opened.locator('.rd-row').filter({ hasText: text })
}

/**
 * Points the show's desk at the test's own OSC listener on this computer. A new show already
 * sends OSC to this computer, so what is typed is the port, and the pattern when it is not
 * the one a new show comes with. The sheet's read-back of the address mic 1 is switched at is
 * asserted, because what it shows is what will be sent.
 *
 * The desk's sentence is on the page only once somebody has a mic (`liveRack`, `nameMics`).
 */
export async function pointDeskAtOsc(page: Page, port: number, pattern = '/dca/{n}/on'): Promise<void> {
  await openMics(page)
  await chooseDesk(page, 'A desk that takes OSC')
  await expect(deskSentence(page)).toHaveText('Mics are sent to a desk that takes OSC at this computer.')

  const desk = await openDesk(page)
  await typeWord(sheetRow(desk, 'It listens for OSC on port').locator('.rd-tok'), port)
  await expect(sheetRow(desk, 'It listens for OSC on port')).toContainText(`port ${port}.`)

  const switched = sheetRow(desk, 'A mic is switched at')
  if ((await switched.locator('.rd-tok').textContent())?.trim() !== pattern) await typeWord(switched.locator('.rd-tok'), pattern)
  const first = addressAt(pattern, 0)
  await expect(switched.locator('small')).toHaveText(`Mic 1 goes on with ${first} 1 and off with ${first} 0.`)
  await closeSheet(desk)
}

/**
 * The same, over the desk's own MIDI socket: a desk that takes MIDI notes, reached over the
 * network. An SQ and an Avantis serve MIDI on 51325 and the test owns the port it points the
 * show at, so the app is dialling a real socket.
 */
export async function pointDeskAtTcp(page: Page, port: number, host = '127.0.0.1'): Promise<void> {
  await openMics(page)
  await chooseDesk(page, 'A desk that takes MIDI notes')
  const sentence = deskSentence(page)
  // A desk that takes notes is reached through a MIDI port until it is said to be on the network.
  const route = sentence.locator('.rd-tok').nth(1)
  if ((await route.textContent())?.trim() !== 'over the network') await chooseWord(route, 'Over the network')
  const local = host === '127.0.0.1' || host === 'localhost'
  const where = sentence.locator('.rd-tok').nth(2)
  if ((await where.textContent())?.trim() !== (local ? 'this computer' : host)) await typeWord(where, host)
  await expect(sentence).toContainText(`over the network at ${local ? 'this computer' : host}`)

  const desk = await openDesk(page)
  const listens = sheetRow(desk, 'It listens on port')
  await typeWord(listens.locator('.rd-tok').first(), port)
  await expect(listens).toContainText(`It listens on port ${port} and MIDI channel`)
  await closeSheet(desk)
}

/**
 * The address a mic's number makes under a pattern: `{n}` swapped for the number, or the
 * number appended when the pattern has none. The app's own rule, written out here so a spec
 * says what the wire should carry without carrying the app into the test process.
 */
function addressAt(pattern: string, index: number): string {
  const number = index + 1
  if (pattern.includes('{n}')) return pattern.replaceAll('{n}', String(number))
  const trimmed = pattern.trim()
  if (trimmed === '') return `/${number}`
  return trimmed.endsWith('/') ? `${trimmed}${number}` : `${trimmed}/${number}`
}

/**
 * A show set up through the window, in the order an operator would do it: the pretend rack
 * for twelve people on the show's twelve mics, the desk pointed at a port the test owns, the
 * first of them renamed Ruth in the cast (which is what the grid then calls mic 1), and one
 * scene, "Scene 1", with Ruth on in it. The window is left on the Mics page.
 *
 * `point` is which of the app's desk connections the caller is exercising; a show driven
 * over the desk's own socket passes `pointDeskAtTcp`.
 */
export async function buildDeskShow(
  page: Page,
  port: number,
  point: (page: Page, port: number) => Promise<void> = pointDeskAtOsc
): Promise<void> {
  await liveRack(page)
  await point(page, port)

  // The pretend rack's people are on the mics in order, so the first of them is on mic 1.
  const cast = await openCast(page)
  const first = cast.locator('.rd-row').first()
  await expect(first).toContainText('wears mic 1')
  await typeWord(first.locator('.rd-tok').first(), 'Ruth')
  await expect(first.locator('.rd-tok').first()).toHaveText('Ruth')
  await closeSheet(cast)
  await expect(micName(page, 1)).toHaveAttribute('placeholder', 'Ruth')

  await addScene(page)
  await expect(sceneHead(page, 'Scene 1')).toHaveCount(1)
  await setMic(page, 'Ruth', 'Scene 1', true)
}
