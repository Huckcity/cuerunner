/**
 * The window, as an operator works it.
 *
 * Every spec drives the app through what is on screen, and this is the one place that knows
 * what that is called: the rooms and the rail, the Add menu, the presses of the running order,
 * the transport, the cue panel and the words of its sentence, the file menu behind the mark,
 * the Activity page, Settings, sheets and notices. A spec says "add a Wait", "press GO", "the
 * second press is running"; where the window keeps each of those is written down here once.
 *
 * Launching the app, servers, OSC and the engine's captured output are in `helpers.ts`.
 * The Mics page and the desk have their own vocabulary, with the specs that use it.
 */
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { writeFileSync } from 'fs'
import path from 'path'
import type { FileMenuAction } from '../src/shared/fileMenu'

/** A string is the whole of the text, not a part of it: "MIDI" is also the start of "MIDI file". */
function whole(text: string | RegExp): RegExp {
  if (text instanceof RegExp) return text
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`)
}

// ── Rooms and pages ──────────────────────────────────────────────────────────

/** The three rooms: Build is where a show is made, Rehearse and Show are where it is run. */
export type Room = 'Build' | 'Rehearse' | 'Show'

/** The pages of the Build room, as the rail names them, and the two at its foot. */
export type PageName = 'Order' | 'Script' | 'Mics' | 'Packs' | 'Lights' | 'Screens' | 'Activity' | 'Settings'

const VIEW_OF: Record<PageName, string> = {
  Order: 'order', Script: 'script', Mics: 'mics', Packs: 'wireless', Lights: 'lights', Screens: 'screens',
  Activity: 'activity', Settings: 'settings'
}

/** The window itself. `data-mode` on it is the room: build, rehearse or show. */
export function shell(page: Page): Locator {
  return page.locator('.rd')
}

/**
 * Goes to a room by its tab and waits until the window is that room. Going between the light
 * room and a dark one drops a curtain for a third of a second before the room changes, so a
 * spec that presses the tab itself must wait for the room and not for the click.
 */
export async function chooseRoom(page: Page, room: Room): Promise<void> {
  await page.getByRole('tablist', { name: 'Mode' }).getByRole('tab', { name: room, exact: true }).click()
  await expectRoom(page, room)
}

/** The window is this room, and the curtain between rooms is up again. */
export async function expectRoom(page: Page, room: Room): Promise<void> {
  await expect(shell(page)).toHaveAttribute('data-mode', room.toLowerCase())
  await expect(page.locator('.rd-curtain')).toHaveAttribute('data-down', 'false')
}

/** The rail down the left of the Build room. It is not there in Rehearse or Show. */
export function rail(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Parts of the show' })
}

/** The page of the Build room that is up: its `data-view` is order, script, mics, wireless, lights, screens, activity or settings. */
export function mainPage(page: Page): Locator {
  return page.locator('.rd-main')
}

/** Goes to a page of the Build room by its button on the rail (Activity and Settings are at its foot). */
export async function goToPage(page: Page, name: PageName): Promise<void> {
  // Activity's button says what the page is for after its name; the rest are named exactly.
  const button = name === 'Activity'
    ? rail(page).getByRole('button', { name: /^Activity/ })
    : rail(page).getByRole('button', { name, exact: true })
  await button.click()
  await expect(mainPage(page)).toHaveAttribute('data-view', VIEW_OF[name])
}

/** The page that is up, by the rail's name for it. */
export async function currentPage(page: Page): Promise<PageName> {
  const view = await mainPage(page).getAttribute('data-view')
  const found = (Object.keys(VIEW_OF) as PageName[]).find(name => VIEW_OF[name] === view)
  if (found === undefined) throw new Error(`the window is on no page this suite knows: ${view}`)
  return found
}

// ── Adding cues ──────────────────────────────────────────────────────────────

/**
 * The kinds of cue, by the Add menu's own words. Where the classic toolbar said something
 * else: Audio is Sound, Memo is Heading, Light is Lights, Scene is Mic scene, Image is Picture,
 * Devamp is Release loop, MIDI File is MIDI file, Network is Web request, Show Control is
 * Show control, Input is Live input.
 */
export type CueKind =
  | 'Fade' | 'Stop' | 'Wait' | 'Group' | 'Heading'
  | 'Lights' | 'ETC Eos' | 'Mic' | 'Mic scene' | 'Video' | 'Picture' | 'Text' | 'Camera' | 'Live input' | 'Release loop'
  | 'MIDI' | 'MIDI file' | 'OSC' | 'Web request' | 'Script' | 'Show control' | 'Timecode' | 'Control'

const TYPE_OF: Record<CueKind, string> = {
  Fade: 'fade', Stop: 'stop', Wait: 'wait', Group: 'group', Heading: 'memo',
  Lights: 'light', 'ETC Eos': 'eos', Mic: 'mic', 'Mic scene': 'scene', Video: 'video', Picture: 'image', Text: 'text',
  Camera: 'camera', 'Live input': 'input', 'Release loop': 'devamp',
  MIDI: 'midi', 'MIDI file': 'midiFile', OSC: 'osc', 'Web request': 'network', Script: 'script',
  'Show control': 'msc', Timecode: 'timecode', Control: 'control'
}

/** The kinds the Add menu shows at once; the rest are behind its "More". */
const ADD_FIRST: readonly string[] = ['Fade', 'Stop', 'Wait', 'Group', 'Heading']

/** The Add menu, open. It is at the head of the running order, on an empty show too. */
export async function openAddMenu(page: Page): Promise<Locator> {
  const add = page.locator('.rd-add')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  const menu = add.locator('.rd-menu')
  await expect(menu).toBeVisible()
  return menu
}

/**
 * Adds a cue from the Add menu and waits until the cue panel is showing it: a new cue is the
 * selected one. It goes after the selection, inside the selection when that is a group, and
 * at the end of the show when nothing is selected (`standAtTheEnd`).
 */
export async function addCue(page: Page, kind: CueKind): Promise<void> {
  const menu = await openAddMenu(page)
  if (!ADD_FIRST.includes(kind)) await menu.getByRole('button', { name: 'More', exact: true }).click()
  await menu.getByRole('button', { name: kind, exact: true }).click()
  await expect(menu).toHaveCount(0)
  await expect(cuePanel(page)).toHaveAttribute('data-type', TYPE_OF[kind])
}

/** Makes the next native "open a file" dialog answer with this path, as if the operator chose it. */
export async function answerOpenDialog(app: ElectronApplication, filePath: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] })
  }, filePath)
}

/**
 * Adds a sound the way the Add menu does: Sound opens the file dialog, and the cue is made
 * from the file chosen. There is no sound cue without a file in this window. The cue takes
 * the file's name, and the helper waits for the cue panel to show it.
 */
export async function addSound(app: ElectronApplication, page: Page, filePath: string): Promise<void> {
  await answerOpenDialog(app, filePath)
  const menu = await openAddMenu(page)
  await menu.getByRole('button', { name: 'Sound', exact: true }).click()
  const file = path.basename(filePath)
  const name = file.lastIndexOf('.') > 0 ? file.slice(0, file.lastIndexOf('.')) : file
  await expect(cuePanel(page)).toHaveAttribute('data-type', 'audio')
  await expect(cueName(page)).toHaveValue(name)
}

// ── Presses: the rows of the running order ───────────────────────────────────

/**
 * Every press of GO, in running order, in whichever room is up. A press is one row: the cue GO
 * fires and all that follows it without another press (a group's children, cues it starts).
 * Each carries `data-press` (the id of the cue GO fires), `data-number`, `data-next` (GO fires
 * this one), `data-live` (something in it is running), `data-disarmed`, and in the Build room
 * `data-sel` (it is the selected one) and `data-failed` (its last run failed).
 */
export function presses(page: Page): Locator {
  return page.locator('[data-press]')
}

/** The press at a position, counted from 0. */
export function pressAt(page: Page, index: number): Locator {
  return presses(page).nth(index)
}

/** The press with this name: the whole name for a string, so "House music" is not "House music out". */
export function press(page: Page, name: string | RegExp): Locator {
  // Its name is the row's title in Build, and the heading or the strong line in the dark rooms.
  // (`:scope` is the row: a press still to come in a dark room is itself the `.rd-then`.)
  return presses(page).filter({ has: page.locator('.rd-title, .rd-next-body > h2, :scope.rd-then strong', { hasText: whole(name) }) })
}

/** The press with this cue number. */
export function pressNumbered(page: Page, number: string): Locator {
  return page.locator(`[data-press][data-number="${number}"]`)
}

/** The selected press (Build room). Selecting any cue inside a press selects the press. */
export function selectedPress(page: Page): Locator {
  return page.locator('[data-press][data-sel="true"]')
}

/** The press GO fires next, in any room. None when the show is at its end. */
export function nextPress(page: Page): Locator {
  return page.locator('[data-press][data-next="true"]')
}

/** The presses with something running in them. */
export function runningPresses(page: Page): Locator {
  return page.locator('[data-press][data-live="true"]')
}

/** The names of the presses, in running order. */
export async function pressNames(page: Page): Promise<string[]> {
  return presses(page).evaluateAll(rows => rows.map(row =>
    row.querySelector('.rd-title, .rd-next-body > h2, .rd-then strong')?.textContent ?? ''))
}

/** The cue numbers of the presses, in running order. */
export async function pressNumbers(page: Page): Promise<string[]> {
  return presses(page).evaluateAll(rows => rows.map(row => row.getAttribute('data-number') ?? ''))
}

/**
 * Selects a press the way a click on its row does, and waits until it is the selected one.
 * The press lands on the row's number: the middle of an open press is its timeline, where a
 * press picks one of the things inside it.
 */
export async function selectPress(row: Locator): Promise<void> {
  await row.locator('.rd-num').click()
  await expectSelected(row)
}

/**
 * Nothing selected: a press on the bare floor under the last row. The cue panel empties, GO
 * reads "End of the show", and what is added next goes last, outside any group.
 */
export async function standAtTheEnd(page: Page): Promise<void> {
  await page.locator('.rd-order-end').click()
  await expect(selectedPress(page)).toHaveCount(0)
}

/** The row is (or is not) the selected press. */
export async function expectSelected(row: Locator, selected = true): Promise<void> {
  await expect(row).toHaveAttribute('data-sel', String(selected))
}

/** Something in the press is (or is not) running. */
export async function expectRunning(row: Locator, running = true): Promise<void> {
  await expect(row).toHaveAttribute('data-live', String(running))
}

/** The press is (or is not) the one GO fires next. */
export async function expectNext(row: Locator, next = true): Promise<void> {
  await expect(row).toHaveAttribute('data-next', String(next))
}

/** The press is (or is not) skipped tonight: the eye in the cue panel's head. */
export async function expectDisarmed(row: Locator, disarmed = true): Promise<void> {
  await expect(row).toHaveAttribute('data-disarmed', String(disarmed))
}

/** A heading in the running order (a Heading cue): a place in the list, never a press. */
export function heading(page: Page, name: string | RegExp): Locator {
  return page.locator('.rd-section').filter({ has: page.locator('h3', { hasText: name }) })
}

/**
 * The name field a double click on a press opens, where its title was. Enter keeps what was
 * typed, Escape drops it. (The cue panel's own name field is `cueName`.)
 */
export function renameField(page: Page): Locator {
  return page.locator('.rd-rename')
}

// ── The transport: GO, Stop, Pause ───────────────────────────────────────────

/** The transport along the foot of the window, in every room. `data-running` counts the cues running. */
export function transport(page: Page): Locator {
  return page.locator('.rd-desk')
}

/** GO. It carries the number and name of the press it fires, or "End of the show", and is disabled there. */
export function goButton(page: Page): Locator {
  return page.locator('.rd-go')
}

/** Stop: everything, at once or over the show's stop fade. */
export function stopButton(page: Page): Locator {
  return page.locator('.rd-key-stop')
}

/** Pause, which reads Resume while the show is held. Disabled when nothing is running. */
export function pauseButton(page: Page): Locator {
  return transport(page).getByRole('button', { name: /^(Pause|Resume)$/ })
}

/** What GO will fire, as the button says it: "2  Thunder", or "End of the show". */
export function standby(page: Page): Locator {
  return goButton(page).locator('em')
}

/** Presses GO: the button, or the space bar wherever the focus is. */
export async function go(page: Page, by: 'button' | 'key' = 'button'): Promise<void> {
  if (by === 'key') await page.keyboard.press('Space')
  else await goButton(page).click()
}

/** Presses Stop: the button, or Escape wherever the focus is. */
export async function stop(page: Page, by: 'button' | 'key' = 'button'): Promise<void> {
  if (by === 'key') await page.keyboard.press('Escape')
  else await stopButton(page).click()
}

/** Presses Pause (or Resume): the button, or P wherever the focus is. */
export async function pause(page: Page, by: 'button' | 'key' = 'button'): Promise<void> {
  if (by === 'key') await page.keyboard.press('p')
  else await pauseButton(page).click()
}

/** Waits until something in this press is running. */
export async function waitUntilRunning(row: Locator, options: { timeout?: number } = {}): Promise<void> {
  await expect(row).toHaveAttribute('data-live', 'true', options)
}

/** Waits until no cue is running anywhere in the show, on any list and in any room. */
export async function waitUntilNothingRuns(page: Page, options: { timeout?: number } = {}): Promise<void> {
  await expect(transport(page)).toHaveAttribute('data-running', '0', options)
}

/**
 * Stops the show and waits until it has stopped. For the start of a test that shares its app
 * with the one before it. The firing window (Settings: "GO ignores a second press within…")
 * is the operator's own guard against a double press, so a GO that follows another within it
 * is dropped: a spec that presses GO twice on purpose sets the window first (`setGuardWindow`).
 */
export async function stopEverything(page: Page): Promise<void> {
  await stopButton(page).click()
  await waitUntilNothingRuns(page)
}

// ── The cue panel ────────────────────────────────────────────────────────────

/**
 * The selected cue, beside the running order (Build), or behind the Cue tab (Rehearse).
 * `data-type` is the cue's type. It is not on screen in the Show room or on another page,
 * and with nothing selected it is empty: `cuePanelEmpty`.
 */
export function cuePanel(page: Page): Locator {
  return page.locator('.rd-cue')
}

/** The cue panel with no cue in it: nothing is selected. */
export function cuePanelEmpty(page: Page): Locator {
  return page.locator('.rd-cue-empty')
}

/** The cue's name, in the panel's head. Kept on Enter or on leaving the field, not as it is typed. */
export function cueName(page: Page): Locator {
  return cuePanel(page).getByRole('textbox', { name: 'Cue name' })
}

/** The cue's number, in the panel's head. Kept on Enter or on leaving the field. */
export function cueNumber(page: Page): Locator {
  return cuePanel(page).getByRole('textbox', { name: 'Cue number' })
}

/** The cue's note ("Go when…"). Kept on leaving the field; its first line is read on the row. */
export function cueNote(page: Page): Locator {
  return cuePanel(page).locator('.rd-gowhen')
}

/** Names the selected cue: types the name and presses Enter, which is what keeps it. */
export async function nameCue(page: Page, name: string): Promise<void> {
  const field = cueName(page)
  await field.fill(name)
  await field.press('Enter')
  await expect(cueName(page)).toHaveValue(name)
}

/** The buttons at the right of the panel's head: the eye that skips the cue tonight, Duplicate and Delete. */
export function cueAction(page: Page, name: 'Skip this cue tonight' | 'Put this cue back in the show' | 'Duplicate' | 'Delete'): Locator {
  return cuePanel(page).locator('.rd-cue-acts').getByRole('button', { name, exact: true })
}

/** The selected cue's own sentence. The sentences of the things inside a press are `.rd-sentence-sub`. */
export function sentence(page: Page): Locator {
  return cuePanel(page).locator('.rd-sentence:not(.rd-sentence-sub)')
}

/**
 * A word that can be pressed, by what it reads: `word(sentence(page), '2s')`. The scope is
 * the sentence, a line, a Settings row or a sheet. A string is the whole word.
 */
export function word(scope: Locator | Page, text: string | RegExp): Locator {
  return scope.locator('.rd-tok', { hasText: whole(text) })
}

/** The editor an open word shows under itself. One word is open at a time. */
export function wordEditor(page: Page): Locator {
  return page.locator('.rd-tok-pop')
}

/**
 * Presses a word and gives back the editor it opens. A word that is open already is left
 * open: a clause or a line that has just been added arrives with its word open, and a second
 * press would close it.
 */
export async function openWord(target: Locator): Promise<Locator> {
  if (await target.getAttribute('data-open') !== 'true') await target.click()
  const editor = wordEditor(target.page())
  await expect(editor).toBeVisible()
  return editor
}

/**
 * Presses a word and presses one of the choices it offers. Some words close as they are
 * chosen and some stay open for another choice; either way this leaves the word closed.
 */
export async function chooseWord(target: Locator, choice: string | RegExp): Promise<void> {
  const page = target.page()
  const editor = await openWord(target)
  await editor.getByRole('button', { name: whole(choice) }).click()
  // Escape with a word open closes the word and nothing else. With none open it is Stop, so
  // it is pressed only into a word that is still there.
  if (await editor.count() > 0) await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
}

/**
 * Presses a word, types into the field it opens and presses Enter, which keeps what was typed
 * and closes the word. A time is typed in seconds, as the field shows it.
 */
export async function typeWord(target: Locator, value: string | number): Promise<void> {
  const editor = await openWord(target)
  const field = editor.locator('input, textarea').first()
  await field.fill(String(value))
  await field.press('Enter')
  await expect(editor).toHaveCount(0)
}

/**
 * The quiet plus at the end of a sentence: the clauses the sentence could have and does not
 * (a delay first, a fade in). Choosing one adds it with its word open, ready to be typed into.
 */
export async function addClause(page: Page, label: string | RegExp): Promise<Locator> {
  const editor = await openWord(sentence(page).locator('.rd-tok-add'))
  await editor.getByRole('button', { name: whole(label) }).click()
  await expect(wordEditor(page)).toBeVisible()
  return wordEditor(page)
}

/** A line under the cue's sentence: one more thing it does, or one more way it is fired. */
export function line(page: Page, text: string | RegExp): Locator {
  return cuePanel(page).locator('.rd-line').filter({ hasText: text })
}

/**
 * Adds one of the optional lines a cue can have, by the name it is offered under. One or two
 * are offered by name at the foot of the panel; more than that wait behind a quiet line
 * ("More it can do", "How else it is fired"), which this opens when the offer is not showing.
 * A line with a word to set arrives with that word open (and some lines last only as long as
 * the word is open or set), so follow it with `chooseWord` or `typeWord` on `line(page, …)`.
 */
export async function addLine(page: Page, label: string | RegExp): Promise<void> {
  const panel = cuePanel(page)
  const offer = panel.locator('.rd-adder button:not(.rd-adder-open)', { hasText: whole(label) })
  const folded = panel.locator('.rd-adder-open')
  while (await offer.count() === 0 && await folded.count() > 0) await folded.first().click()
  await offer.click()
}

/** Takes a line out again by the cross at its end, which puts what it set back as a plain cue has it. */
export async function removeLine(target: Locator): Promise<void> {
  await target.locator('.rd-drop').click()
  await expect(target).toHaveCount(0)
}

/** How the cue's last run went, under its details: "Last ran at 21:14:02, and took 0.31s." `data-failed` when it failed. */
export function lastRan(page: Page): Locator {
  return cuePanel(page).locator('.rd-ran')
}

// ── The file menu, behind the mark ───────────────────────────────────────────

/** The actions of the file menu. Settings and the show's setup are not in it: they are pages. */
export type FileAction = Exclude<FileMenuAction, 'settings' | 'show-settings'>

/** Opens the file menu by the mark at the top left and gives it back. Escape closes it. */
export async function openFileMenu(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'File', exact: true }).click()
  const menu = page.locator('.rd-file-menu')
  await expect(menu).toBeVisible()
  return menu
}

/** Chooses an action from the file menu. */
export async function fileMenu(page: Page, action: FileAction): Promise<void> {
  const menu = await openFileMenu(page)
  await menu.locator(`button[data-action="${action}"]`).click()
  await expect(menu).toHaveCount(0)
}

/**
 * Opens a saved show the way an operator does from the file menu: the entry the app keeps in
 * its own recent list is written where it reads it from, rather than a file dialog being
 * driven. The list is read when the menu opens, so the write may happen at any point before.
 */
export async function openFromRecent(page: Page, userDataDir: string, cuerunner: string): Promise<void> {
  writeFileSync(path.join(userDataDir, 'recent.json'), JSON.stringify([cuerunner]))
  const menu = await openFileMenu(page)
  // By the whole path, which the entry carries: two shows can share a file name.
  await menu.locator('button:not([data-action])').and(menu.getByTitle(cuerunner, { exact: true })).click()
  await expect(menu).toHaveCount(0)
}

/** The show's name, beside the mark. A double click renames it. */
export function showName(page: Page): Locator {
  return page.locator('.rd-showname')
}

/** The dot beside the show's name while there are changes that are not saved. Gone once a save has landed. */
export function unsavedDot(page: Page): Locator {
  return page.locator('.rd-showname .rd-dirty')
}

/** Saves from the file menu and waits until the save has landed. For a show that already has a file. */
export async function saveShow(page: Page): Promise<void> {
  await fileMenu(page, 'save')
  await expect(unsavedDot(page)).toHaveCount(0)
}

/** The field the show's name becomes on a double click. Enter or leaving it keeps what was typed, Escape drops it. */
export function showNameField(page: Page): Locator {
  return page.locator('.rd-showname-input')
}

/** Renames the show where its name is: a double click on it, the name typed, Enter. */
export async function renameShow(page: Page, name: string): Promise<void> {
  await showName(page).dblclick()
  await showNameField(page).fill(name)
  await showNameField(page).press('Enter')
  await expect(showName(page)).toHaveText(name)
}

/**
 * Makes every native "save a file" dialog from now on answer with this path, as if the operator
 * typed it: the first save of a show, Save as, a packed show, a merge's result, a report.
 * `null` is the operator cancelling.
 */
export async function answerSaveDialog(app: ElectronApplication, filePath: string | null): Promise<void> {
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = (async () => (target === null
      ? { canceled: true, filePath: '' }
      : { canceled: false, filePath: target })) as typeof dialog.showSaveDialog
  }, filePath)
}

/** Makes the native "open a file" dialogs answer with these paths, one each, in order; the last one answers any after it. */
export async function answerOpenDialogs(app: ElectronApplication, filePaths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, picks) => {
    let asked = 0
    dialog.showOpenDialog = (async () => ({
      canceled: false, filePaths: [picks[Math.min(asked++, picks.length - 1)]]
    })) as typeof dialog.showOpenDialog
  }, filePaths)
}

/**
 * Answers the system's own prompts from now on (they belong to the OS and cannot be pressed),
 * by the button's place: for the one that asks about unsaved changes before another show
 * replaces this one, 0 is Save, 1 is Don't Save and 2 is Cancel; for a save over a file that
 * changed on disk, 0 is Overwrite and 1 is Abandon. Until a prompt is answered the thing that
 * asked waits, and nothing it would have gone on to do or say happens. What was asked is kept:
 * `promptsAsked`.
 */
export async function answerPrompts(app: ElectronApplication, response: number): Promise<void> {
  await app.evaluate(({ dialog }, answer) => {
    const kept = globalThis as unknown as { __promptsAsked: unknown[] }
    kept.__promptsAsked = []
    // The options are the last argument, with or without a window before them.
    dialog.showMessageBox = (async (...args: unknown[]) => {
      kept.__promptsAsked.push(args[args.length - 1])
      return { response: answer, checkboxChecked: false }
    }) as typeof dialog.showMessageBox
  }, response)
}

/** What the system's prompts have been asked since `answerPrompts`: each one's message and buttons. */
export async function promptsAsked(app: ElectronApplication): Promise<Array<{ message?: string; detail?: string; buttons?: string[] }>> {
  return app.evaluate(() =>
    (globalThis as unknown as { __promptsAsked?: Array<{ message?: string; detail?: string; buttons?: string[] }> }).__promptsAsked ?? [])
}

// ── Activity: what is connected and what happened ────────────────────────────

/**
 * The run log is the foot of the Activity page: there is no log panel to open over the
 * running order. Goes to Activity, and leaves the window alone when it is already there. GO,
 * Stop and Pause are on the transport on every page, so a cue can be fired from here; the
 * running order and the cue panel are back on the Order page (`goToPage(page, 'Order')`).
 */
export async function openActivity(page: Page): Promise<void> {
  if (await mainPage(page).getAttribute('data-view') !== 'activity') await goToPage(page, 'Activity')
}

/**
 * The lines of the run log, oldest first. A line reads: the time, who it is about in bold (a
 * cue as "3 Thunder", a connection by its name), then what happened. `data-problem` is "true"
 * on a line that says something failed.
 */
export function logLines(page: Page): Locator {
  return page.locator('.rd-ac-line')
}

/** The log lines that say this. */
export function logLine(page: Page, text: string | RegExp): Locator {
  return logLines(page).filter({ hasText: text })
}

/** The log lines whose message is this: the whole of what happened for a string, a part for a RegExp. */
export function logSaid(page: Page, message: string | RegExp): Locator {
  return logLines(page).filter({ has: page.locator('span:last-child', { hasText: whole(message) }) })
}

/** The log lines about this cue or connection: the bold name each line starts with, "2 Thunder" for a cue. */
export function logAbout(page: Page, who: string | RegExp): Locator {
  return logLines(page).filter({ has: page.locator('b', { hasText: whole(who) }) })
}

/** The log lines that say something failed. */
export function logProblems(page: Page): Locator {
  return page.locator('.rd-ac-line[data-problem="true"]')
}

/** Clears the log from the screen (the file keeps everything). */
export async function clearLog(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Clear the screen/ }).click()
  await expect(logLines(page)).toHaveCount(0)
}

// ── Settings ─────────────────────────────────────────────────────────────────

/** Goes to Settings: the gear at the foot of the rail. It is a page, with no dialog to close. */
export async function openSettings(page: Page): Promise<void> {
  if (await mainPage(page).getAttribute('data-view') !== 'settings') await goToPage(page, 'Settings')
}

/** A row of the Settings page by what it says: a sentence with words to press, or a connection. */
export function settingsRow(page: Page, text: string | RegExp): Locator {
  return page.locator('.rd-page[data-page="settings"] .rd-row').filter({ hasText: text })
}

/** A connection's switch on the Settings page: Remote control, MIDI, Tablet view, Network watch, Backup machine, Timecode. */
export function connectionSwitch(page: Page, name: string): Locator {
  return page.locator('.rd-page[data-page="settings"]').getByRole('switch', { name, exact: true })
}

/** Opens a connection's set-up from its Settings row and gives back the sheet. */
export async function openSetup(page: Page, name: string): Promise<Locator> {
  await openSettings(page)
  await settingsRow(page, name).getByRole('button', { name: 'Set up', exact: true }).click()
  const opened = sheet(page, name)
  await expect(opened).toBeVisible()
  return opened
}

/**
 * Sets the show's firing window, the way an operator would: Settings, the sentence "GO ignores
 * a second press within…", its word, the seconds typed. 0 is "GO takes every press". The
 * window is left on the page it was on.
 */
export async function setGuardWindow(page: Page, ms: number): Promise<void> {
  const from = await currentPage(page)
  await openSettings(page)
  const row = settingsRow(page, /^GO (ignores a second press|takes every press)/)
  const editor = await openWord(row.locator('.rd-tok'))
  const field = editor.locator('input')
  await field.fill(String(ms / 1000))
  // The field shows what the show took, so a value the setting refused would not read back.
  await expect(field).toHaveValue(String(ms / 1000))
  await field.press('Enter')
  await expect(editor).toHaveCount(0)
  await expect(row).toContainText(ms === 0 ? 'GO takes every press' : 'GO ignores a second press within')
  if (from !== 'Settings') await goToPage(page, from)
}

/**
 * Moves this app's OSC input off the default port, onto one nothing else in the run is
 * using, and waits for the service to say so. Every app in a parallel run listens on the
 * default, and a datagram sent there lands in whichever one the OS picks: a spec that sends
 * OSC to the app it launched sends it here. The window is left on the page it was on.
 */
export async function oscPortOfItsOwn(page: Page): Promise<number> {
  const from = await currentPage(page)
  const remote = await openSetup(page, 'Remote control')
  const standing = remote.locator('.rd-st-standing')
  const said = remote.locator('.rd-row').filter({ hasText: 'Other gear sends OSC to' })
  // The listener binds its port alone, so a port another worker's app happened to pick is
  // refused rather than shared: that is a port that is not this app's own, and another is tried.
  for (let attempt = 0; ; attempt++) {
    const port = 43000 + Math.floor(Math.random() * 5000)
    // The port is the last word of its sentence, after the network the port is held to.
    await typeWord(said.locator('.rd-tok').last(), port)
    await expect(standing).toContainText(new RegExp(`listening on port ${port}|[Pp]ort ${port} is in use`))
    if ((await standing.textContent())?.includes(`listening on port ${port}`)) {
      await closeSheet(remote)
      if (from !== 'Settings') await goToPage(page, from)
      return port
    }
    if (attempt >= 4) throw new Error('no OSC port of its own after five tries')
  }
}

// ── Sheets ───────────────────────────────────────────────────────────────────

/**
 * A sheet: what the classic window opened as a dialog (a connection's set-up, History, a
 * report, Sound) slides over the right of the window. It is a dialog named by its own title.
 * While one is up the keyboard is its own: Space is not GO and Escape closes the sheet (an
 * open word inside it first) without stopping the show. With no name, whichever sheet is up.
 */
export function sheet(page: Page, name?: string | RegExp): Locator {
  if (name === undefined) return page.locator('.rd-sheet')
  return page.locator('.rd-sheet').and(page.getByRole('dialog', { name }))
}

/** Closes a sheet by the cross in its head and waits until it is gone. */
export async function closeSheet(target: Locator): Promise<void> {
  await target.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(target).toHaveCount(0)
}

/** The lamp at the top right: "Check", "Ready", or "3 to check". Pressing it opens the check sheet. */
export function checkLamp(page: Page): Locator {
  return page.locator('.rd-lamp')
}

/**
 * Opens the pre-show check: everything the app knows that could spoil tonight (a lost file, a
 * loop nothing stops, a connection that is down), each with the press that fixes it. The
 * classic window said these in bars and badges of their own.
 */
export async function openCheck(page: Page): Promise<Locator> {
  await checkLamp(page).click()
  const check = page.getByRole('dialog', { name: 'Check the show' })
  await expect(check).toBeVisible()
  return check
}

// ── Notices ──────────────────────────────────────────────────────────────────

/**
 * What the app says without being asked is one card at the bottom left, above the transport,
 * one note at a time with a count of the rest. `data-note` is its kind (failure, fallback,
 * grouping, recovery, crash, update, …) and `data-rank` how much it asks: decide, failed or
 * wait. The classic `.app-notice` bar is the `failure` note; its OK puts it away.
 */
export function notice(page: Page, kind?: string): Locator {
  return page.locator(kind === undefined ? '.rd-nt-card' : `.rd-nt-card[data-note="${kind}"]`)
}

/** A button on the notice: OK, or the one thing to do about it. */
export function noticeAct(page: Page, name: string | RegExp): Locator {
  return notice(page).getByRole('button', { name: whole(name) })
}

/** A notice put down for now is a small pill ("1 note"); pressing it picks the card up again. */
export function noticePill(page: Page): Locator {
  return page.locator('.rd-nt-pill')
}

// ── The running order's keys, and several cues at once ───────────────────────

/**
 * The running order itself, which is what has the keys an operator edits with: Delete (or
 * Ctrl+Backspace), Ctrl+D, Ctrl+Shift+A (skip tonight), Enter (rename), the arrows, and copy,
 * cut and paste. They are heard where the focus is, so a spec presses them here:
 * `await runningOrder(page).press('Delete')`. GO, Stop and Pause are the window's, wherever it is.
 */
export function runningOrder(page: Page): Locator {
  return page.locator('.rd-order')
}

/**
 * Holds every press from one to another: a click on the first, Shift and a click on the last.
 * Ctrl (Cmd) and a click takes one in or out: `row.locator('.rd-num').click({ modifiers: ['ControlOrMeta'] })`.
 * Held rows are `selectedPress(page)`; with more than one held the cue panel is `several(page)`.
 */
export async function holdPresses(from: Locator, to: Locator): Promise<void> {
  await from.locator('.rd-num').click()
  await to.locator('.rd-num').click({ modifiers: ['Shift'] })
  await expectSelected(from)
  await expectSelected(to)
}

/**
 * The cue panel while several cues are held: one sentence about all of them. Its heading reads
 * "3 cues" (`data-several` is the count); its words, lines and offers are found as on one cue
 * (`sentence`, `word`, `line`, `addLine`), and its head has the eye, "Duplicate them" and "Delete them".
 */
export function several(page: Page): Locator {
  return page.locator('.rd-cue.rd-cue-several')
}

/**
 * Undo and redo, by the two buttons on the bar. The Edit menu's Ctrl+Z is an accelerator of
 * the native menu, which a key pressed by the suite never reaches.
 */
export async function undo(page: Page): Promise<void> {
  await page.locator('button[title="Undo"]').click()
}

export async function redo(page: Page): Promise<void> {
  await page.locator('button[title="Redo"]').click()
}

// ── Packs: the radio mics ────────────────────────────────────────────────────

/** The Packs page: a card for each radio mic, the sentence over them, and the receivers under them. */
export function packsPage(page: Page): Locator {
  return page.locator('.rd-page[data-page="packs"]')
}

/**
 * The cards of the Packs page, worst first. `data-level` is how the pack stands (broken: not
 * ready; look: worth a look; ok), `data-listed` whether it is in the show's own list or only
 * heard on the air. A card reads who wears it, its label, its battery, and how it stands in
 * a few words (`.rd-pk-words`).
 */
export function packCards(page: Page): Locator {
  return packsPage(page).locator('.rd-pk-tile')
}

/** The card of one pack, by its label or by who wears it: the whole of either for a string. */
export function packCard(page: Page, name: string | RegExp): Locator {
  return packCards(page).filter({ has: page.locator('.rd-pk-label, .rd-pk-who', { hasText: whole(name) }) })
}

/** Opens a pack by a press on its card and gives back its sheet: who wears it, its readings, what it has been through. */
export async function openPack(page: Page, name: string | RegExp): Promise<Locator> {
  await packCard(page, name).locator('.rd-pk-tile-main').click()
  const opened = sheet(page)
  await expect(opened).toBeVisible()
  return opened
}

/** The alarms standing over the cards, newest last, each with its own Dismiss. `data-level` is critical or warning. */
export function packAlarms(page: Page): Locator {
  return packsPage(page).locator('.rd-pk-alerts p')
}

/** A receiver's row under the cards, by its name. Pressing it opens that receiver's sheet. */
export function receiverRow(page: Page, name: string | RegExp): Locator {
  return packsPage(page).locator('.rd-pk-rx').filter({ hasText: name })
}

// ── Sound: the transport's meter and the sheet behind it ─────────────────────

/**
 * The meter in the transport, in every room: a bar for the left and one for the right of what
 * leaves the engine. `data-trouble` is "true" while sound needs a look (no engine, a device
 * that would not open, an output playing somewhere else, dropouts) and `data-clipped` once
 * the output has hit the top. Pressing it opens the Sound sheet (`openSound`).
 */
export function soundMeter(page: Page): Locator {
  return page.locator('.rd-so-open')
}

/** The volume beside the transport's meter: what the classic window called the master fader. −60 is silence. */
export function volume(page: Page): Locator {
  return page.locator('.rd-so-key').getByRole('slider', { name: 'Volume' })
}

/**
 * Opens the Sound sheet from the transport's meter and gives it back. It is where the classic
 * output strip, mixer and audio settings went: the device as a sentence of words, the big
 * meter (a bar an output, pressed for that output's own level), the volume, the outputs with
 * a name (`namedOutput`), and anything wrong as a `soundWarning`. "Chasing a crackle or a
 * delay?" at its foot turns it to the engine's own figures (`[data-step="engine"]`).
 */
export async function openSound(page: Page): Promise<Locator> {
  const sound = sheet(page, 'Sound')
  if (await sound.count() === 0) await soundMeter(page).click()
  await expect(sound).toBeVisible()
  return sound
}

/**
 * How far along its scale a meter reads, 0 (nothing) to 1 (the top), on the meter's dB scale:
 * a half-scale tone is about 0.9. The scope is a bar, or anything with one bar in it; of
 * several, the first is read.
 */
export async function meterReading(scope: Locator): Promise<number> {
  const covered = await scope.locator('.rd-so-cover').first()
    .evaluate(node => new DOMMatrix(getComputedStyle(node).transform).a)
  return 1 - covered
}

/** Something wrong, said in the Sound sheet where the meter is, with the press that mends it beside it. */
export function soundWarning(sound: Locator, text: string | RegExp): Locator {
  return sound.locator('.rd-so-warn').filter({ hasText: text })
}

/**
 * An output with a name in the Sound sheet ("Foldback is outputs 3–4"): what the classic
 * window called a patch. Its words are its name, its sockets and its device; it has its own
 * meter (`meterReading`), a level (the slider "<name> level"), a switch ("<name> on") and a
 * bin. `data-patch` is its id and `data-off` is "true" while it is switched off.
 */
export function namedOutput(sound: Locator, name: string | RegExp): Locator {
  return sound.locator('.rd-so-out').filter({ has: sound.page().locator('.rd-tok', { hasText: whole(name) }) })
}

/** A line of the pre-show check (`openCheck`) by what it says. `data-level` is ok, look or broken. */
export function checkRow(check: Locator, text: string | RegExp): Locator {
  return check.locator('.rd-ck').filter({ hasText: text })
}

// ── Several lists, and the wall of buttons ───────────────────────────────────

/**
 * The names of the show's lists, in a row above the running order. A show with one plain
 * list has no row at all; a second list is made from the Add menu (`addList`). Each name
 * carries `data-on` (it is the list in front, whose rows are on screen and whose GO the
 * transport is), `data-out` (left out tonight), and a `.rd-ls-live` mark while something in
 * it is playing. The dark rooms show the same names, to go to and nothing else.
 */
export function lists(page: Page): Locator {
  return page.locator('.rd-ls .rd-ls-name')
}

/** The list with this name. (The one that is open has its name in a field: `listNames` reads that too.) */
export function listNamed(page: Page, name: string | RegExp): Locator {
  return lists(page).filter({ has: page.locator(':scope > span', { hasText: whole(name) }) })
}

/** The lists' names, in the order they stand in. */
export async function listNames(page: Page): Promise<string[]> {
  return lists(page).evaluateAll(names => names.map(name =>
    name.querySelector('input')?.value ?? name.querySelector(':scope > span')?.textContent ?? ''))
}

/** Something in this list is (or is not) playing: the mark its name wears, whichever list is in front. */
export async function expectListPlaying(list: Locator, playing = true): Promise<void> {
  await expect(list.locator('.rd-ls-live')).toHaveCount(playing ? 1 : 0)
}

/** Brings a list to the front by a press on its name, and waits until it is the one in front. */
export async function goToList(page: Page, name: string | RegExp): Promise<void> {
  const target = listNamed(page, name)
  if (await target.getAttribute('data-on') !== 'true') await target.click()
  await expect(target).toHaveAttribute('data-on', 'true')
}

/** What an open list shows under its name: the sentence that says what it is, and the way to delete it. */
export function listPanel(page: Page): Locator {
  return page.locator('.rd-ls-open')
}

/**
 * Opens a list (Build room): a press on the name of the list in front. Its name becomes a
 * field ("List name", kept on Enter or on leaving it) and what it is is said under it in a
 * sentence whose words change it: "This list is a running order." Gives back that panel.
 */
export async function openList(page: Page, name: string | RegExp): Promise<Locator> {
  await goToList(page, name)
  await listNamed(page, name).click()
  await expect(listPanel(page)).toBeVisible()
  return listPanel(page)
}

/** Puts the open list away again by the Done beside its name. */
export async function closeList(page: Page): Promise<void> {
  await page.locator('.rd-ls-shut').click()
  await expect(listPanel(page)).toHaveCount(0)
}

/**
 * Makes another list and names it: the plus at the end of the row of lists, or "Another
 * list" under the Add menu's More while the show has only the one. The new list comes to
 * the front, empty, and is left closed.
 */
export async function addList(page: Page, name: string): Promise<void> {
  const plus = page.getByRole('button', { name: 'Another list', exact: true })
  if (await page.locator('.rd-ls-plus').count() > 0) await plus.click()
  else {
    const menu = await openAddMenu(page)
    await menu.getByRole('button', { name: 'More', exact: true }).click()
    await menu.getByRole('button', { name: 'Another list', exact: true }).click()
  }
  // A list that has just been made is open, its name ready to be typed over.
  const field = page.getByRole('textbox', { name: 'List name' })
  await expect(field).toBeFocused()
  await field.fill(name)
  await field.press('Enter')
  await closeList(page)
  await expect(listNamed(page, name)).toHaveAttribute('data-on', 'true')
}

/**
 * The list in front when it is a wall of buttons, in any room: one button for each cue at the
 * top of the list, played in any order. F6 and View → Wall of buttons turn the list in front into one
 * and back (Build room), and so does the first word of its sentence.
 */
export function wall(page: Page): Locator {
  return page.locator('.rd-ls-cart')
}

/**
 * The buttons of the wall, in order. A press plays the button's cue; `data-state` is idle, or
 * how its cue is running (playing, paused, …); `data-sel` is the one the cue panel is about.
 * Inside each: its key (`.rd-ls-cap`), the pencil that chooses it without playing it, and a
 * Stop while it runs.
 */
export function wallButtons(page: Page): Locator {
  return page.locator('.rd-ls-tile')
}

/** The button with this name: the whole name for a string. */
export function wallButton(page: Page, name: string | RegExp): Locator {
  return wallButtons(page).filter({ has: page.locator('.rd-ls-tile-name', { hasText: whole(name) }) })
}

/** Adds a cue to the wall from the wall's own Add menu (the running order's is not there while a wall is up). */
export async function addToWall(page: Page, kind: CueKind): Promise<void> {
  const add = page.locator('.rd-ls-add')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  const menu = add.locator('.rd-menu')
  if (!ADD_FIRST.includes(kind)) await menu.getByRole('button', { name: 'More', exact: true }).click()
  await menu.getByRole('button', { name: kind, exact: true }).click()
  await expect(menu).toHaveCount(0)
  await expect(cuePanel(page)).toHaveAttribute('data-type', TYPE_OF[kind])
}

// ── Mics: a send on its way to the desk ──────────────────────────────────────

/**
 * Waits until the Mics page has finished telling the desk what was last sent from it (a scene's
 * Send, or All off): the page is `aria-busy` while a send is on its way, and offers no other
 * until that one has landed or been refused. After this the page says how it went: the scene
 * reads "On now", or the note under the desk's line says the desk did not take it. The rest of
 * the Mics page's vocabulary is `mics.ts`.
 */
export async function deskAnswered(page: Page): Promise<void> {
  await expect(page.locator('.rd-mx')).not.toHaveAttribute('aria-busy', 'true')
}

// ── A sound's waveform ───────────────────────────────────────────────────────

/**
 * The drawing of a sound's file in its cue panel: what the classic waveform panel became. It
 * carries `data-drawn` (the file has been read and drawn), `data-zoom` (1 is the whole file;
 * 2, 4, … look closer), `data-from` (the file time at its left edge, ms), `data-onsets` (the
 * notes and hits found in the part in view, which a press lands on), `data-cursor` (where the
 * cursor stands, ms; absent when this cue has none), `data-cuts` (how many places it is cut)
 * and `data-jumps` (the jumps of the playhead drawn so far). With it focused, M cuts at the
 * cursor and plus and minus look closer and further.
 */
export function waveform(page: Page): Locator {
  return cuePanel(page).locator('.rd-sw-stage')
}

/**
 * What is said under the drawing: the file's length ("0:20.0"), and before it the time under
 * the hand, at the cursor, or of the music while the cue plays ("0:10.0 of 0:20.0"). Looking
 * closer, that time is said to the hundredth.
 */
export function waveTime(page: Page): Locator {
  return cuePanel(page).locator('.rd-sw-time')
}

/** A time as the waveform says it ("1:02.5", "0:01.25"), in ms. */
export function waveMs(said: string): number {
  const [minutes, seconds] = said.trim().split(':')
  return Math.round(Number(minutes) * 60_000 + Number(seconds) * 1000)
}

/**
 * A place on the drawing: a fraction across it, down over the file, or up in the row along
 * its top where a cut-up sound's slices wear how they play and its cuts have their grips.
 */
export async function wavePoint(page: Page, fraction: number, where: 'file' | 'row' = 'file'): Promise<{ x: number; y: number }> {
  const stage = waveform(page)
  await expect(stage).toHaveAttribute('data-drawn', 'true')
  await stage.scrollIntoViewIfNeeded()
  const box = (await stage.boundingBox())!
  return { x: box.x + box.width * fraction, y: where === 'row' ? box.y + 12 : box.y + box.height * 0.62 }
}

/**
 * Presses on the drawing a fraction across it, on a cue that is not playing, and gives back
 * where the cursor went, ms. The cursor goes onto the note or the hit beside the press when
 * one is near enough to be what was meant; Shift is the free hand. A press says where and
 * trims nothing.
 */
export async function pressWaveform(page: Page, fraction: number, options: { shift?: boolean } = {}): Promise<number> {
  const stage = waveform(page)
  const at = await wavePoint(page, fraction)
  if (options.shift) await page.keyboard.down('Shift')
  await page.mouse.click(at.x, at.y)
  if (options.shift) await page.keyboard.up('Shift')
  // The cursor is drawn, not an element: the drawing says where it stands, and it has landed
  // when that is the time said under the hand that pressed.
  let cursor = NaN
  await expect.poll(async () => {
    cursor = Number(await stage.getAttribute('data-cursor') ?? NaN)
    const said = await waveTime(page).locator('b').textContent().catch(() => null)
    return said === null || Number.isNaN(cursor) ? Infinity : Math.abs(cursor - waveMs(said))
  }, { message: 'the cursor stands where the waveform was pressed' }).toBeLessThanOrEqual(50)
  return cursor
}

/**
 * Holds the mouse down in one place and lets it go in another, moving between them in steps
 * as a hand does: how an end of the waveform, a cut or a curve's handle is moved.
 */
export async function dragMouse(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, options: { shift?: boolean } = {}): Promise<void> {
  await page.mouse.move(from.x, from.y)
  if (options.shift) await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 10 })
  await page.mouse.up()
  if (options.shift) await page.keyboard.up('Shift')
}

/**
 * One of the two ends of the part of the file that plays: a line with a tab, held and moved
 * to start further in or end sooner, or nudged with the arrows while it has the focus. It is
 * a slider: `aria-valuenow` is its time in ms and `aria-valuetext` the same as it is said.
 */
export function waveEnd(page: Page, which: 'start' | 'end'): Locator {
  return cuePanel(page).locator(`.rd-sw-edge[data-edge="${which}"]`)
}

/**
 * Holds an end of the waveform by its tab and moves it until its line is a fraction across
 * the drawing. The tab sits beside the line, and the line keeps that distance from the hand
 * for as long as it is held, so the hand lets go the same distance from where the line goes.
 * Where that is is read again once the end has moved, as a hand watches the line and not
 * where it first aimed: the first move of an end adds a line to the cue, and the panel that
 * then has to scroll leaves the drawing a little narrower.
 */
export async function moveWaveEnd(page: Page, which: 'start' | 'end', fraction: number, options: { shift?: boolean } = {}): Promise<void> {
  const stage = waveform(page)
  const end = waveEnd(page, which)
  await wavePoint(page, fraction)
  const box = (await stage.boundingBox())!
  const tab = (await end.locator('i').boundingBox())!
  const [at, total, from, zoom] = await Promise.all([
    end.getAttribute('aria-valuenow'), end.getAttribute('aria-valuemax'), stage.getAttribute('data-from'), stage.getAttribute('data-zoom')
  ])
  const lineX = box.x + ((Number(at) - Number(from)) / (Number(total) / Number(zoom))) * box.width
  const grab = { x: tab.x + tab.width / 2, y: tab.y + tab.height / 2 }
  const hand = (within: { x: number; width: number }): number => within.x + within.width * fraction + (grab.x - lineX)
  await page.mouse.move(grab.x, grab.y)
  if (options.shift) await page.keyboard.down('Shift')
  await page.mouse.down()
  await expect(end).toHaveAttribute('data-held', 'true')
  await page.mouse.move(hand(box), grab.y, { steps: 10 })
  await expect(end).not.toHaveAttribute('aria-valuenow', at ?? '')
  await page.mouse.move(hand((await stage.boundingBox())!), grab.y, { steps: 2 })
  await page.mouse.up()
  if (options.shift) await page.keyboard.up('Shift')
  await expect(end).toHaveAttribute('data-held', 'false')
}

/**
 * The grips of the cuts, in file order: a cut is a line down the drawing with a grip at its
 * top, held to move it, nudged with the arrows, taken out with Delete. Each is a slider:
 * `aria-valuenow` is the cut's time in ms, `aria-valuetext` reads "0:01.00, then once", and
 * `data-selected` is the one the keys act on.
 */
export function cuts(page: Page): Locator {
  return cuePanel(page).locator('.rd-sw-grip')
}

/** Where each cut is, ms, in file order. */
export async function cutTimes(page: Page): Promise<number[]> {
  return cuts(page).evaluateAll(grips => grips.map(grip => Number(grip.getAttribute('aria-valuenow'))))
}

/**
 * The slices of a cut-up sound, in the order they play: each is a chip in the row along the
 * top of the drawing, which says how it plays and is pressed to change that. `data-kind` is
 * "held" (it loops until it is released) or "skipped", and `data-playing` is "true" on the
 * slice the music is in. A chip with little room says less than its name does: `slicePlays`.
 */
export function slices(page: Page): Locator {
  return cuePanel(page).locator('.rd-sw-chip')
}

/** How each slice plays, in order: "once", "twice", "3 times", "held", "skipped". */
export async function slicePlays(page: Page): Promise<string[]> {
  return slices(page).evaluateAll(chips => chips.map(chip => (chip.getAttribute('aria-label') ?? '').split(': ').pop() ?? ''))
}

/** Presses a slice's chip and one of the choices it opens: "once", "twice", "skipped", /held in a loop/. */
export async function chooseSlice(page: Page, index: number, choice: string | RegExp): Promise<void> {
  await slices(page).nth(index).click()
  const choices = cuePanel(page).getByRole('group', { name: 'How this slice plays' })
  await choices.getByRole('button', { name: whole(choice) }).click()
  await expect(choices).toHaveCount(0)
}

/** What can be done at the cursor, under the drawing: "Cut here" (cut) and "Make two cues here" (split). */
export function waveAct(page: Page, act: 'cut' | 'split'): Locator {
  return cuePanel(page).locator(`.rd-sw-btn[data-act="${act}"]`)
}

/** The two looking glasses under the drawing: look closer (in), look at more of the file (out). */
export function waveZoom(page: Page, way: 'in' | 'out'): Locator {
  return cuePanel(page).locator(`.rd-sw-zoom-btn[data-zoom="${way}"]`)
}

/** What the last edit of the slices did, said under the drawing for a few seconds. */
export function waveSaid(page: Page): Locator {
  return cuePanel(page).locator('.rd-sw-said')
}

// ── What is playing, in the dark rooms ───────────────────────────────────────

/**
 * What is playing, beside the presses in the Show room and behind Rehearse's Playing tab: a
 * card for each thing running, oldest first. The classic window's Active tab. A group is one
 * card (its children are inside its time). `data-state` is how the cue stands (pre-wait,
 * playing, post-wait, paused) and `data-fading` is "true" once its own Fade out was pressed.
 * A card reads the cue's name, then a clock (`playingTime`), and carries Stop; a sound also
 * carries "Fade out" and Pause (Resume), which hold that one sound and leave the rest going.
 * The Build room has no cards: there a press says it is running and nothing more.
 */
export function playing(page: Page): Locator {
  return page.locator('.rd-snd')
}

/** The card of the running cue with this name: the whole name for a string. */
export function playingCue(page: Page, name: string | RegExp): Locator {
  return playing(page).filter({ has: page.locator('strong', { hasText: whole(name) }) })
}

/**
 * The clock on a card: "−0:12" is what is left, "0:12" what has gone by on a cue with no end
 * of its own, "starts in 0:03" a cue still counting down to its start, and "paused". A sound
 * that loops says where in the file it is, beside the loop mark, so its clock goes round too.
 */
export function playingTime(card: Locator): Locator {
  return card.locator('.rd-snd-time')
}

/** The seconds a card's clock is showing, whichever way it counts; NaN while it shows none ("paused"). */
export async function playingSeconds(card: Locator): Promise<number> {
  const match = /(\d+):(\d+)/.exec(await playingTime(card).textContent() ?? '')
  return match === null ? Number.NaN : Number(match[1]) * 60 + Number(match[2])
}

/** Rehearse's two tabs beside the presses: Playing (the cards) and Cue (the cue panel). */
export async function rehearseTab(page: Page, tab: 'Playing' | 'Cue'): Promise<void> {
  const button = page.locator('.rd-tabs').getByRole('button', { name: tab === 'Playing' ? /^Playing/ : 'Cue' })
  await button.click()
  await expect(button).toHaveAttribute('data-on', 'true')
}

// ── Lights and Screens ───────────────────────────────────────────────────────

/**
 * The Lights page: the rig drawn as the lights it is. A press on a light takes it in the hand
 * (or lets it go), where the Brightness slider and the colours change it; what is changed is
 * held on the stage until it is let go or saved as a cue, and the bar that says so is
 * `.rd-lx-held`. Lights are added with the sentence in `.rd-lx-add`.
 */
export function lightsPage(page: Page): Locator {
  return page.locator('.rd-page[data-page="lights"]')
}

/**
 * A light on the stage, by its whole name. `aria-pressed` is whether it is in the hand,
 * `data-held` whether the stage is holding it, `data-warn` whether its address clashes; its
 * `.rd-lx-level` reads what it is really putting out ("off", "50%") and its title its address.
 */
export function stageLight(page: Page, name: string): Locator {
  return lightsPage(page).locator('.rd-lx-light').filter({ has: page.locator('.rd-lx-name', { hasText: whole(name) }) })
}

/** The Screens page: a card for each projector, TV or window the show puts pictures on. */
export function screensPage(page: Page): Locator {
  return page.locator('.rd-page[data-page="screens"]')
}

/**
 * A screen's card, by its place on the page (from 0) or by its name. Its first sentence
 * (`.rd-sn-main`) says where it shows, with words to press; `.rd-say-soft` says what is up on
 * it ("Nothing up.", "Showing 2 Titles."); a trouble it has is a `.rd-sn-warn`.
 */
export function screenCard(page: Page, which: number | string): Locator {
  const cards = screensPage(page).locator('.rd-sn-card')
  if (typeof which === 'number') return cards.nth(which)
  // A name is kept in one piece on the card: its spaces are ones a line does not break at.
  const named = new RegExp(`^\\s*${which.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s')}\\s*$`)
  return cards.filter({ has: page.locator('.rd-sn-main .rd-tok', { hasText: named }) })
}

/**
 * Adds a screen that shows in a window on this display (the suite's machines have one
 * display), from the Screens page, and gives back its card. Main opens the window a moment
 * later. The window is left on the Screens page.
 */
export async function addWindowScreen(page: Page): Promise<Locator> {
  if (await mainPage(page).getAttribute('data-view') !== 'screens') await goToPage(page, 'Screens')
  const cards = screensPage(page).locator('.rd-sn-card')
  const before = await cards.count()
  if (before === 0) {
    await screensPage(page).locator('.rd-blank').getByRole('button', { name: 'A window on this screen', exact: true }).click()
  } else {
    await screensPage(page).getByRole('button', { name: 'Add a screen', exact: true }).click()
    await screensPage(page).locator('.rd-sn-add .rd-menu').getByRole('button', { name: 'A window on this screen', exact: true }).click()
  }
  await expect(cards).toHaveCount(before + 1)
  return cards.nth(before)
}

// ── The timeline of an open press ────────────────────────────────────────────

/**
 * A press with more than one thing in it (a group's children, a cue and the cues it starts)
 * opens when it is the selected one: its things are laid out on the press's own clock inside
 * the row, a bar each. There is no dock and no timeline panel. Pass the press's row.
 */
export function timeline(row: Locator): Locator {
  return row.locator('.rd-tl')
}

/**
 * The things of an open press, in order: a name and a bar each. `data-sel` is the one the cue
 * panel is about (a press on its name or its bar chooses it), `data-live` that it is running now.
 */
export function timelineRows(row: Locator): Locator {
  return row.locator('.rd-tl-row')
}

/**
 * The bar of one thing of an open press, counted from 0. Its left edge is when the thing
 * starts and its width how long it lasts. `data-floating` is a bar that starts when the one
 * before it ends, which cannot be slid.
 */
export function timelineBar(row: Locator, index: number): Locator {
  return timelineRows(row).nth(index).locator('.rd-tl-clip')
}

/**
 * Holds a bar and slides it sideways by `dx` pixels, in small moves as a hand does, then lets
 * go. `held` runs while it is still held: the time it would land on is read above the bar
 * (`.rd-tl-readout`), and a line (`.rd-tl-flush`) marks the edge of another bar it is lying
 * flush against. A slid bar's thing is the selected one afterwards.
 */
export async function slideBar(bar: Locator, dx: number, held?: () => Promise<void>): Promise<void> {
  const page = bar.page()
  const box = await bar.boundingBox()
  if (box === null) throw new Error('the bar is not on screen')
  const x = box.x + Math.min(box.width / 2, 6)
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) await page.mouse.move(x + (dx * step) / 10, y)
  if (held !== undefined) await held()
  await page.mouse.up()
  await expect(bar).toHaveAttribute('data-dragging', 'false')
}

