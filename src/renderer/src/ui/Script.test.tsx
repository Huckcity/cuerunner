// The Script page is where the document and the running order meet: a press is pinned to the
// line it goes on by clicking that line, and the line of the press about to go is kept in
// view. These hold what the operator reads there, the pin and unpin rule, the follow that
// hands the page back to the operator, and what is said of a document that cannot be shown.
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Script } from './Script'
import { useStore } from '../store'
import { scriptLines } from '../utils/scriptDocument'
import { createCue } from '../utils/cueDefaults'
import { defaultShowSettings } from '../../../shared/show'
import type { Cue } from '../../../shared/cue'

const SCRIPT = 'First line\nSecond line\nThird line'
const WORKSPACE = '/shows/My Show.cuerunner'

function cue(id: string, patch: Partial<Cue> = {}): Cue {
  return { ...createCue('wait', id), id, name: `Cue ${id}`, ...patch } as Cue
}

// jsdom lays nothing out. The page decides what to scroll to, and whether the line it follows
// is still on screen, from where the lines are: so every line is given a height, and the
// scrolling box a size.
const LINE_PX = 20
const PAGE_PX = 300

function layOut(): void {
  const box = (top: number, bottom: number): DOMRect =>
    ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('rd-sc-lines')) return box(0, PAGE_PX)
    const scroller = this.closest('.rd-sc-lines')
    const line = this.getAttribute('data-line')
    if (scroller === null || line === null) return box(0, 0)
    const top = (Number(line) - 1) * LINE_PX - scroller.scrollTop
    return box(top, top + LINE_PX)
  })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) { return this.classList.contains('rd-sc-lines') ? PAGE_PX : 0 }
  })
}

describe('the Script page', () => {
  let container: HTMLDivElement
  let root: Root
  let readDocument: Mock
  let pickFile: Mock

  beforeEach(() => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    readDocument = window.cuerunner.script.readDocument as unknown as Mock
    pickFile = window.cuerunner.script.pickFile as unknown as Mock
    readDocument.mockReset()
    pickFile.mockReset()
    readDocument.mockResolvedValue({ ok: true, lines: SCRIPT.split('\n') })
    pickFile.mockResolvedValue(null)
    layOut()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.restoreAllMocks()
    delete (HTMLElement.prototype as unknown as { clientHeight?: unknown }).clientHeight
    act(() => {
      useStore.setState({
        showSettings: defaultShowSettings(),
        cues: [],
        selectedId: null,
        selectedIds: [],
        running: new Map(),
        workspacePath: null
      })
    })
  })

  interface PageState {
    path?: string
    fontSize?: number
    code?: string
    /** A document the main process refused, and why. */
    refusal?: string
    cues?: Cue[]
    selectedId?: string | null
  }

  async function show(state: PageState = {}): Promise<void> {
    if (state.refusal !== undefined) {
      readDocument.mockResolvedValue({ ok: false, error: state.refusal })
    } else if (state.code !== undefined) {
      readDocument.mockResolvedValue({ ok: true, lines: scriptLines(state.code) })
    }
    act(() => {
      useStore.setState({
        showSettings: { ...defaultShowSettings(), script: { path: state.path ?? '', fontSize: state.fontSize ?? 13 } },
        cues: state.cues ?? [],
        selectedId: state.selectedId ?? null,
        selectedIds: state.selectedId ? [state.selectedId] : [],
        running: new Map(),
        workspacePath: WORKSPACE,
        isDirty: false
      })
    })
    await act(async () => { root.render(<Script />) })
    await act(async () => { await Promise.resolve() })
  }

  const plain = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim()
  const texts = (selector: string): string[] => [...container.querySelectorAll(selector)].map(el => plain(el))
  const lead = (): string => plain(container.querySelector('.rd-lead p'))
  const line = (n: number): HTMLElement => container.querySelector<HTMLElement>(`.rd-sc-line[data-line="${n}"]`)!
  const chips = (n: number): string[] => [...line(n).querySelectorAll('[data-chip]')].map(chip => plain(chip.querySelector('b')))
  const placing = (): string => plain(container.querySelector('.rd-sc-placing'))
  const scroller = (): HTMLElement => container.querySelector<HTMLElement>('.rd-sc-lines')!
  const follow = (): HTMLButtonElement | null => container.querySelector<HTMLButtonElement>('.rd-sc-follow')

  function button(says: string): HTMLButtonElement {
    const found = [...container.querySelectorAll<HTMLButtonElement>('button')].find(entry => plain(entry) === says || entry.title === says)
    if (!found) throw new Error(`no button says "${says}"`)
    return found
  }
  async function press(el: Element): Promise<void> {
    await act(async () => { (el as HTMLElement).click() })
    await act(async () => { await Promise.resolve() })
  }
  /** Opens the word that is the script's file name, and presses one of the things it offers. */
  async function fileWord(choice: string): Promise<void> {
    await press(container.querySelector('.rd-lead .rd-tok')!)
    await press(button(choice))
  }
  async function scrollTo(top: number): Promise<void> {
    scroller().scrollTop = top
    await act(async () => { scroller().dispatchEvent(new Event('scroll', { bubbles: true })) })
  }

  it('offers a document from the empty page, and another from the file’s own name', async () => {
    await show()
    expect(plain(container.querySelector('.rd-blank h2'))).toBe('Put the script beside the show')
    expect(container.querySelector('.rd-sc-line')).toBeNull()

    pickFile.mockResolvedValue('/shows/Act One.txt')
    await press(button('Choose the script…'))

    expect(pickFile).toHaveBeenCalledTimes(1)
    expect(useStore.getState().showSettings.script.path).toBe('/shows/Act One.txt')
    expect(container.querySelector('.rd-blank')).toBeNull()
    expect(lead()).toBe('Act One.txt.')
    expect(container.querySelectorAll('.rd-sc-line')).toHaveLength(3)

    // A cancelled dialog changes nothing: the document already open stays open.
    pickFile.mockResolvedValue(null)
    await fileWord('Choose another…')

    expect(pickFile).toHaveBeenCalledTimes(2)
    expect(useStore.getState().showSettings.script.path).toBe('/shows/Act One.txt')
    expect(container.querySelectorAll('.rd-sc-line')).toHaveLength(3)
  })

  it('reads the document into numbered lines as text', async () => {
    await show({ path: 'Act One.txt', code: 'Enter, stage left.\n<b>not markup</b>\n\nExit.' })

    expect(readDocument).toHaveBeenCalledWith('Act One.txt', WORKSPACE)
    expect([...container.querySelectorAll('.rd-sc-line')].map(entry => entry.getAttribute('data-line'))).toEqual(['1', '2', '3', '4'])
    expect(texts('.rd-sc-no')).toEqual(['1', '2', '3', '4'])
    expect(texts('.rd-sc-text')).toEqual(['Enter, stage left.', '<b>not markup</b>', '', 'Exit.'])
    // The document is text: markup inside it must not become elements.
    expect(container.querySelector('.rd-sc-text b')).toBeNull()
  })

  it('reads the document again when asked, and takes it away', async () => {
    await show({ path: 'Act One.txt', code: 'One' })
    readDocument.mockResolvedValue({ ok: true, lines: ['One', 'and a line written since'] })
    await fileWord('Read it again')
    expect(readDocument).toHaveBeenCalledTimes(2)
    expect(texts('.rd-sc-text')).toEqual(['One', 'and a line written since'])

    await fileWord('Take it away')
    expect(useStore.getState().showSettings.script.path).toBe('')
    expect(plain(container.querySelector('.rd-blank h2'))).toBe('Put the script beside the show')
  })

  it('says why a document cannot be shown instead of drawing it', async () => {
    // The crash this covers: a PDF opened as a script became a million drawn lines. The
    // refusal is what the operator sees, and the page stays usable.
    await show({ path: 'libretto.pdf', refusal: 'libretto.pdf is not a text file — the script page shows plain text' })

    expect(lead()).toBe('libretto.pdf could not be opened.')
    expect(texts('.rd-sc-error')).toEqual(['libretto.pdf is not a text file — the script page shows plain text'])
    expect(container.querySelectorAll('.rd-sc-line')).toHaveLength(0)
    expect(container.querySelector('.rd-blank')).toBeNull()

    pickFile.mockResolvedValue('/shows/Act One.txt')
    readDocument.mockResolvedValue({ ok: true, lines: ['ACT ONE'] })
    await press(button('Choose another…'))
    expect(texts('.rd-sc-text')).toEqual(['ACT ONE'])
  })

  it('clears a refusal when another document is chosen', async () => {
    await show({ path: 'libretto.pdf', refusal: 'not a text file' })
    expect(container.querySelector('.rd-sc-error')).not.toBeNull()

    await show({ path: 'Act One.txt', code: 'ACT TWO' })

    expect(container.querySelector('.rd-sc-error')).toBeNull()
    expect(texts('.rd-sc-text')).toEqual(['ACT TWO'])
  })

  it('shows the cues pinned to a line, in cue order, and says how much of the show is pinned', async () => {
    await show({
      path: 'Act One.txt',
      code: 'One\nTwo\nThree\nFour',
      cues: [
        cue('a', { number: '1', scriptLine: 4 }),
        cue('b', { number: '2', scriptLine: 2 }),
        cue('c', { number: '2.5', scriptLine: 4 }),
        cue('d', { number: '3', scriptLine: null }),
        cue('e', { number: '4', scriptLine: 2 })
      ]
    })

    expect(chips(2)).toEqual(['2', '4'])
    expect(chips(4)).toEqual(['1', '2.5'])
    expect(plain(line(4).querySelector('[data-chip="c"]'))).toBe('2.5Cue c')
    expect(line(1).querySelector('.rd-sc-chips')).toBeNull()
    expect(line(3).querySelector('.rd-sc-chips')).toBeNull()
    expect(container.querySelectorAll('.rd-sc-chip')).toHaveLength(4)
    expect(lead()).toBe('Act One.txt, with 4 of 5 presses pinned.')
  })

  it('marks the line the press about to go is on and keeps it in view', async () => {
    const code = Array.from({ length: 200 }, (_, index) => `Line ${index + 1}`).join('\n')
    await show({
      path: 'Act One.txt',
      code,
      cues: [
        cue('a', { number: '1', scriptLine: 100 }),
        cue('b', { number: '2', scriptLine: 180 }),
        cue('c', { number: '3', scriptLine: null })
      ],
      selectedId: 'a'
    })

    expect(container.querySelector('.rd-sc-line[data-current="true"]')?.getAttribute('data-line')).toBe('100')
    // A third of the way down the page: what leads up to it above, what follows below.
    expect(scroller().scrollTop).toBe(99 * LINE_PX - PAGE_PX / 3)

    await act(async () => { useStore.getState().select('b') })

    expect(container.querySelectorAll('.rd-sc-line[data-current="true"]')).toHaveLength(1)
    expect(container.querySelector('.rd-sc-line[data-current="true"]')?.getAttribute('data-line')).toBe('180')
    expect(scroller().scrollTop).toBe(179 * LINE_PX - PAGE_PX / 3)

    // A press pinned to nothing marks no line, and the page stays where it was.
    await act(async () => { useStore.getState().select('c') })

    expect(container.querySelector('.rd-sc-line[data-current="true"]')).toBeNull()
    expect(scroller().scrollTop).toBe(179 * LINE_PX - PAGE_PX / 3)
  })

  it('pins the press being placed to the line that is clicked, and unpins it on a second click', async () => {
    await show({ path: 'Act One.txt', code: 'One\nTwo\nThree', cues: [cue('a', { number: '7' })], selectedId: 'a' })
    expect(placing()).toBe('Click the line where 7 Cue a goes.')

    await press(line(3).querySelector('.rd-sc-text')!)

    expect(useStore.getState().cues[0].scriptLine).toBe(3)
    expect(chips(3)).toEqual(['7'])
    expect(placing()).toBe('7 Cue a is on line 3. Click another line to move it.Unpin')
    expect(lead()).toBe('Act One.txt, with every press pinned.')

    await press(line(1))
    expect(useStore.getState().cues[0].scriptLine).toBe(1)
    expect(chips(1)).toEqual(['7'])
    expect(line(3).querySelector('.rd-sc-chips')).toBeNull()

    await press(line(1))
    expect(useStore.getState().cues[0].scriptLine).toBeNull()
    expect(container.querySelector('.rd-sc-chip')).toBeNull()
  })

  it('moves on to the next press with no line, so pinning a show is one click a press', async () => {
    await show({
      path: 'Act One.txt',
      code: 'One\nTwo\nThree',
      cues: [cue('a', { number: '1' }), cue('b', { number: '2', scriptLine: 1 }), cue('c', { number: '3' })],
      selectedId: 'a'
    })

    await press(line(2))
    expect(useStore.getState().cues.map(entry => entry.scriptLine ?? null)).toEqual([2, 1, null])
    // Cue b already has its line: the hand goes to the next one that has none.
    expect(useStore.getState().selectedId).toBe('c')
    expect(placing()).toBe('Click the line where 3 Cue c goes.')

    await press(line(3))
    expect(useStore.getState().cues.map(entry => entry.scriptLine ?? null)).toEqual([2, 1, 3])
    // Nothing is left to place, so the hand stays where it is.
    expect(useStore.getState().selectedId).toBe('c')
  })

  it('pins nothing when there is no press to place', async () => {
    await show({ path: 'Act One.txt', code: 'One\nTwo', cues: [cue('a')] })

    await press(line(2))

    expect(useStore.getState().cues[0].scriptLine ?? null).toBeNull()
    expect(container.querySelector('.rd-sc-chip')).toBeNull()
    expect(useStore.getState().isDirty).toBe(false)
  })

  it('stands on a press from its chip, and takes one off its line from the chip’s own cross', async () => {
    await show({
      path: 'Act One.txt',
      code: 'One\nTwo',
      cues: [cue('a', { number: '1', scriptLine: 1 }), cue('b', { number: '2', scriptLine: 2 })],
      selectedId: 'a'
    })

    await press(line(2).querySelector('[data-chip="b"]')!)
    expect(useStore.getState().selectedId).toBe('b')
    // Standing on it is all the chip does: neither pin has moved.
    expect(useStore.getState().cues.map(entry => entry.scriptLine)).toEqual([1, 2])

    await press(line(1).querySelector('[data-unpin="a"]')!)
    expect(useStore.getState().cues.map(entry => entry.scriptLine)).toEqual([null, 2])
    expect(useStore.getState().selectedId).toBe('b')
  })

  it('steps the size of the text within its limits', async () => {
    await show({ path: 'Act One.txt', fontSize: 13 })

    const page = (): HTMLElement => container.querySelector<HTMLElement>('.rd-sc')!
    expect(page().style.getPropertyValue('--rd-sc-size')).toBe('13px')

    await press(button('Larger text'))
    expect(useStore.getState().showSettings.script.fontSize).toBe(14)
    expect(page().style.getPropertyValue('--rd-sc-size')).toBe('14px')

    await press(button('Smaller text'))
    await press(button('Smaller text'))
    expect(useStore.getState().showSettings.script.fontSize).toBe(12)

    // Readable from a music stand, and not so large that one line fills the page.
    await show({ path: 'Act One.txt', fontSize: 28 })
    expect(button('Larger text').disabled).toBe(true)
    await press(button('Larger text'))
    expect(useStore.getState().showSettings.script.fontSize).toBe(28)

    await show({ path: 'Act One.txt', fontSize: 11 })
    expect(button('Smaller text').disabled).toBe(true)
    await press(button('Smaller text'))
    expect(useStore.getState().showSettings.script.fontSize).toBe(11)
  })

  it('lets go of the follow when the line is scrolled away, and takes it up again from the button', async () => {
    const code = Array.from({ length: 200 }, (_, index) => `Line ${index + 1}`).join('\n')
    await show({ path: 'Act One.txt', code, cues: [cue('a', { number: '1', scriptLine: 100 })], selectedId: 'a' })
    const followed = 99 * LINE_PX - PAGE_PX / 3
    expect(scroller().scrollTop).toBe(followed)
    expect(follow()).toBeNull()

    // A nudge that leaves the line on screen is still following.
    await scrollTo(followed + 60)
    expect(follow()).toBeNull()

    await scrollTo(0)
    expect(plain(follow())).toBe('Follow')

    await press(follow()!)

    expect(follow()).toBeNull()
    expect(scroller().scrollTop).toBe(followed)
  })

  it('offers no follow where there is no line to follow', async () => {
    const code = Array.from({ length: 200 }, (_, index) => `Line ${index + 1}`).join('\n')
    await show({ path: 'Act One.txt', code, cues: [cue('a', { number: '1' })], selectedId: 'a' })

    await scrollTo(1000)

    expect(follow()).toBeNull()
  })

  it('goes back to following when a press is chosen from the list beside the script', async () => {
    const code = Array.from({ length: 200 }, (_, index) => `Line ${index + 1}`).join('\n')
    await show({
      path: 'Act One.txt',
      code,
      cues: [cue('a', { number: '1', scriptLine: 100 }), cue('b', { number: '2', scriptLine: 20 })],
      selectedId: 'a'
    })
    await scrollTo(0)
    expect(follow()).not.toBeNull()

    const beside = [...container.querySelectorAll<HTMLButtonElement>('aside[aria-label="Presses"] button')]
    expect(beside.map(entry => plain(entry))).toEqual(['1Cue a100', '2Cue b20'])
    await press(beside[1])

    expect(useStore.getState().selectedId).toBe('b')
    expect(follow()).toBeNull()
    expect(scroller().scrollTop).toBe(19 * LINE_PX - PAGE_PX / 3)
  })

  it('says a pin points past the end of the script, and takes it off', async () => {
    await show({
      path: 'Act One.txt',
      code: 'One\nTwo',
      cues: [cue('a', { number: '1', scriptLine: 2 }), cue('b', { number: '2', scriptLine: 40 })]
    })
    const note = container.querySelector('.rd-sc-note')!
    expect(plain(note.querySelector('span'))).toBe('2 Cue b is pinned past the end of the script.')

    await press(button('Unpin it'))

    expect(useStore.getState().cues.map(entry => entry.scriptLine)).toEqual([2, null])
    expect(container.querySelector('.rd-sc-note')).toBeNull()
  })

  it('says the pins were made for the last script when another is chosen, and offers to clear them', async () => {
    await show({
      path: 'Act One.txt',
      code: 'One\nTwo',
      cues: [cue('a', { number: '1', scriptLine: 1 }), cue('b', { number: '2', scriptLine: 2 })]
    })
    expect(container.querySelector('.rd-sc-note')).toBeNull()

    pickFile.mockResolvedValue('/shows/Act Two.txt')
    await fileWord('Choose another…')

    expect(useStore.getState().showSettings.script.path).toBe('/shows/Act Two.txt')
    expect(plain(container.querySelector('.rd-sc-note span'))).toBe('The pins were made for the last script.')
    // Nothing is taken off until the operator says so.
    expect(useStore.getState().cues.map(entry => entry.scriptLine)).toEqual([1, 2])

    await press(button('Unpin everything'))

    expect(useStore.getState().cues.map(entry => entry.scriptLine)).toEqual([null, null])
    expect(container.querySelector('.rd-sc-note')).toBeNull()
  })
})