// ── The cues a cue acts on ───────────────────────────────────────────────────

/**
 * The list a target word opens: the word of a Fade, a Stop, a Control or a Release loop that
 * names what it acts on ("a cue to choose", "Rain", "Rain and Thunder", "everything"). A row
 * for each cue that can be chosen, the ones before this cue first (nearest first), each a cue
 * number in bold and a name; `data-on` is "true" on the ones chosen. A Stop's list is headed
 * by "everything", and a cue that was chosen and has since been deleted stays in it as "a cue
 * that is gone", to be pressed off. `targetRows(await openWord(word(sentence(page), 'Rain')))`.
 */
export function targetRows(editor: Locator): Locator {
  return editor.locator('.rd-pick-list button')
}

/**
 * Presses cues in the list a target word opens, each by its whole name, or by its number as
 * `{ number: '2' }`: a press takes a cue in, and lets go of one already in. The word is left
 * closed (a word that takes one cue only closes as it is chosen).
 */
export async function pickCues(target: Locator, ...which: Array<string | RegExp | { number: string }>): Promise<void> {
  const page = target.page()
  const editor = await openWord(target)
  for (const cue of which) {
    const row = typeof cue === 'object' && !(cue instanceof RegExp)
      ? targetRows(editor).filter({ has: page.locator('b', { hasText: whole(cue.number) }) })
      : targetRows(editor).filter({ has: page.locator('span', { hasText: whole(cue) }) })
    await row.click()
  }
  if (await editor.count() > 0) await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
}
